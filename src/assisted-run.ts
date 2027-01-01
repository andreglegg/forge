/** Opt-in terminal input and immutable admission budget. No tool authority. */
import { randomBytes } from "node:crypto";
import { createInterface, type Interface } from "node:readline";
import {
  AssistedFailedHistory,
  AssistedPromptCapacityError,
  type DuplicateContextAudit,
} from "./assisted-context.js";
import { type Message, type ProviderConfig, replyBudget } from "./provider.js";

export const MAX_ASSIST_NOTES = 2;
const MAX_INVALID = 3;

export type AssistedAudit =
  | { kind: "started"; maxTurns: number; maxWallMs: number; maxNotes: number }
  | { kind: "note"; afterTurn: number; source: "terminal-user"; text: string }
  | { kind: "attempt"; attempt: number }
  | DuplicateContextAudit
  | {
      kind: "finished";
      attempts: number;
      notes: number;
      approvals: number;
      denials: number;
      elapsedMs: number;
      stopped: string | null;
      outcome: "verified" | "checked-incomplete" | "incomplete";
    };

type Answer = { kind: "continue" | "approve" | "deny" | "stop" } | { kind: "note"; text: string };
type Phase = "steer" | "approval";

export function parseAssistedLine(
  line: string,
  phase: Phase,
  token: string,
  notes: number,
): Answer | null {
  if (
    Buffer.byteLength(line) > 600 ||
    [...line].some((c) => {
      const n = c.charCodeAt(0);
      return (
        n < 32 ||
        (n >= 127 && n <= 159) ||
        (n >= 0x2028 && n <= 0x202e) ||
        (n >= 0x2066 && n <= 0x2069) ||
        n === 0xfffd
      );
    })
  )
    return null;
  const match = /^(continue|approve|deny|stop|note) ([a-f0-9]{8})(?: (.*))?$/u.exec(line);
  if (match === null || match[2] !== token) return null;
  const [, kind, , body] = match;
  if (
    kind === "note" &&
    phase === "steer" &&
    notes < MAX_ASSIST_NOTES &&
    body?.trim() &&
    Buffer.byteLength(body) <= 512
  )
    return { kind, text: body };
  if (body !== undefined) return null;
  if (
    kind === "stop" ||
    (phase === "steer" && kind === "continue") ||
    (phase === "approval" && (kind === "approve" || kind === "deny"))
  )
    return { kind };
  return null;
}

export function validateAssistedConfig(config: ProviderConfig): void {
  if (
    !config.model ||
    !Number.isSafeInteger(config.contextWindow) ||
    config.contextWindow < 4096 ||
    !Number.isSafeInteger(config.maxTokens) ||
    config.maxTokens < 1 ||
    config.maxTokens > 1024
  )
    throw new Error(
      "Assisted run requires an explicit model, context >=4096 and output limit 1–1024.",
    );
}

export function validateAssistedPrompt(
  config: ProviderConfig,
  messages: readonly Message[],
  originalTask: string,
  note: string | null,
): void {
  const bytes = Buffer.byteLength(JSON.stringify(messages));
  const output = replyBudget(config);
  if (bytes + output + 512 > config.contextWindow) throw new AssistedPromptCapacityError("context");
  const rate = config.tokensPerMinute ?? 0;
  if (rate > 0 && bytes + output + Math.max(256, Math.ceil(rate * 0.1)) > rate)
    throw new AssistedPromptCapacityError("throughput");
  if (
    messages[1]?.role !== "user" ||
    !messages[1].content.includes(originalTask) ||
    (note !== null && (messages.at(-1)?.role !== "user" || messages.at(-1)?.content !== note))
  )
    throw new Error("Assisted prompt would omit the original task or current user note.");
}

/** One line listener for the entire run. Lines outside a prompt are discarded;
 * the fresh unpredictable token prevents buffered input crossing phase boundaries. */
export class AssistedRun {
  private readonly rl: Interface;
  private readonly startedAt = performance.now();
  private readonly timer: ReturnType<typeof setTimeout>;
  private pending: {
    phase: Phase;
    token: string;
    invalid: number;
    resolve: (answer: Answer | null) => void;
  } | null = null;
  private closed = false;
  private persistedSeq = 0;
  private waiter: { seq: number; resolve: (ok: boolean) => void } | null = null;
  private reason: string | null = null;
  private readonly onAbort = () => this.stop("cancelled");
  attempts = 0;
  notes = 0;
  approvals = 0;
  denials = 0;
  journalFailed = false;
  currentNote: string | null = null;
  readonly failedHistory = new AssistedFailedHistory();

