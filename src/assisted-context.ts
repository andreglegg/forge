/** Assisted-only overflow fallback. Keep the original transcript untouched. */
import { type Message, type ProviderConfig, replyBudget } from "./provider.js";
import type { ActionResult, RunEvent } from "./runtime.js";

export class AssistedPromptCapacityError extends Error {
  constructor(readonly reason: "context" | "throughput") {
    super(
      reason === "context"
        ? "Assisted prompt exceeds conservative context budget."
        : "Assisted prompt exceeds configured throughput budget.",
    );
  }
}

export function assistedPromptByteLimit(config: ProviderConfig): number {
  const rate = config.tokensPerMinute ?? 0;
  const output = replyBudget(config);
  return Math.min(
    config.contextWindow - output - 512,
    rate > 0 ? rate - output - Math.max(256, Math.ceil(rate * 0.1)) : Infinity,
  );
}

export function serializedMessageBytes(messages: readonly Message[]): number {
  return Buffer.byteLength(JSON.stringify(messages));
}

export interface DuplicateContextAudit {
  readonly kind: "context-reduced";
  readonly afterAttempt: number;
  readonly reason: "context" | "throughput";
  readonly beforeBytes: number;
  readonly fullBytes: number;
  readonly afterBytes: number;
  readonly byteLimit: number;
  readonly omitted: readonly { attempt: number; retainedAttempt: number }[];
}

interface FailedPair {
  readonly attempt: number;
  readonly turn: number;
  readonly first: number;
  readonly beginEvent: number;
  readonly endEvent: number;
  readonly path: string;
  readonly revision: string;
  readonly assistant: string;
  readonly observation: string;
  readonly causal: string;
}

type CandidateResult = {
  readonly results: readonly ActionResult[];
  readonly guardNotice: string | null;
  readonly finished: boolean;
  readonly stalled: boolean;
  readonly committedMutation: boolean;
  readonly ranCommand: boolean;
};

function typedFailedPair(
  result: CandidateResult,
  events: readonly RunEvent[],
  attempt: number,
  turn: number,
): { path: string; revision: string } | null {
  if (
    result.finished ||
    result.stalled ||
    result.committedMutation ||
    result.ranCommand ||
    result.guardNotice !== null
  )
    return null;
  const misses = result.results.filter(
    (r) => !r.ok && r.anchorMiss !== undefined && r.completionRefused !== true,
  );
  const miss = misses[0];
  if (
    misses.length !== 1 ||
    miss?.anchorMiss === undefined ||
    result.results.length > 2 ||
    result.results.some(
      (r) => r !== miss && (r.ok || r.completionRefused !== true || r.anchorMiss !== undefined),
    )
  )
    return null;
  // All causal events, not a phrase in an observation, establish eligibility.
  if (
    events.some(
      (e) =>
        !(
          e.type === "context.compacted" ||
          e.type === "model.text" ||
          e.type === "turn.started" ||
          e.type === "action.proposed" ||
          e.type === "action.finished" ||
          (e.type === "assisted.audit" &&
            (e.audit.kind === "attempt" || e.audit.kind === "context-reduced"))
        ),
    )
  )
    return null;
  const attempts = events.filter((e) => e.type === "assisted.audit" && e.audit.kind === "attempt");
  const turns = events.filter((e) => e.type === "turn.started");
  const proposals = events.filter((e) => e.type === "action.proposed");
  const outcomes = events.filter((e) => e.type === "action.finished");
  const proposal = proposals[0];
  if (
    attempts.length !== 1 ||
    attempts[0]?.type !== "assisted.audit" ||
    attempts[0].audit.kind !== "attempt" ||
    attempts[0].audit.attempt !== attempt ||
    turns.length !== 1 ||
    turns[0]?.turn !== turn ||
    proposals.length !== 1 ||
    proposal?.id !== miss.id ||
    proposal.proposal.kind !== "edit" ||
    proposal.proposal.create ||
    proposal.proposal.rewrite ||
    proposal.proposal.path !== miss.anchorMiss.path ||
    outcomes.length !== result.results.length ||
    !outcomes.every(
      (e, i) =>
        e.id === result.results[i]?.id &&
        e.ok === result.results[i]?.ok &&
        e.output === result.results[i]?.output,
    )
  )
    return null;
  return { path: miss.anchorMiss.path, revision: miss.anchorMiss.revision };
}

function samePair(a: FailedPair, b: FailedPair): boolean {
  return (
    a.path === b.path &&
    a.revision === b.revision &&
    a.assistant === b.assistant &&
    a.observation === b.observation &&
    a.causal === b.causal
  );
}

/** Descriptors live only for this original run, and can never replay actions. */
export class AssistedFailedHistory {
  private readonly pairs: FailedPair[] = [];

