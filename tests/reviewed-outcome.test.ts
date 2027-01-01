import { describe, expect, it } from "vitest";
import type { AssistedAudit } from "../src/assisted-run.js";
import { renderReviewedOutcome } from "../src/render.js";

const step = { id: "owner", paths: ["src/item.js"], status: "checked" };
const state = {
  committed: [{ path: "src/item.js", added: 1, removed: 1 }],
  done: true,
  ok: true,
  cancelled: false,
};
const worklist = { current: true, maxTurns: 4, steps: [step] };
const audit: AssistedAudit = {
  kind: "finished",
  attempts: 4,
  notes: 2,
  approvals: 1,
  denials: 0,
  elapsedMs: 1002,
  stopped: null,
  outcome: "verified",
};

describe("final reviewed outcome human projection", () => {
  it("reports verified evidence only at the final run boundary", () => {
    const text = renderReviewedOutcome(0, state, worklist, audit, undefined, "passed").join("\n");
    expect(text).toContain("verified at run end (exit 0)");
    expect(text).toContain("passed at run end (not a current-state guarantee)");
    expect(text).toContain("owner: checked — src/item.js");
    expect(text).toContain("Recorded committed paths: 1 (not a fresh disk inspection)");
    expect(text).toContain(
      "Assisted attempts: 4/4; notes: 2; approvals: 1; denials: 0; elapsed: 1.002s",
    );
  });
  it("distinguishes checked-incomplete and an unconfirmed passing checker", () => {
    const incomplete = { ...state, done: false, ok: false };
    const passing = { status: "passed", confirmed: true };
    const terminalAudit = { ...audit, outcome: "checked-incomplete" } as const;
    expect(
      renderReviewedOutcome(1, incomplete, worklist, terminalAudit, passing, "passed")[0],
    ).toBe("Reviewed task: checks passed; model completion missing (exit 1)");
    const unconfirmed = renderReviewedOutcome(
      1,
      incomplete,
      worklist,
      audit,
      { ...passing, confirmed: false },
      "passed",
    );
    expect(unconfirmed[0]).toBe("Reviewed task: incomplete (exit 1)");
    expect(unconfirmed.join("\n")).toContain("no confirmed final verification");
  });
  it.each([
    [false, true, "cancelled"],
    [false, false, "stale reviewed state"],
    [true, true, "cancelled"],
  ] as const)(
    "stale and cancelled receipts cannot advertise verified completion",
    (current, cancelled, label) => {
      const text = renderReviewedOutcome(
        1,
        { ...state, cancelled },
        { ...worklist, current },
        audit,
        { status: "passed", confirmed: true },
        "passed",
      ).join("\n");
      expect(text).toContain(`Reviewed task: ${label} (exit 1)`);
      expect(text).toContain("no verified final state");
      expect(text).not.toContain("passed at run end");
      expect(text).toContain("cannot resume");
    },
  );
  it("does not print arbitrary stop text or model prose", () => {
    const text = renderReviewedOutcome(
      1,
      { ...state, done: false, ok: false },
      { ...worklist, steps: [{ ...step, status: "edited / awaiting check" }] },
      { ...audit, stopped: "secret command args", outcome: "incomplete" },
      undefined,
      "failed",
    ).join("\n");
    expect(text).not.toContain("secret command args");
    expect(text).toContain("Terminal stop: recorded stop");
    expect(text).toContain(
      "Configured checks: last recorded verification failed; no verified final state.",
    );
    expect(text).toContain("edited / awaiting check");
  });
  it("keeps the last recorded failed check visible after reopen", () => {
    const text = renderReviewedOutcome(
      1,
      { ...state, done: false, ok: false },
      worklist,
      undefined,
      undefined,
      "not-recorded",
      true,
    ).join("\n");
    expect(text).toContain("last recorded verification failed");
    expect(text).not.toContain("passed at run end");
  });
  it("does not affect ordinary runs", () => {
    expect(renderReviewedOutcome(0, state, undefined, undefined, undefined, "passed")).toEqual([]);
  });
});
