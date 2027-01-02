import { describe, expect, it } from "vitest";
import { renderWorkspaceOutcome } from "../src/render.js";

const committed = [{ path: "src/a.js", added: 1, removed: 1 }];
const state = { committed, cancelled: false, done: true, ok: true };

describe("ordinary final workspace outcome", () => {
  it("never equates completed without configured checks with verified work", () => {
    const result = renderWorkspaceOutcome(0, state, "not-recorded", false, false, false).join("\n");
    expect(result).toContain("completed without configured check evidence (exit 0)");
    expect(result).toContain("run independent checks");
    expect(result).not.toContain("passed at run end");
  });
  it.each(["passed", "pending"] as const)(
    "does not promote historical or incomplete %s check evidence",
    (verification) => {
      const result = renderWorkspaceOutcome(
        1,
        { ...state, done: false, ok: false },
        verification,
        false,
        false,
        false,
      ).join("\n");
      expect(result).toContain("incomplete (exit 1)");
      expect(result).toContain("no confirmed final verification");
      expect(result).not.toContain("passed at run end");
    },
  );
  it("keeps a failed check visible after a reopen", () => {
    const result = renderWorkspaceOutcome(
      1,
      { ...state, done: false, ok: false },
      "not-recorded",
      true,
      false,
      false,
    ).join("\n");
    expect(result).toContain("last recorded check failed");
  });
  it("prioritizes cancellation over stale passing evidence", () => {
    const result = renderWorkspaceOutcome(
      1,
      { ...state, cancelled: true },
      "passed",
      false,
      false,
      false,
    ).join("\n");
    expect(result).toContain("cancelled (exit 1)");
    expect(result).not.toContain("passed at run end");
  });
  it("does not report completed when isolated promotion or publication failed", () => {
    const result = renderWorkspaceOutcome(2, state, "passed", false, true, true).join("\n");
    expect(result).toContain("finalization failed (exit 2)");
    expect(result).toContain("isolated workspace");
    expect(result).toContain("before attempting promotion or publication again");
    expect(result).not.toContain("passed at run end");
  });
  it("counts distinct committed paths without echoing arbitrary path contents", () => {
    const result = renderWorkspaceOutcome(
      0,
      {
        ...state,
        committed: [
          ...committed,
          ...committed,
          { path: "SECRET\\u001b[31m", added: 1, removed: 0 },
        ],
      },
      "passed",
      false,
      false,
      true,
    ).join("\n");
    expect(result).toContain("Recorded committed paths: 2");
    expect(result).not.toContain("SECRET");
    expect(result).toContain("isolated workspace");
  });
});
