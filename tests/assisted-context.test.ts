import { describe, expect, test } from "vitest";
import {
  AssistedFailedHistory,
  assistedPromptByteLimit,
  serializedMessageBytes,
} from "../src/assisted-context.js";
import { validateAssistedPrompt } from "../src/assisted-run.js";
import { DEFAULT_PROVIDER, type Message } from "../src/provider.js";
import type { ActionResult, RunEvent } from "../src/runtime.js";

const path = "src/owner.js";
const revision = "a".repeat(64);
const task = "Preserve original scope.";
const note1 = "Terminal user clarification: first exact cue.";
const note2 = "Terminal user clarification: second exact cue.";
const assistant = "EDIT " + path + "\n" + "failed search text ".repeat(150);
const observation = "failed: anchor absent\nexact closest source and scope";
const cfg = { ...DEFAULT_PROVIDER, model: "scripted", contextWindow: 8192, maxTokens: 384 };

function caseHistory() {
  const history = new AssistedFailedHistory();
  const messages: Message[] = [
    { role: "system", content: "exact system" },
    { role: "user", content: task + "\nreviewed owner and checks" },
  ];
  const events: RunEvent[] = [];
  let seq = 0;
  let turn = 0;
  function add(event: RunEvent) {
    events.push(event);
  }
  function note(text: string) {
    messages.push({ role: "user", content: text });
    add({
      type: "assisted.audit",
      seq: ++seq,
      audit: { kind: "note", afterTurn: turn, source: "terminal-user", text },
    });
  }
  function pair(
    opts: {
      text?: string;
      obs?: string;
      rawOutput?: string;
      path?: string;
      revision?: string;
      mixed?: boolean;
      missingTyped?: boolean;
      read?: boolean;
      denied?: boolean;
      mutate?: boolean;
      guard?: boolean;
      verification?: boolean;
      stale?: boolean;
      ambiguous?: boolean;
    } = {},
  ) {
    const begin = events.length;
    turn += 1;
    const id = "a" + turn;
    const proposal = opts.read
      ? { kind: "call" as const, tool: "read" as const, arguments: { path } }
      : {
          kind: "edit" as const,
          path: opts.path ?? path,
          create: false,
          rewrite: false,
          operations: [{ search: "bad", replace: "new", expectedMatches: 1 }],
          baseRevision: null,
        };
    const output = opts.rawOutput ?? "anchor miss";
    const results: ActionResult[] = [
      {
        id,
        ok: false,
        output,
        ...(opts.missingTyped || opts.stale || opts.ambiguous || opts.denied || opts.read
          ? {}
          : { anchorMiss: { path: opts.path ?? path, revision: opts.revision ?? revision } }),
      },
    ];
    if (opts.mixed) results.push({ id: "other", ok: false, output: "permission denied" });
    else results.push({ id: "final", ok: false, output: "DONE refused", completionRefused: true });
    add({ type: "assisted.audit", seq: ++seq, audit: { kind: "attempt", attempt: turn } });
    add({ type: "turn.started", seq: ++seq, turn });
    add({ type: "action.proposed", seq: ++seq, id, summary: "edit", proposal });
    if (opts.denied) add({ type: "approval.resolved", seq: ++seq, id, decision: "deny" });
    if (opts.mutate) add({ type: "action.started", seq: ++seq, id, summary: "unexpected change" });
    if (opts.verification) add({ type: "verification.started", seq: ++seq, commands: ["check"] });
    for (const r of results)
      add({ type: "action.finished", seq: ++seq, id: r.id, ok: r.ok, output: r.output });
    const first = messages.length;
    messages.push(
      { role: "assistant", content: opts.text ?? assistant },
      { role: "user", content: opts.obs ?? observation },
    );
    history.record(
      messages,
      first,
      events,
      begin,
      {
        results,
        guardNotice: opts.guard ? "mixed" : null,
        finished: false,
        stalled: false,
        committedMutation: !!opts.mutate,
        ranCommand: false,
      },
      turn,
      turn,
    );
  }
  function reduce(
    current = (p: string, r: string) => p === path && r === revision,
    limit = serializedMessageBytes(messages) - 100,
    validate: (candidate: readonly Message[]) => void = () => {},
  ) {
    return history.reduce(
      messages,
      messages,
      events,
      turn,
      turn,
      "context",
      limit,
      current,
      validate,
    );
  }
  return { messages, events, pair, note, reduce };
}