  constructor(
    readonly maxTurns: number,
    readonly maxWallMs: number,
    private readonly controller: AbortController,
    private readonly out: (line: string) => void,
  ) {
    this.rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    this.rl.on("line", (line) => this.accept(line));
    this.rl.on("SIGINT", () => this.stop("cancelled"));
    this.rl.on("close", () => {
      if (!this.closed) this.stop("input closed");
    });
    this.timer = setTimeout(() => this.stop("deadline reached"), maxWallMs);
    controller.signal.addEventListener("abort", this.onAbort, { once: true });
    if (controller.signal.aborted) this.stop("cancelled");
  }

  startAudit(): AssistedAudit {
    return {
      kind: "started",
      maxTurns: this.maxTurns,
      maxWallMs: this.maxWallMs,
      maxNotes: MAX_ASSIST_NOTES,
    };
  }
  elapsed(): number {
    return Math.round(performance.now() - this.startedAt);
  }
  withinDeadline(): boolean {
    if (performance.now() - this.startedAt >= this.maxWallMs) this.stop("deadline reached");
    return !this.controller.signal.aborted;
  }
  active(): boolean {
    this.withinDeadline();
    return !this.closed && !this.controller.signal.aborted;
  }
  stop(reason: string): void {
    this.reason ??= reason;
    const pending = this.pending;
    this.pending = null;
    pending?.resolve(null);
    const waiter = this.waiter;
    this.waiter = null;
    waiter?.resolve(false);
    if (!this.controller.signal.aborted) this.controller.abort();
  }
  private accept(line: string): void {
    const p = this.pending;
    if (p === null || !this.active()) return;
    const answer = parseAssistedLine(line, p.phase, p.token, this.notes);
    if (answer === null) {
      if (++p.invalid >= MAX_INVALID) this.stop("invalid terminal input limit");
      else this.out("Invalid phase command; use the displayed token.");
      return;
    }
    this.pending = null;
    if (answer.kind === "stop") {
      this.stop("user stopped");
      p.resolve(null);
    } else p.resolve(answer);
  }
  async prompt(phase: Phase): Promise<Answer | null> {
    if (!this.active() || this.pending !== null) return null;
    const token = randomBytes(4).toString("hex");
    return await new Promise<Answer | null>((resolve) => {
      this.pending = { phase, token, invalid: 0, resolve };
      const choices =
        phase === "approval"
          ? `approve ${token} | deny ${token} | stop ${token}`
          : `continue ${token}${this.notes < MAX_ASSIST_NOTES ? ` | note ${token} <correction>` : ""} | stop ${token}`;
      this.out(
        `Assisted ${phase}: ${choices}  (${this.maxTurns - this.attempts} turns, ${Math.max(0, Math.ceil((this.maxWallMs - this.elapsed()) / 1000))}s left)`,
      );
    });
  }
  persisted(seq: number): void {
    this.persistedSeq = Math.max(this.persistedSeq, seq);
    if (this.waiter !== null && this.persistedSeq >= this.waiter.seq) {
      const w = this.waiter;
      this.waiter = null;
      w.resolve(true);
    }
  }
  async waitPersisted(seq: number): Promise<boolean> {
    if (!this.active() || this.journalFailed) return false;
    if (this.persistedSeq >= seq) return true;
    if (this.waiter !== null) throw new Error("Overlapping assisted journal acknowledgement.");
    return await new Promise((resolve) => {
      this.waiter = { seq, resolve };
    });
  }
  failJournal(): void {
    this.journalFailed = true;
    this.stop("journal write failed");
  }
  finishAudit(outcome: "verified" | "checked-incomplete" | "incomplete"): AssistedAudit {
    return {
      kind: "finished",
      attempts: this.attempts,
      notes: this.notes,
      approvals: this.approvals,
      denials: this.denials,
      elapsedMs: this.elapsed(),
      stopped: this.reason,
      outcome,
    };
  }
  dispose(): void {
    this.closed = true;
    clearTimeout(this.timer);
    this.controller.signal.removeEventListener("abort", this.onAbort);
    const pending = this.pending;
    this.pending = null;
    pending?.resolve(null);
    this.rl.close();
  }
}
