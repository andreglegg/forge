import path from "node:path";
import * as ts from "typescript-compiler";
import { canonicalFilesystemPath } from "./path-utils.js";
import { createRepositoryModuleResolver } from "./relationships.js";
import { indexRepository, MAX_REPOSITORY_READ_CHARS, readRepositoryText } from "./repository.js";
import type { ActionResult, AnchorMissFact } from "./runtime.js";
import { aliasPathPresence } from "./ts-paths.js";
import { resolveInside, type Workspace } from "./workspace.js";

const MAX_PATH_CHARS = 120;
const MAX_DEPENDENCIES = 3;
const SOURCE_EXTENSION = /\.(?:[cm]?[jt]s|[jt]sx)$/i;

// Advice prints only ordinary indexed repository-relative source paths. Names
// with control characters, traversal, absolute spellings or unusual syntax
// are not re-rendered as directives or silently normalized.
function safeSourcePath(relative: string): boolean {
  return (
    relative.length <= MAX_PATH_CHARS &&
    /^[A-Za-z0-9_./-]+$/.test(relative) &&
    !relative.startsWith("/") &&
    path.posix.normalize(relative) === relative &&
    !relative.split("/").some((part) => part === "." || part === ".." || part === "") &&
    SOURCE_EXTENSION.test(relative)
  );
}
/** Use actual syntax nodes, not apparent imports in strings/comments. The
 * existing dependency resolver receives only a bounded literal-import
 * skeleton; arbitrary require calls, computed imports and malformed parses
 * are not evidence for this advisory worklist. */
function importEvidence(relative: string, source: string): string | null {
  const ast = ts.createSourceFile(relative, source, ts.ScriptTarget.Latest, false);
  const diagnostics = (ast as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] })
    .parseDiagnostics;
  if (diagnostics === undefined || diagnostics.length > 0) return null;
  const found = new Set<string>();
  const add = (node: ts.Node | undefined) => {
    if (
      node !== undefined &&
      ts.isStringLiteral(node) &&
      node.text.length <= MAX_PATH_CHARS &&
      /^[A-Za-z0-9@_./-]+$/.test(node.text)
    )
      found.add(node.text);
  };
  const pending: ts.Node[] = [ast];
  let visited = 0;
  while (pending.length > 0) {
    const node = pending.pop();
    if (node === undefined || ++visited > 4096 || found.size > 64) return null;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    )
      add(node.moduleReference.expression);
    else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1
    )
      add(node.arguments[0]);
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  if (found.size === 0 || found.size > 64) return null;
  return [...found]
    .sort()
    .map((specifier) => `import ${JSON.stringify(specifier)};`)
    .join("\n");
}

function sameMiss(left: AnchorMissFact | null, right: AnchorMissFact): boolean {
  return left?.path === right.path && left.revision === right.revision;
}

/** A one-shot, failure-driven replan, not a new action, command or completion
 * gate. Consecutive turns at one exact revision matter, not magic phrases in
 * tool output or the model's spelling of its edit. The caller never increases
 * the turn budget. No file contents or raw error details enter the worklist. */
export class AnchorRecoveryWorklist {
  private previous: AnchorMissFact | null = null;
  private committed = 0;
  private used = false;

  observe(
    results: readonly ActionResult[],
    workspace: Workspace,
    committedCount: number,
    remainingTurn: boolean,
  ): string | null {
    if (this.used || !remainingTurn) return null;
    if (committedCount !== this.committed) {
      this.committed = committedCount;
      this.previous = null;
      return null;
    }
    // A mixed turn containing any other failure is not evidence for this
    // narrowly-scoped anchor loop. Successful reads may accompany the miss.
    // The runtime's own DONE refusal is derivative, not a separate action;
    // it remains failed for every other consumer and is still sent to the model.
    if (
      results.some(
        (result) => !result.ok && result.anchorMiss === undefined && !result.completionRefused,
      )
    ) {
      this.previous = null;
      return null;
    }
    const misses = results.flatMap((result) =>
      !result.ok && result.anchorMiss !== undefined ? [result.anchorMiss] : [],
    );
    const first = misses[0];
    if (
      first === undefined ||
      !safeSourcePath(first.path) ||
      !/^[a-f0-9]{64}$/.test(first.revision) ||
      misses.some((miss) => !sameMiss(first, miss))
    ) {
      this.previous = null;
      return null;
    }
    const repeated = sameMiss(this.previous, first);
    this.previous = first;
    if (!repeated) return null;

    // Even when no trustworthy dependency evidence can be gathered, consume
    // this one inspection opportunity; don't rescan every remaining turn.
    this.used = true;
    try {
      const index = indexRepository(workspace.root);
      if (index.truncated) return null;
      const indexed = new Map(index.entries.map((entry) => [entry.path, entry]));
      const canonical = canonicalFilesystemPath(workspace.root);
      const direct = (relative: string): boolean =>
        safeSourcePath(relative) &&
        aliasPathPresence(
          canonical,
          relative,
          indexed.get(relative)?.type === "file",
          (candidate) => resolveInside(workspace.root, candidate),
        ) === "eligible";
      if (
        !direct(first.path) ||
        (indexed.get(first.path)?.bytes ?? Infinity) > MAX_REPOSITORY_READ_CHARS ||
        (workspace.byteSize(first.path) ?? Infinity) > MAX_REPOSITORY_READ_CHARS ||
        workspace.revision(first.path) !== first.revision
      )
        return null;
      const source = readRepositoryText(workspace.root, first.path, {
        maxChars: MAX_REPOSITORY_READ_CHARS,
      });
      if (source.truncated || workspace.revision(first.path) !== first.revision) return null;
      const evidence = importEvidence(first.path, source.content);
      if (evidence === null) return null;
      const dependencies = createRepositoryModuleResolver(workspace.root, index)(
        first.path,
        evidence,
      )
        .filter((candidate) => candidate !== first.path && direct(candidate))
        .slice(0, MAX_DEPENDENCIES);
      if (dependencies.length === 0) return null;
      return [
        "",
        "Recovery worklist (read-only dependency evidence, not an edit):",
        `Repeated anchor misses in ${first.path} at an unchanged revision. No mutation from those attempts.`,
        `Direct source dependencies to inspect: ${dependencies.join(", ")}.`,
        "Reconsider which source owns each requested change before another edit. Read the relevant dependency, then propose one exact anchored edit. Keep the original constraints; completion still needs normal verification.",
      ].join("\n");
    } catch {
      return null; // no advice from unavailable or uncertain repository evidence
    }
  }
}
