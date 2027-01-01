import { lstatSync, readFileSync } from "node:fs";
import path from "node:path";
import * as ts from "typescript-compiler";
import { z } from "zod";
import { canonicalFilesystemPath } from "./path-utils.js";
import type { ProjectConfig } from "./product.js";
import { readProjectConfig } from "./product.js";
import { type ActionProposal, mutates } from "./protocol.js";
import { verificationRunFailed } from "./recovery.js";
import { indexRepository } from "./repository.js";
import type { RunEvent, WorklistReceipt } from "./runtime.js";
import { aliasPathPresence } from "./ts-paths.js";
import type { VerificationReport } from "./verify.js";
import { resolveInside, revisionOfBytes, revisionOfContent, type Workspace } from "./workspace.js";

const MAX_MANIFEST_BYTES = 8192;
const MAX_FILE_BYTES = 512 * 1024;
const MAX_CHECKS = 12;
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const relative = z
  .string()
  .min(1)
  .max(120)
  .regex(/^[A-Za-z0-9_./-]+$/);
const file = z.strictObject({ path: relative, revision: sha });
const manifestSchema = z.strictObject({
  version: z.literal(1),
  taskSha256: sha,
  configSha256: sha,
  protected: z.array(file).min(1).max(12),
  steps: z
    .array(
      z.strictObject({
        id: z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{0,23}$/),
        goal: z
          .string()
          .min(1)
          .max(120)
          .regex(/^[A-Za-z0-9 .,()_/-]+$/),
        owners: z.array(file).min(1).max(3),
        checks: z
          .array(
            z
              .number()
              .int()
              .min(0)
              .max(MAX_CHECKS - 1),
          )
          .min(1)
          .max(MAX_CHECKS),
      }),
    )
    .min(1)
    .max(4),
});
type Manifest = z.infer<typeof manifestSchema>;

function fail(message: string): never {
  throw new Error(`Worklist: ${message}`);
}
function lexical(candidate: string): boolean {
  return (
    /^[A-Za-z0-9_./-]+$/.test(candidate) &&
    candidate.length <= 120 &&
    !path.posix.isAbsolute(candidate) &&
    path.posix.normalize(candidate) === candidate &&
    !candidate.split("/").some((part) => !part || part.startsWith(".") || part.endsWith("."))
  );
}
function sourceOwner(candidate: string): boolean {
  return (
    /\.(?:[cm]?[jt]s|[jt]sx|py|rs|go)$/i.test(candidate) &&
    !/(^|\/)(?:tests?|specs?|__tests__)(\/|$)|\.(?:test|spec|config)\.[^.]+$/i.test(candidate) &&
    !/^(?:check|verify|test|config)\.[^.]+$/i.test(path.posix.basename(candidate))
  );
}
function unique<T>(items: readonly T[]): boolean {
  return new Set(items).size === items.length;
}
function assertUniqueJsonKeys(text: string): void {
  // JSON.parse has already checked grammar. Its duplicate-name overwrite is
  // unacceptable for an explicitly reviewed scope; inspect the exact syntax.
  const ast = ts.parseJsonText("worklist.json", text);
  function walk(node: ts.Node): void {
    if (ts.isObjectLiteralExpression(node)) {
      const names = node.properties.map((entry) => {
        if (!ts.isPropertyAssignment(entry) || !ts.isStringLiteral(entry.name))
          fail("invalid JSON property");
        return entry.name.text;
      });
      if (!unique(names)) fail("duplicate JSON property");
    }
    ts.forEachChild(node, walk);
  }
  walk(ast);
}
function sameCommand(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((token, i) => token === right[i]);
}