describe("assisted overflow only drops exact typed redundant failed pairs", () => {
  test("preserve latest complete failure, exact setup, notes, unrelated read and original transcript", () => {
    const c = caseHistory();
    c.pair({ read: true, text: "READ other", obs: "actual source text" });
    c.pair();
    c.note(note1);
    c.pair();
    c.note(note2);
    const original = JSON.stringify(c.messages);
    const reduced = c.reduce();
    expect(reduced).not.toBeNull();
    expect(reduced?.audit.omitted).toEqual([{ attempt: 2, retainedAttempt: 3 }]);
    expect(reduced?.audit.afterAttempt).toBe(3);
    expect(reduced?.messages.slice(0, 2)).toEqual(c.messages.slice(0, 2));
    expect(reduced?.messages.at(-1)).toEqual({ role: "user", content: note2 });
    expect(reduced?.messages).toContainEqual({ role: "user", content: note1 });
    expect(reduced?.messages).toContainEqual({ role: "user", content: "actual source text" });
    expect(reduced?.messages.filter((m) => m.content === assistant)).toHaveLength(1);
    expect(reduced?.messages.filter((m) => m.content === observation)).toHaveLength(1);
    expect(JSON.stringify(c.messages)).toBe(original);
    expect(serializedMessageBytes(reduced!.messages)).toBe(reduced?.audit.afterBytes);
    expect(reduced!.audit.afterBytes).toBeLessThan(reduced!.audit.beforeBytes);
  });
  test.each([
    { text: assistant + "x" },
    { obs: observation + "x" },
    { rawOutput: "different causal output with same rendered observation" },
    { path: "src/other.js" },
    { revision: "b".repeat(64) },
    { mixed: true },
    { missingTyped: true },
    { read: true },
    { denied: true },
    { mutate: true },
    { guard: true },
    { verification: true },
    { stale: true },
    { ambiguous: true },
  ])("nonidentical or noneligible evidence cannot be dropped %#", (opts) => {
    const c = caseHistory();
    c.pair();
    c.pair(opts);
    expect(c.reduce()).toBeNull();
  });
  test("an intervening noneligible attempt or stale current owner refuses", () => {
    const c = caseHistory();
    c.pair();
    c.pair({ read: true });
    c.pair();
    expect(c.reduce()).toBeNull();
    const same = caseHistory();
    same.pair();
    same.pair();
    expect(same.reduce(() => false)).toBeNull();
    expect(same.reduce(undefined, serializedMessageBytes(same.messages))).toBeNull();
    expect(same.reduce(undefined, 1)).toBeNull();
    expect(
      same.reduce(undefined, serializedMessageBytes(same.messages) - 100, () => {
        throw Error("mandatory note not intact");
      }),
    ).toBeNull();
    same.events.push({ type: "verification.started", seq: 999, commands: ["check"] });
    expect(same.reduce()).toBeNull();
  });
  test("byte limit remains exactly existing context and configured throughput cap", () => {
    expect(assistedPromptByteLimit(cfg)).toBe(8192 - 384 - 512);
    expect(assistedPromptByteLimit({ ...cfg, tokensPerMinute: 2000 })).toBe(2000 - 384 - 256);
    const c = caseHistory();
    c.pair();
    c.note(note1);
    c.pair();
    c.note(note2);
    const smaller = { ...cfg, contextWindow: 6000 };
    const reduced = c.reduce(undefined, assistedPromptByteLimit(smaller), (m) =>
      validateAssistedPrompt(smaller, m, task, note2),
    );
    expect(reduced).not.toBeNull();
    expect(() =>
      validateAssistedPrompt({ ...cfg, tokensPerMinute: 1000 }, reduced!.messages, task, note2),
    ).toThrow("throughput");
  });
});

test("multiple exact duplicates retain newest, including identical human notes", () => {
  const c = caseHistory();
  c.pair();
  c.note(note1);
  c.pair();
  c.note(note1);
  c.pair();
  const reduced = c.reduce(undefined, 4000);
  expect(reduced?.audit.omitted).toEqual([
    { attempt: 1, retainedAttempt: 3 },
    { attempt: 2, retainedAttempt: 3 },
  ]);
  expect(reduced?.messages.filter((m) => m.content === note1)).toHaveLength(2);
  expect(reduced?.messages.filter((m) => m.content === assistant)).toHaveLength(1);
  expect(reduced?.messages.filter((m) => m.content === observation)).toHaveLength(1);
});
test("a changed descriptor message and a non-ASCII byte overflow fail closed", () => {
  const c = caseHistory();
  c.pair();
  c.pair();
  c.messages[2] = { role: "assistant", content: "changed since descriptor" };
  expect(c.reduce()).toBeNull();
  const unicode = [
    { role: "system" as const, content: "rules" },
    { role: "user" as const, content: task + "é".repeat(4000) },
  ];
  expect(unicode.reduce((n, m) => n + m.content.length, 0)).toBeLessThan(
    assistedPromptByteLimit(cfg),
  );
  expect(() => validateAssistedPrompt(cfg, unicode, task, null)).toThrow("context budget");
});
