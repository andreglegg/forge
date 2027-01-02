import path from "node:path";
import { CheckedWorklist, worklistTurnBudget } from "./checked-worklist.js";
import { selectModelProfile } from "./product.js";
import { Workspace } from "./workspace.js";

interface PreviewIO {
  out(text: string): void;
  err(text: string): void;
}

/** Explicitly offline entry point. No Run actor, provider, verifier, hooks,
 * sessions, update, activation, or inferred authority. */
export function worklistPreviewCommand(
  argv: readonly string[],
  rest: readonly string[],
  options: Readonly<Record<string, string | boolean>>,
  io: PreviewIO,
): number {
  const action = rest[0];
  const task = rest.slice(1).join(" ").trim();
  const allowed = new Set([
    "repo",
    "profile",
    "max-turns",
    ...(action === "prepare" ? ["draft", "out"] : ["manifest", "json"]),
  ]);
  const flags = argv.filter((token) => token.startsWith("--"));
  if (
    !task ||
    (action !== "prepare" && action !== "validate") ||
    new Set(flags).size !== flags.length ||
    Object.keys(options).some((flag) => !allowed.has(flag)) ||
    Object.entries(options).some(([flag, value]) =>
      flag === "json" ? value !== true : typeof value !== "string" || !value.trim(),
    ) ||
    (action === "prepare"
      ? typeof options["draft"] !== "string"
      : typeof options["manifest"] !== "string")
  ) {
    io.err(
      "Use forge worklist prepare <task> --draft <json> [--out <root.json>], or forge worklist validate <task> --manifest <json> [--json]. No provider or execution options.",
    );
    return 2;
  }
  try {
    const workspace = new Workspace(
      path.resolve(typeof options["repo"] === "string" ? options["repo"] : "."),
    );
    const project = CheckedWorklist.readPreviewProject(workspace);
    const { profile } = selectModelProfile(
      project,
      typeof options["profile"] === "string" ? options["profile"] : undefined,
    );
    const budget = worklistTurnBudget(
      options["max-turns"] ??
        (profile.maxTurns === undefined ? undefined : String(profile.maxTurns)),
    );
    if (action === "prepare") {
      const out = typeof options["out"] === "string" ? options["out"] : undefined;
      const result = CheckedWorklist.prepare(
        workspace,
        String(options["draft"]),
        task,
        project,
        budget,
        out,
      );
      if (out === undefined) io.out(result.text);
      else if (result.review === undefined)
        throw new Error("Created output has no validation receipt; inspect it without executing.");
      else io.out(JSON.stringify({ created: out, ...result.review }, null, 2));
      return 0;
    }
    const review = CheckedWorklist.load(
      workspace,
      String(options["manifest"]),
      task,
      project,
      budget,
    ).review();
    if (options["json"] === true) io.out(JSON.stringify(review, null, 2));
    else {
      io.out(
        `Worklist valid now; verification not run; execution not authorized. Manifest ${review.manifestSha256}; effective budget ${review.maxTurns} turns.`,
      );
      for (const step of review.steps)
        io.out(
          `${step.id}: ${step.goal} — ${step.paths.join(", ")} — configured checks ${step.checks.join(", ")}`,
        );
      for (const check of review.configuredChecks)
        io.out(`Check ${check.index}: SHA-256 ${check.sha256}`);
      io.out(
        "Inspect the original task and forge.json, then explicitly choose a separate forge run --worklist if appropriate.",
      );
    }
    return 0;
  } catch (error) {
    // Do not expose file bytes or raw configured command arguments.
    io.err(error instanceof Error ? error.message : "Worklist preview failed.");
    return 2;
  }
}
