import { describe, expect, test } from "vitest";
import { Journal, type RunEvent } from "../src/runtime.js";
import { sessionRecovery } from "../src/session.js";

function history(events: RunEvent[]): Journal {
  const journal = new Journal();
  for (const event of events) journal.append(event);
  return journal;
}
const start: RunEvent = { type: "run.started", seq: 1, task: "Repair the counter" };
const turn: RunEvent = { type: "turn.started", seq: 2, turn: 1 };
const proposed: RunEvent = {
  type: "action.proposed",
  seq: 3,
  id: "a1",
  summary: "SECRET COMMAND ARGUMENT",
  proposal: {
    kind: "edit",
    path: "counter.js",
    create: false,
    rewrite: false,
    baseRevision: null,
    operations: [{ search: "SECRET BEFORE", replace: "SECRET AFTER", expectedMatches: 1 }],
  },
};
const pending: RunEvent = {
  type: "approval.requested",
  seq: 4,
  id: "a1",
  summary: "SECRET PREVIEW",
  preview: null,
};
const approval: RunEvent = { type: "approval.resolved", seq: 5, id: "a1", decision: "always" };
const started: RunEvent = { type: "action.started", seq: 6, id: "a1", summary: "SECRET START" };
const committed: RunEvent = {
  type: "mutation.committed",
  seq: 7,
  id: "a1",
  path: "counter.js",
  added: 1,
  removed: 0,
  beforeRevision: null,
};
const observed: RunEvent = {
  type: "action.finished",
  seq: 8,
  id: "a1",
  ok: true,
  output: "SECRET OUTPUT",
};
const finished: RunEvent = { type: "run.finished", seq: 9, ok: true, summary: "SECRET SUMMARY" };

describe("durable recovery is request-scoped historical data, not authorization", () => {
  test("records pending or started actions without exposing proposal bodies or tool output", () => {
    const paused = sessionRecovery(history([start, turn, proposed, pending]));
    expect(paused?.context).toContain("Repair the counter");
    expect(paused?.notice).toContain("pending approval not restored");
    expect(paused?.context).toContain("approval pending; not reusable");
    expect(paused?.context).not.toContain("SECRET");
    const unknown = sessionRecovery(history([start, turn, proposed, pending, approval, started]));
    expect(unknown?.context).toContain("started; outcome unknown");
    expect(unknown?.context).toContain("0 recorded mutation(s)");
    expect(unknown?.context).not.toContain("SECRET");
    expect(unknown?.context).toContain("Do not replay previous actions or approvals");
  });
  test("keeps historical verification interrupted distinct from success and does not leak paths or secrets", () => {
    const records = [
      start,
      turn,
      proposed,
      pending,
      approval,
      started,
      committed,
      observed,
      finished,
    ];
    expect(sessionRecovery(history(records))?.notice).toContain("code verification not recorded");
    expect(
      sessionRecovery(
        history([
          ...records,
          {
            type: "verification.finished",
            seq: 11,
            passed: true,
            detail: "no corresponding start",
          },
        ]),
      )?.notice,
    ).toContain("code verification not recorded");
    const verifying: RunEvent = {
      type: "verification.started",
      seq: 10,
      commands: ["SECRET verification command"],
    };
    const partial = sessionRecovery(history([...records, verifying]));
    expect(partial?.notice).toContain("verification interrupted");
    expect(partial?.context).toContain('"counter.js"');
    expect(partial?.context).not.toContain("SECRET");
    expect(
      sessionRecovery(
        history([
          ...records,
          verifying,
          { type: "verification.finished", seq: 11, passed: true, detail: "SECRET evidence" },
        ]),
      )?.notice,
    ).toContain("historical verification passed");
    expect(
      sessionRecovery(
        history([
          ...records,
          verifying,
          { type: "verification.finished", seq: 11, passed: false, detail: "failed" },
        ]),
      )?.notice,
    ).toContain("verification failed");
    expect(
      sessionRecovery(history([start, turn, { ...committed, path: "C:\\Users\\private.txt" }]))
        ?.context,
    ).not.toContain("private.txt");
  });
  test("groups repeated observation identifiers by turn, not by flattened action index", () => {
    const recovered = sessionRecovery(
      history([
        start,
        turn,
        { type: "action.finished", seq: 3, id: "final", ok: false, output: "SECRET" },
        { type: "turn.started", seq: 4, turn: 2 },
        { type: "action.finished", seq: 5, id: "final", ok: true, output: "SECRET" },
      ]),
    );
    expect(recovered?.context).toContain('Turn 1 "final" ("runtime observation"): failed');
    expect(recovered?.context).toContain('Turn 2 "final" ("runtime observation"): succeeded');
    expect(recovered?.turns).toBe(2);
  });
  test("accepts legacy single-request journal without traces, rejects mixed or nonmonotonic records", () => {
    expect(sessionRecovery(history([start, turn, committed, finished]))?.context).toContain(
      "1 recorded mutation(s)",
    );
    expect(sessionRecovery(history([start, turn, start]))).toBeNull();
    expect(sessionRecovery(history([start, turn, { ...committed, seq: 2 }]))).toBeNull();
    expect(sessionRecovery(history([]))).toBeNull();
  });
});
