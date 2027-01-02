import { describe, expect, test } from "vitest";
import {
  parseAssistedLine,
  validateAssistedConfig,
  validateAssistedPrompt,
} from "../src/assisted-run.js";
import { DEFAULT_PROVIDER, probeProvider } from "../src/provider.js";
import { Journal, type RunEvent } from "../src/runtime.js";
import { assistedCompletion, sessionRecovery } from "../src/session.js";

const token = "a3b4c5d6";
const cfg = { ...DEFAULT_PROVIDER, model: "script", contextWindow: 4096, maxTokens: 256 };
describe("explicit assisted boundaries", () => {
  test("phase token required; no queued blank or standing approval", () => {
    expect(parseAssistedLine("continue " + token, "steer", token, 0)).toEqual({ kind: "continue" });
    expect(parseAssistedLine("approve " + token, "approval", token, 0)).toEqual({
      kind: "approve",
    });
    expect(parseAssistedLine("deny " + token, "approval", token, 0)).toEqual({ kind: "deny" });
    expect(parseAssistedLine("stop " + token, "approval", token, 0)).toEqual({ kind: "stop" });
    for (const line of [
      "",
      "continue",
      "continue 11111111",
      "approve " + token,
      "always " + token,
      "note " + token + " ",
      "continue " + token + " now",
    ])
      expect(parseAssistedLine(line, "steer", token, 0)).toBeNull();
    expect(parseAssistedLine("note " + token + " fix foo", "approval", token, 0)).toBeNull();
  });
  test("note byte limit, count and control characters", () => {
    expect(
      parseAssistedLine("note " + token + " " + "é".repeat(256), "steer", token, 1)?.kind,
    ).toBe("note");
    for (const body of ["é".repeat(257), "a\x1bb", "a\nb", "a\u202eb", "a\ufffdb"])
      expect(parseAssistedLine("note " + token + " " + body, "steer", token, 0)).toBeNull();
    expect(parseAssistedLine("note " + token + " clarify", "steer", token, 2)).toBeNull();
  });
  test("explicit capability and original task/note fit outgoing prompt", () => {
    expect(() => validateAssistedConfig(cfg)).not.toThrow();
    for (const config of [
      { ...cfg, model: "" },
      { ...cfg, contextWindow: 1000 },
      { ...cfg, maxTokens: 1025 },
    ])
      expect(() => validateAssistedConfig(config)).toThrow();
    const messages = [
      { role: "system" as const, content: "rules" },
      { role: "user" as const, content: "original task" },
      { role: "user" as const, content: "note" },
    ];
    expect(() => validateAssistedPrompt(cfg, messages, "original task", "note")).not.toThrow();
    expect(() =>
      validateAssistedPrompt(cfg, messages.slice(0, 2), "original task", "note"),
    ).toThrow();
    expect(() => validateAssistedPrompt(cfg, messages, "wrong task", "note")).toThrow();
    expect(() =>
      validateAssistedPrompt({ ...cfg, tokensPerMinute: 256 }, messages, "original task", "note"),
    ).toThrow();
    expect(() =>
      validateAssistedPrompt(
        cfg,
        [...messages, { role: "user", content: "x".repeat(4000) }],
        "original task",
        "note",
      ),
    ).toThrow();
  });
  test("assisted health preflight does not retry rate limit or redirect", async () => {
    const seen: Array<{ url: string; redirect?: string | undefined }> = [];
    const mock: typeof fetch = async (input, init) => {
      seen.push({ url: String(input), redirect: init?.redirect });
      return seen.length === 1
        ? Response.json({ data: [{ id: "script" }] })
        : new Response("rate limited", { status: 429, headers: { "retry-after": "0" } });
    };
    const result = await probeProvider(cfg, { completion: true, noRetry: true, fetchLike: mock });
    expect(result.ok).toBe(false);
    expect(seen).toHaveLength(2);
    expect(seen.every((x) => x.redirect === "error")).toBe(true);
  });
});

test("interrupted assisted DONE and green check are not durable success without the terminal receipt", () => {
  const journal = new Journal();
  const append = (event: RunEvent) => journal.append(event);
  append({ type: "run.started", seq: 1, task: "fix bug" });
  expect(assistedCompletion(journal)).toBe("ordinary");
  append({
    type: "assisted.audit",
    seq: 2,
    audit: { kind: "started", maxTurns: 4, maxWallMs: 60000, maxNotes: 2 },
  });
  append({ type: "turn.started", seq: 3, turn: 1 });
  append({ type: "run.finished", seq: 4, ok: true, summary: "done" });
  expect(assistedCompletion(journal)).toBe("interrupted");
  expect(sessionRecovery(journal)?.notice).toContain("no terminal receipt");
  append({ type: "verification.started", seq: 5, commands: ["test"] });
  append({ type: "verification.finished", seq: 6, passed: true, detail: "" });
  expect(assistedCompletion(journal)).toBe("interrupted");
  append({
    type: "assisted.audit",
    seq: 7,
    audit: {
      kind: "finished",
      attempts: 1,
      notes: 0,
      approvals: 0,
      denials: 0,
      elapsedMs: 42,
      stopped: null,
      outcome: "verified",
    },
  });
  expect(assistedCompletion(journal)).toBe("verified");
  append({ type: "run.cancelled", seq: 8 });
  expect(assistedCompletion(journal)).toBe("interrupted");
  append({
    type: "assisted.audit",
    seq: 9,
    audit: {
      kind: "finished",
      attempts: 1,
      notes: 0,
      approvals: 0,
      denials: 0,
      elapsedMs: 43,
      stopped: "cancelled",
      outcome: "incomplete",
    },
  });
  expect(assistedCompletion(journal)).toBe("incomplete");
});