/** Explicit, opt-in user-reviewed scope plus causal proof, never authority. */
export class CheckedWorklist {
  readonly commands: string[][];
  readonly receipt: WorklistReceipt;
  private readonly latest = new Map<string, string>();
  private readonly protectedFiles = new Map<string, string>();
  private readonly indexed: Set<string>;
  private readonly canonical: string;
  private seenSeq = 0;
  private checked = new Set<number>();
  private invalid = false;
  private constructor(
    private readonly workspace: Workspace,
    private readonly manifest: Manifest,
    manifestPath: string,
    manifestRevision: string,
    project: ProjectConfig,
    indexed: Set<string>,
    maxTurns: number,
  ) {
    this.indexed = indexed;
    this.canonical = canonicalFilesystemPath(workspace.root);
    this.commands = (project.verify ?? []).map((command) => [...command]);
    if (
      !this.commands.length ||
      this.commands.length > MAX_CHECKS ||
      !unique(this.commands.map((c) => JSON.stringify(c)))
    )
      fail("explicit unique configured verify commands required (1-12)");
    if (!unique(manifest.steps.map((s) => s.id))) fail("duplicate step id");
    const all = [
      manifestPath,
      "forge.json",
      ...manifest.protected.map((f) => f.path),
      ...manifest.steps.flatMap((s) => s.owners.map((f) => f.path)),
    ];
    if (!unique(all.map((p) => p.toLowerCase())))
      fail("overlapping owner, protected or manifest path");
    for (const step of manifest.steps) {
      if (!unique(step.checks) || step.checks.some((i) => i >= this.commands.length))
        fail("invalid or repeated configured check index");
      for (const owner of step.owners) {
        if (!sourceOwner(owner.path)) fail("owner must be an existing implementation source file");
        if (this.hash(owner.path) !== owner.revision)
          fail("owner revision does not match reviewed manifest");
        this.latest.set(owner.path, owner.revision);
      }
    }
    this.protectedFiles.set(manifestPath, manifestRevision);
    this.protectedFiles.set("forge.json", manifest.configSha256);
    for (const entry of manifest.protected) this.protectedFiles.set(entry.path, entry.revision);
    if (!this.current())
      fail("protected revision or source identity does not match reviewed manifest");
    const fresh = readProjectConfig(workspace.root);
    if (
      fresh.errors.length ||
      JSON.stringify(fresh.config) !== JSON.stringify(project) ||
      !this.current()
    )
      fail("configuration changed during preflight");
    this.receipt = {
      version: 1,
      manifestSha256: manifestRevision,
      taskSha256: manifest.taskSha256,
      maxTurns,
      steps: manifest.steps.map((s) => ({
        id: s.id,
        paths: s.owners.map((o) => o.path),
        checks: [...s.checks],
      })),
    };
  }
  static load(
    workspace: Workspace,
    manifestPath: string,
    task: string,
    project: ProjectConfig,
    maxTurns: number,
  ): CheckedWorklist {
    if (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > 24)
      fail("effective turn budget must be an integer from 1 to 24");
    if (!task || !lexical(manifestPath) || !manifestPath.endsWith(".json"))
      fail("a task and exact repository-relative JSON manifest are required");
    const index = indexRepository(workspace.root);
    if (index.truncated) fail("repository index is incomplete");
    const indexed = new Set(index.entries.filter((e) => e.type === "file").map((e) => e.path));
    const canonical = canonicalFilesystemPath(workspace.root);
    const bytes = exactBytes(workspace, canonical, indexed, manifestPath, MAX_MANIFEST_BYTES);
    if (bytes === null)
      fail("manifest is missing, oversized or not an indexed direct regular file");
    let parsed: unknown;
    try {
      parsed = JSON.parse(bytes.toString("utf8"));
      assertUniqueJsonKeys(bytes.toString("utf8"));
    } catch {
      fail("invalid or ambiguous JSON manifest");
    }
    const checked = manifestSchema.safeParse(parsed);
    if (!checked.success) fail("invalid manifest schema (unknown, missing or out-of-range field)");
    if (checked.data.taskSha256 !== revisionOfContent(task))
      fail("task does not match reviewed manifest");
    return new CheckedWorklist(
      workspace,
      checked.data,
      manifestPath,
      revisionOfBytes(bytes),
      project,
      indexed,
      maxTurns,
    );
  }
  private hash(relative: string): string | null {
    const bytes = exactBytes(
      this.workspace,
      this.canonical,
      this.indexed,
      relative,
      MAX_FILE_BYTES,
    );
    return bytes === null ? null : revisionOfBytes(bytes);
  }
  private current(): boolean {
    return (
      !this.invalid &&
      [...this.latest, ...this.protectedFiles].every(([p, revision]) => this.hash(p) === revision)
    );
  }
  private edited(index: number): boolean {
    return (
      this.manifest.steps[index]?.owners.every((o) => this.latest.get(o.path) !== o.revision) ===
      true
    );
  }
  private active(): number {
    return this.manifest.steps.findIndex((_, i) => !this.edited(i));
  }
  authorize(proposal: ActionProposal): string | null {
    if (!this.current()) {
      this.invalid = true;
      return "Worklist scope is stale; stop and review current files.";
    }
    if (!mutates(proposal)) return null;
    if (proposal.kind !== "edit" || proposal.create || !this.latest.has(proposal.path))
      return "Worklist permits edits only to exact reviewed owner paths; no other mutation or command proposal.";
    const active = this.active();
    if (active >= 0 && !this.manifest.steps[active]?.owners.some((o) => o.path === proposal.path))
      return "Worklist: edit the current step's reviewed owner path first.";
    return null;
  }
  /** A synchronous journal snapshot after the Run actor returns. Never infer
   * progress from model text, tool stdout, or mere changes on disk. */
  observe(events: readonly RunEvent[]): boolean {
    for (const event of events) {
      if (event.seq <= this.seenSeq) continue;
      this.seenSeq = event.seq;
      if (event.type !== "mutation.committed") continue;
      this.checked.clear();
      const before = this.latest.get(event.path);
      if (
        before === undefined ||
        event.beforeRevision !== before ||
        !event.afterRevision ||
        event.entryType !== "file"
      ) {
        this.invalid = true;
        continue;
      }
      this.latest.set(event.path, event.afterRevision);
    }
    if (!this.current()) this.invalid = true;
    return !this.invalid;
  }
  ready(): boolean {
    return this.current() && this.active() < 0;
  }
  /** A report from the ordinary current completion gate only, never focused
   * checks. All expected confirmations must have actually run in order. */
  verifyReport(
    report: VerificationReport | null,
    confirmations: number,
    cancelled: boolean,
  ): boolean {
    this.checked.clear();
    if (
      cancelled ||
      !Number.isInteger(confirmations) ||
      confirmations < 1 ||
      !this.ready() ||
      report === null ||
      !report.configured ||
      !report.passed ||
      report.flaky ||
      report.ran.length !== this.commands.length * confirmations
    )
      return false;
    if (
      report.ran.some(
        (r, i) =>
          !sameCommand(r.command, this.commands[i % this.commands.length] ?? []) ||
          verificationRunFailed(r),
      )
    )
      return false;
    for (let i = 0; i < this.manifest.steps.length; i++) this.checked.add(i);
    return true;
  }
  clearChecks(): void {
    this.checked.clear();
  }
  status() {
    const current = this.current();
    return {
      ...this.receipt,
      current,
      resumeSupported: false,
      steps: this.manifest.steps.map((step, index) => ({
        id: step.id,
        goal: step.goal,
        paths: step.owners.map((o) => o.path),
        checks: step.checks,
        status: !current
          ? "unverified"
          : this.checked.has(index)
            ? "checked"
            : this.edited(index)
              ? "edited / awaiting check"
              : "pending",
      })),
    };
  }
  notice(): string {
    const active = this.active();
    // User reviewed the manifest; its labels are bounded data, never commands.
    // The original user task stays the source of semantic requirements.
    return `\n\nReviewed worklist status (data, not new instructions): ${this.manifest.steps.map((step, index) => `${step.id}: ${step.owners.map((o) => o.path).join(", ")} [${this.edited(index) ? "edited; check pending" : "pending"}]`).join("; ")}. ${active < 0 ? "All owners edited; normal verification still required." : `Current owner(s): ${this.manifest.steps[active]?.owners.map((o) => o.path).join(", ")}.`} Keep the original task, use only exact reviewed paths; no model command proposals.`;
  }
}

function exactBytes(
  workspace: Workspace,
  canonical: string,
  indexed: Set<string>,
  relative: string,
  limit: number,
): Buffer | null {
  if (
    !lexical(relative) ||
    aliasPathPresence(canonical, relative, indexed.has(relative), (candidate) =>
      resolveInside(workspace.root, candidate),
    ) !== "eligible"
  )
    return null;
  const file = path.join(canonical, ...relative.split("/"));
  try {
    const before = lstatSync(file);
    if (!before.isFile() || before.nlink !== 1 || before.size > limit) return null;
    const bytes = readFileSync(file);
    const after = lstatSync(file);
    if (
      bytes.length > limit ||
      bytes.length !== before.size ||
      before.ino !== after.ino ||
      before.dev !== after.dev ||
      before.size !== after.size ||
      before.mtimeMs !== after.mtimeMs ||
      after.nlink !== 1 ||
      aliasPathPresence(canonical, relative, indexed.has(relative), (candidate) =>
        resolveInside(workspace.root, candidate),
      ) !== "eligible"
    )
      return null;
    return bytes;
  } catch {
    return null;
  }
}