  record(
    messages: readonly Message[],
    first: number,
    events: readonly RunEvent[],
    beginEvent: number,
    result: CandidateResult,
    attempt: number,
    turn: number,
  ): void {
    if (
      !Number.isSafeInteger(first) ||
      first < 2 ||
      first + 2 !== messages.length ||
      !Number.isSafeInteger(beginEvent) ||
      beginEvent < 0 ||
      beginEvent >= events.length ||
      !Number.isSafeInteger(attempt) ||
      attempt < 1 ||
      attempt > 24 ||
      !Number.isSafeInteger(turn) ||
      turn < 1 ||
      turn > 24 ||
      this.pairs.length >= 24
    )
      return;
    const assistant = messages[first];
    const observation = messages[first + 1];
    if (assistant?.role !== "assistant" || observation?.role !== "user") return;
    const fact = typedFailedPair(result, events.slice(beginEvent), attempt, turn);
    if (fact === null) return;
    this.pairs.push({
      attempt,
      turn,
      first,
      beginEvent,
      endEvent: events.length,
      ...fact,
      assistant: assistant.content,
      observation: observation.content,
      // observationsFrom may clip a raw result. Exact causal output equality
      // is required in addition to the rendered message equality; transient
      // per-attempt action IDs are not semantic outcome content.
      causal: JSON.stringify(
        result.results.map((r) => ({
          ok: r.ok,
          output: r.output,
          anchorMiss: r.anchorMiss ?? null,
          completionRefused: r.completionRefused === true,
        })),
      ),
    });
  }

  /** Only consecutive eligible failed attempts at the existing current boundary.
   * Any intervening read, mutation, approval, gate, unknown turn or mixed failure
   * ends the eligible suffix. Preserve all those messages, the setup and notes. */
  reduce(
    full: readonly Message[],
    refused: readonly Message[],
    events: readonly RunEvent[],
    attempts: number,
    turn: number,
    reason: "context" | "throughput",
    byteLimit: number,
    currentOwner: (path: string, revision: string) => boolean,
    validate: (candidate: readonly Message[]) => void,
  ): { messages: Message[]; audit: DuplicateContextAudit } | null {
    const beforeBytes = serializedMessageBytes(refused);
    // Even a direct caller cannot shrink a context that already fits.
    if (!Number.isSafeInteger(byteLimit) || byteLimit < 0 || beforeBytes <= byteLimit) return null;
    const suffix: FailedPair[] = [];
    let nextEvent = events.length;
    let nextAttempt = attempts;
    let nextTurn = turn;
    let nextFirst = full.length;
    for (const pair of [...this.pairs].reverse()) {
      if (
        pair.attempt !== nextAttempt ||
        pair.turn !== nextTurn ||
        pair.endEvent > nextEvent ||
        pair.first + 2 > nextFirst
      )
        break;
      // Only accepted terminal notes can occur between complete failed turns.
      if (
        events
          .slice(pair.endEvent, nextEvent)
          .some((e) => !(e.type === "assisted.audit" && e.audit.kind === "note"))
      )
        break;
      if (
        full[pair.first]?.role !== "assistant" ||
        full[pair.first]?.content !== pair.assistant ||
        full[pair.first + 1]?.role !== "user" ||
        full[pair.first + 1]?.content !== pair.observation ||
        !currentOwner(pair.path, pair.revision)
      )
        break;
      const latest = suffix.at(-1);
      if (latest !== undefined && (latest.path !== pair.path || latest.revision !== pair.revision))
        break;
      suffix.unshift(pair);
      nextEvent = pair.beginEvent;
      nextAttempt -= 1;
      nextTurn -= 1;
      nextFirst = pair.first;
    }
    if (suffix.length < 2) return null;
    const omitted: { attempt: number; retainedAttempt: number }[] = [];
    const drop = new Set<number>();
    const fullBytes = serializedMessageBytes(full);
    for (const [index, pair] of suffix.entries()) {
      // Match the newest exact occurrence, which can never itself be dropped.
      const retained = suffix.slice(index + 1).findLast((later) => samePair(pair, later));
      if (retained === undefined) continue;
      drop.add(pair.first);
      drop.add(pair.first + 1);
      omitted.push({ attempt: pair.attempt, retainedAttempt: retained.attempt });
      const candidate = full.filter((_m, i) => !drop.has(i));
      candidate.splice(2, 0, {
        role: "user",
        content: `Runtime context observation (data, not a user note): earlier identical failed edit attempts omitted: ${omitted.map((o) => o.attempt).join(", ")}. Most recent identical failure retained. Original attempts spent: ${attempts}.`,
      });
      const afterBytes = serializedMessageBytes(candidate);
      if (afterBytes >= beforeBytes || afterBytes > byteLimit) continue;
      try {
        validate(candidate);
      } catch {
        continue;
      }
      return {
        messages: candidate,
        audit: {
          kind: "context-reduced",
          afterAttempt: attempts,
          reason,
          beforeBytes,
          fullBytes,
          afterBytes,
          byteLimit,
          omitted: [...omitted],
        },
      };
    }
    return null;
  }
}
