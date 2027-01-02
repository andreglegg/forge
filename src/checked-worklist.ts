import { spawnSync } from "node:child_process";
import { lstatSync, opendirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import * as ts from "typescript-compiler";
import { z } from "zod";
import { canonicalFilesystemPath } from "./path-utils.js";
import type { ProjectConfig } from "./product.js";
import { readProjectConfig } from "./product.js";
import { type ActionProposal, mutates } from "./protocol.js";
import { verificationRunFailed } from "./recovery.js";
import { indexRepository, repositoryPathVisible } from "./repository.js";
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
const stepSchema = z.strictObject({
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
});
const manifestSchema = z.strictObject({
  version: z.literal(1),
  taskSha256: sha,
  configSha256: sha,
  protected: z.array(file).min(1).max(12),
  steps: z.array(stepSchema).min(1).max(4),
});
const draftSchema = manifestSchema.omit({ taskSha256: true, configSha256: true }).extend({
  protected: z.array(relative).min(1).max(12),
  steps: z
    .array(stepSchema.extend({ owners: z.array(relative).min(1).max(3) }))
    .min(1)
    .max(4),
});
type Manifest = z.infer<typeof manifestSchema>;

/** The single effective budget parser for preview and execution. */
export function worklistTurnBudget(raw: string | boolean | undefined): number {
  const value = raw ?? "12";
  if (typeof value !== "string" || !/^(?:[1-9]|1[0-9]|2[0-4])$/.test(value))
    throw new Error(
      "Worklist effective --max-turns must be an integer from 1 to 24 (CLI overrides profile).",
    );
  return Number(value);
}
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
    manifestPath: string | null,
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
      ...(manifestPath === null ? [] : [manifestPath]),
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
    if (manifestPath !== null) this.protectedFiles.set(manifestPath, manifestRevision);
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
  /** Preview commands must not parse hidden, linked or oversized config. */
  static readPreviewProject(workspace: Workspace): ProjectConfig {
    const index = indexRepository(workspace.root);
    if (index.truncated) fail("repository index is incomplete");
    const indexed = new Set(index.entries.filter((e) => e.type === "file").map((e) => e.path));
    const canonical = canonicalFilesystemPath(workspace.root);
    const initial = exactBytes(workspace, canonical, indexed, "forge.json", MAX_FILE_BYTES);
    if (initial === null) fail("explicit bounded direct forge.json is required");
    const result = readProjectConfig(workspace.root);
    const after = exactBytes(workspace, canonical, indexed, "forge.json", MAX_FILE_BYTES);
    if (
      result.errors.length ||
      after === null ||
      revisionOfBytes(initial) !== revisionOfBytes(after)
    )
      fail("invalid or changed forge.json configuration");
    return result.config;
  }
  /** Pure snapshot/optional exclusive creation. The preview instance never
   * escapes as a Run authority; only load() of a persisted reviewed manifest
   * can be used by the separate execution command. */
  static prepare(
    workspace: Workspace,
    draftPath: string,
    task: string,
    project: ProjectConfig,
    maxTurns: number,
    outputPath?: string,
  ): { text: string; review?: ReturnType<CheckedWorklist["review"]> } {
    if (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > 24)
      fail("effective turn budget must be an integer from 1 to 24");
    if (!task || !lexical(draftPath) || !draftPath.endsWith(".json"))
      fail("a task and exact repository-relative JSON draft are required");
    const index = indexRepository(workspace.root);
    if (index.truncated) fail("repository index is incomplete");
    const indexed = new Set(
      index.entries.filter((entry) => entry.type === "file").map((entry) => entry.path),
    );
    const canonical = canonicalFilesystemPath(workspace.root);
    const draftBytes = exactBytes(workspace, canonical, indexed, draftPath, MAX_MANIFEST_BYTES);
    if (draftBytes === null)
      fail("draft is missing, oversized or not an indexed direct regular file");
    let parsed: unknown;
    try {
      parsed = JSON.parse(draftBytes.toString("utf8"));
      assertUniqueJsonKeys(draftBytes.toString("utf8"));
    } catch {
      fail("invalid or ambiguous JSON draft");
    }
    const draft = draftSchema.safeParse(parsed);
    if (!draft.success)
      fail("invalid draft schema (paths and check indexes only; no hashes or commands)");
    const all = [
      draftPath,
      "forge.json",
      ...draft.data.protected,
      ...draft.data.steps.flatMap((s) => s.owners),
    ];
    if (!unique(all.map((p) => p.toLowerCase())))
      fail("overlapping draft, owner or protected path");
    const snapshot = (relative: string): string => {
      const bytes = exactBytes(workspace, canonical, indexed, relative, MAX_FILE_BYTES);
      if (bytes === null) fail("draft references a missing, oversized or non-direct indexed file");
      return revisionOfBytes(bytes);
    };
    const manifest = manifestSchema.parse({
      version: 1,
      taskSha256: revisionOfContent(task),
      configSha256: snapshot("forge.json"),
      protected: draft.data.protected.map((path) => ({ path, revision: snapshot(path) })),
      steps: draft.data.steps.map((step) => ({
        ...step,
        owners: step.owners.map((path) => ({ path, revision: snapshot(path) })),
      })),
    });
    const text = JSON.stringify(manifest, null, 2);
    const bytes = Buffer.from(`${text}\n`, "utf8");
    if (bytes.length > MAX_MANIFEST_BYTES) fail("prepared manifest exceeds size limit");
    const preview = new CheckedWorklist(
      workspace,
      manifest,
      null,
      revisionOfBytes(bytes),
      project,
      indexed,
      maxTurns,
    );
    const stillCurrent = () =>
      preview.current() && snapshot(draftPath) === revisionOfBytes(draftBytes);
    if (!stillCurrent()) fail("draft or reviewed file changed during preparation");
    if (outputPath === undefined) return { text };
    // First create-only slice: root-level JSON filenames, avoiding any new
    // nested-parent traversal. Existing output, even a case variant or broken
    // symlink, is never replaced. Git ignore is checked before creation.
    if (
      !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,100}\.json$/.test(outputPath) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(outputPath) ||
      !lexical(outputPath) ||
      !repositoryPathVisible(outputPath) ||
      all.some((p) => p.toLowerCase() === outputPath.toLowerCase())
    )
      fail("output must be a new visible root-level JSON filename distinct from all inputs");
    if (readdirSync(canonical).some((name) => name.toLowerCase() === outputPath.toLowerCase()))
      fail("output already exists; no overwrite");
    const output = path.join(canonical, outputPath);
    // Create-only output requires verified Git visibility; stdout preview and
    // validation still work in non-Git projects or when Git is unavailable.
    if (index.source !== "git")
      fail("create-only output requires a Git index; use stdout preview instead");
    {
      const tracked = spawnSync("git", ["ls-files", "-z", "--", `:(icase,literal)${outputPath}`], {
        cwd: canonical,
        shell: false,
        encoding: "buffer",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 8192,
        timeout: 5000,
      });
      if (tracked.status !== 0 || tracked.stdout === null || tracked.stdout.length !== 0)
        fail("output collides with a tracked path or Git visibility is uncertain");
      const ignored = spawnSync("git", ["check-ignore", "--no-index", "--", outputPath], {
        cwd: canonical,
        shell: false,
        stdio: "ignore",
        timeout: 5000,
      });
      if (ignored.status !== 1)
        fail("output is ignored or Git visibility could not be established");
    }
    if (canonicalFilesystemPath(workspace.root) !== canonical || !stillCurrent())
      fail("reviewed files or repository changed before output creation");
    // wx is the last non-overwrite guard. No retries, cleanup, or activation.
    try {
      writeFileSync(output, bytes, { flag: "wx", mode: 0o600 });
    } catch {
      fail(
        "exclusive output creation failed; no overwrite attempted; inspect the destination before retrying",
      );
    }
    try {
      const saved = CheckedWorklist.load(workspace, outputPath, task, project, maxTurns);
      if (
        saved.receipt.manifestSha256 !== revisionOfBytes(bytes) ||
        !stillCurrent() ||
        readdirSync(canonical).filter((name) => name.toLowerCase() === outputPath.toLowerCase())
          .length !== 1
      )
        fail("created output is stale or ambiguous");
      return { text, review: saved.review() };
    } catch {
      fail("output was created but could not be validated; inspect it without executing");
    }
  }
  /** Offline snapshot review. Never expose raw command arguments or file text. */
  review() {
    if (!this.current()) fail("reviewed files changed before validation output");
    return {
      validNow: true,
      verification: "not-run",
      activationAuthorized: false,
      version: this.receipt.version,
      taskSha256: this.receipt.taskSha256,
      manifestSha256: this.receipt.manifestSha256,
      maxTurns: this.receipt.maxTurns,
      protected: this.manifest.protected.map((f) => f.path),
      steps: this.manifest.steps.map((s) => ({
        id: s.id,
        goal: s.goal,
        paths: s.owners.map((o) => o.path),
        checks: s.checks,
      })),
      configuredChecks: this.commands.map((command, index) => ({
        index,
        sha256: revisionOfContent(JSON.stringify(command)),
      })),
    };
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
  /** Metadata-only refusal: guided mode must not silently omit ordinary project guidance. */
  assertGuidedNoProjectGuidance(): void {
    const refusal = () =>
      fail("guided mode does not support project guidance; use ordinary reviewed worklist mode.");
    const stat = (file: string) => {
      try {
        return lstatSync(file);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        return refusal();
      }
    };
    if (canonicalFilesystemPath(this.workspace.root) !== this.canonical) refusal();
    for (const name of ["AGENTS.md", "CLAUDE.md"]) {
      if (stat(path.join(this.canonical, name)) !== null) refusal();
    }
    const forgeDir = path.join(this.canonical, ".forge");
    const parent = stat(forgeDir);
    if (parent === null) return;
    if (!parent.isDirectory() || parent.isSymbolicLink()) refusal();
    const stableDirectory = (file: string, before: NonNullable<ReturnType<typeof lstatSync>>) => {
      const after = stat(file);
      return (
        after !== null &&
        after.isDirectory() &&
        !after.isSymbolicLink() &&
        after.dev === before.dev &&
        after.ino === before.ino
      );
    };
    for (const name of ["instructions", "skills"]) {
      if (!stableDirectory(forgeDir, parent)) refusal();
      const directory = path.join(forgeDir, name);
      const entry = stat(directory);
      if (entry === null) continue;
      if (!entry.isDirectory() || entry.isSymbolicLink()) refusal();
      try {
        // One entry suffices to refuse; never enumerate or read file contents.
        const handle = opendirSync(directory);
        try {
          if (handle.readSync() !== null) refusal();
        } finally {
          handle.closeSync();
        }
      } catch {
        refusal();
      }
      if (!stableDirectory(directory, entry) || !stableDirectory(forgeDir, parent)) refusal();
    }
    if (!stableDirectory(forgeDir, parent)) refusal();
  }

  /** Guided views are exact current owner snapshots, never inferred scope. */
  guidedOwnerPaths(activeOnly = true): string[] {
    this.assertGuidedNoProjectGuidance();
    if (!this.current()) fail("guided owner scope is stale");
    const active = activeOnly ? this.active() : -1;
    return (active < 0 ? this.manifest.steps : [this.manifest.steps[active]!]).flatMap((step) =>
      step.owners.map((owner) => owner.path),
    );
  }
  guidedOwnerBytes(relative: string, activeOnly = true): Buffer {
    if (!this.guidedOwnerPaths(activeOnly).includes(relative)) fail("not a current guided owner");
    const bytes = exactBytes(this.workspace, this.canonical, this.indexed, relative, 16 * 1024);
    if (bytes === null || revisionOfBytes(bytes) !== this.latest.get(relative) || !this.current())
      fail("guided owner is stale, oversized or not a direct indexed file");
    return bytes;
  }

  /** Natural exhaustion only: all actions settled successfully, no previous
   * completion/verification or failure, and an actual last-turn owner edit.
   * Scope/currentness derives from the existing journal observer, not prose. */
  canCheckAtExhaustion(events: readonly RunEvent[]): boolean {
    if (!this.observe(events) || !this.ready()) return false;
    const proposed = new Set<string>();
    const started = new Set<string>();
    const finished = new Set<string>();
    let turn = 0;
    let lastTurnEdit = false;
    for (const event of events) {
      switch (event.type) {
        case "turn.started":
          if (event.turn !== ++turn) return false;
          break;
        case "action.proposed":
          if (proposed.has(event.id)) return false;
          proposed.add(event.id);
          break;
        case "approval.resolved":
          if (event.decision === "deny" || !proposed.has(event.id)) return false;
          break;
        case "action.started":
          if (!proposed.has(event.id) || started.has(event.id)) return false;
          started.add(event.id);
          break;
        case "action.finished":
          if (!event.ok || !started.has(event.id) || finished.has(event.id)) return false;
          finished.add(event.id);
          break;
        case "mutation.committed":
          if (
            !started.has(event.id) ||
            finished.has(event.id) ||
            event.action !== "edit" ||
            event.operation !== "write" ||
            !this.latest.has(event.path)
          )
            return false;
          if (turn === this.receipt.maxTurns) lastTurnEdit = true;
          break;
        case "run.finished":
        case "run.reopened":
        case "run.failed":
        case "run.cancelled":
        case "verification.started":
        case "verification.finished":
          return false;
      }
    }
    return turn === this.receipt.maxTurns && lastTurnEdit && proposed.size === finished.size;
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
  /** No new scope: compare typed runtime evidence with the reviewed current revision. */
  matchesReviewedOwnerRevision(relative: string, revision: string): boolean {
    return this.latest.get(relative) === revision && this.current();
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
