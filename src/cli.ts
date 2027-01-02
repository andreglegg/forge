/**
 * The chat loop and both front ends.
 *
 * `main(argv, io)` returns an exit code and writes through an injected `io`.
 * `bin/forge` is the only place `process.exit` appears, which is what lets the
 * whole CLI be tested without a pty or a capture harness.
 *
 * Two front ends over one core:
 *   - interactive: a REPL, streaming, with inline diffs and approval prompts
 *   - headless: `forge run "task"`, one shot, stable lines, an exit code
 * Both are subscribers to the same event stream. Neither can see anything the
 * other cannot, and neither can influence the run.
 */

import {
  appendFileSync,
  chmodSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  rmdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { AssistedPromptCapacityError, assistedPromptByteLimit } from "./assisted-context.js";
import { AssistedRun, validateAssistedConfig, validateAssistedPrompt } from "./assisted-run.js";
import {
  describeBackend,
  type ExecutionBackend,
  type ExecutionRuntime,
  hostExecutionBackend,
  resolveExecutionBackend,
} from "./backend.js";
import {
  fingerprintExecutable,
  fingerprintSuite,
  formatBench,
  formatTrials,
  loadSuite,
  runSuite,
  runTrials,
} from "./bench.js";
import { CheckedWorklist, worklistTurnBudget } from "./checked-worklist.js";
import { NativeCodec, TextCodec } from "./codecs.js";
import { compactTranscript, compactTranscriptReported } from "./compaction.js";
import {
  comparePolyglotReports,
  comparePolyglotWithLittleCoder,
  formatCrossAgentComparison,
  formatPolyglotComparison,
  loadPolyglotReport,
} from "./compare.js";
import { type ContextItem, type ContextReceipt, compile, scoreFiles } from "./context.js";
import { contractHeader, EVENT_CONTRACT_VERSION } from "./contract.js";
import { missingDeliverables, missingDeliverablesNotice } from "./deliverables.js";
import { resolveCommandInvocation } from "./exec.js";
import {
  checkExtensionsApi,
  EXTENSION_REJECT_LIMIT,
  type ExtensionResolution,
  invokeExtensions,
} from "./extension.js";
import {
  composePullRequestBody,
  fetchIssueTask,
  type IssueReference,
  type PullRequestPublication,
  parseIssueReference,
  publishPullRequest,
  pullRequestTitle,
} from "./github.js";
import { GuidedEditing, guidedCompletion } from "./guided-edit.js";
import { formatHookFailure, type HookReport, runProjectHooks } from "./hooks.js";
import { projectInstructionItems, projectSkillItems } from "./instructions.js";
import {
  captureIsolatedPatch,
  createIsolatedWorktree,
  type IsolatedWorktree,
  promoteIsolatedPatch,
  readCapturedPatch,
  removeIsolatedWorktree,
  transferIsolatedArtifacts,
} from "./isolation.js";
import { McpManager } from "./mcp.js";
import { streamNative } from "./native.js";
import { probeNativeCapability } from "./native-probe.js";
import {
  load as loadObject,
  loadBytes as loadObjectBytes,
  store as storeObject,
  storeBytes as storeObjectBytes,
} from "./objects.js";
import { runPolyglot } from "./polyglot.js";
import {
  initializeProject,
  modeRefusal,
  type PermissionMode,
  type ProfileRecommendation,
  type ProjectConfig,
  readProjectConfig,
  recommendProfile,
  resolvePermissionMode,
  selectModelProfile,
} from "./product.js";
import {
  type ActionProposal,
  boundTurnIntent,
  type McpToolSummary,
  mcpToolListing,
  mutates,
  renderTurn,
  type TurnIntent,
  textProtocolPrompt,
} from "./protocol.js";
import {
  DEFAULT_PROVIDER,
  type Message,
  type ProviderConfig,
  probeProvider,
  replyBudget,
  streamCompletion,
} from "./provider.js";
import { AnchorRecoveryWorklist } from "./recovery-worklist.js";
import { createRepositoryModuleResolver, relatedRepository } from "./relationships.js";
import {
  approvalChoice,
  banner,
  renderHeadless,
  renderInteractive,
  renderReviewedOutcome,
  renderWorkspaceOutcome,
  useColor,
  useTruecolor,
} from "./render.js";
import { formatReport, loadTraces, score, TRACES_SUBDIRECTORY, traceFileFor } from "./replay.js";
import {
  globRepository,
  indexRepository,
  listRepository,
  projectMap,
  readRepositoryText,
  repositoryFiles,
  searchRepository,
} from "./repository.js";
import { RetryBudget, stopNotice } from "./retry.js";
import { decidePromotionRisk, type PatchRisk, scanPatchRisks } from "./risk.js";
import { type ActionResult, ApprovalPolicy, Run, type RunEvent, replay } from "./runtime.js";
import { type RunChannel, type ServeInput, serve } from "./server.js";
import {
  assistedCompletion,
  newSessionId,
  recordedVerification,
  SessionStore,
  sessionRecovery,
} from "./session.js";
import { summarize, TurnMeter, type TurnUsage } from "./usage.js";
import { detectCommands, formatForModel, type VerificationReport, verify } from "./verify.js";
import { FORGE_VERSION } from "./version.js";
import { worklistPreviewCommand } from "./worklist-preview.js";
import {
  type EntryType,
  resolveInside,
  revisionOf,
  revisionOfBytes,
  Workspace,
} from "./workspace.js";

export interface IO {
  readonly out: (text: string) => void;
  readonly err: (text: string) => void;
}

export const consoleIO: IO = {
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
};

const USAGE = [
  "forge — a coding-agent harness for local and small models",
  "",
  "Quick start:",
  "  forge doctor             check project, provider, model, and verifier",
  "  forge init               save detected project settings to forge.json",
  "  forge init --url <base> [--model <id>]  save an explicit model endpoint (offline)",
  "  forge doctor --catalog-only  check model discovery without generation",
  "  forge doctor --native-probe  explicitly test native decoding (one model request; chosen paid endpoint may charge)",
  "  forge                    start interactive chat in the current directory",
  "",
  "Commands:",
  "  forge run <task>         one shot, exits 0 on success",
  "  forge run <task> --worklist <json>  opt-in reviewed existing-file scope; no resume",
  "  --guided-edit  one short exact source-card action per reviewed text turn",
  "  --assist --assist-seconds <n>  terminal corrections within one reviewed text run",
  "  forge plan <task>        inspect and produce a plan without effects",
  "  forge worklist prepare <task> --draft <json> [--out <root.json>]  offline manifest preview",
  "  forge worklist validate <task> --manifest <json>  offline review; never execute",
  "  forge serve              serve runs over stdio: NDJSON requests in, envelopes out",
  "  forge continue [id]      reopen interactive chat with retained history",
  "  forge resume [id]        alias for continue",
  "  forge config             print resolved configuration",
  "  forge profiles           list named model profiles",
  "  forge update             force an npm update check for global installs",
  "  forge replay [path]      score the decoder on recorded turns — offline, free",
  "  forge contract           the event-stream contract clients read",
  "  forge sessions           what has been run here",
  "  forge show <id>          replay a recorded session",
  "  forge undo [id]          put back what a session changed (default: the last)",
  "  forge bench [suite]      run a task suite and judge it independently",
  "  forge polyglot <dataset> run/resume the full Aider Polyglot benchmark",
  "  forge compare <a> <b>    paired comparison of two Polyglot report.json files",
  '      --agent "<cmd {task}>"  bench another agent on the same tasks',
  "      --trials <n>         repeat the suite n times and report the spread",
  "      --name <label>       stable subject label written into the report",
  "      --model-digest <id>  exact weights/build digest for reproducibility",
  "      --per-language <n>   deterministic evenly spaced cases per language",
  "      --discover           fast idea screen: 2/language, 1 try, 8 turns",
  "      --jobs <n>            run independent Polyglot cases concurrently",
  "",
  "  --profile <name>         named model profile from forge.json",
  "  --model <name>           model id            (FORGE_MODEL)",
  "  --url <base>             OpenAI-compatible base url  (FORGE_URL)",
  "  --api-key-env <name>     env var containing provider key (FORGE_API_KEY_ENV)",
  "  --tpm <tokens>           provider token/minute cap; 0 disables (FORGE_TPM)",
  "  --context <tokens>       declared context window, sizes the reply budget",
  "  --max-tokens <n>         explicit reply-token budget (0 = derive)",
  "  --temperature <n>        sampling temperature (default 0.1)",
  "  --max-turns <n>          headless action-turn limit (default 12)",
  "  --task-packet            include bounded exercise docs in initial context",
  "  --batch-actions          invite bounded independent actions in one reply",
  "  --yes                    approve every action (headless, CI)",
  "  --isolate                run in a detached temporary Git worktree",
  "  --promote                apply a verified isolated patch to the original",
  "  --allow-risk             override critical patch-risk promotion blocks",
  "  --from-issue <ref>       fetch a GitHub issue with gh and use it as the task",
  "  --pr                     publish a verified isolated run as one fresh draft PR",
  "  --hooks                  enable repository hooks for headless runs",
  "  --extensions             enable forge.json extensions for headless runs",
  "  --mcp                    start forge.json MCP servers for a headless run",
  "  --mode <mode>            workspace, read-only, or plan",
  "  --read-only              deny edits and command execution",
  "  --plan                   plan mode alias",
  "  --no-verify              skip the verification gate on completion",
  "  --sandbox <runtime>      run commands in host, docker, or podman",
  "  --image <image>          container image for a sandboxed runtime",
  "  --sandbox-network        allow network from the sandbox (off by default)",
  "  --sandbox-memory <MiB>   sandbox memory bound (default 4096)",
  "  --sandbox-cpus <n>       sandbox cpu bound (default 2)",
  "  --sandbox-pids <n>       sandbox process-count bound (default 512)",
  "  --sandbox-writable-root  give up the read-only container root",
  "  --sandbox-no-limits      drop resource bounds for runtimes that reject them",
  "  --native                 use the provider's tool-calling instead of the text protocol",
  "  --json                   one final machine-readable document",
  "  --stream-json            JSONL durable events plus one final result",
  "  --version                print the installed Forge version",
].join("\n");

export function inferredApiKeyEnv(baseUrl: string): string {
  try {
    const endpoint = new URL(baseUrl);
    if (endpoint.protocol === "https:" && endpoint.hostname === "api.groq.com") {
      return "GROQ_API_KEY";
    }
  } catch {
    // URL validation happens at the CLI/config boundary; fallback stays safe.
  }
  return DEFAULT_PROVIDER.apiKeyEnv;
}

/** Conservative public-service cap; explicit --tpm / FORGE_TPM always wins. */
export function inferredTokensPerMinute(baseUrl: string, model: string): number {
  try {
    const endpoint = new URL(baseUrl);
    if (
      endpoint.protocol === "https:" &&
      endpoint.hostname === "api.groq.com" &&
      model === "qwen/qwen3.6-27b"
    ) {
      return 8_000;
    }
  } catch {
    // Invalid URLs are rejected by config parsing or the provider itself.
  }
  return 0;
}

function providerFrom(options: Record<string, string | boolean>): ProviderConfig {
  const integer = (key: string, fallback: number): number => {
    const raw = options[key];
    const parsed = typeof raw === "string" ? Number.parseInt(raw, 10) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const number = (key: string, fallback: number): number => {
    const raw = options[key];
    const parsed = typeof raw === "string" ? Number(raw) : Number.NaN;
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const baseUrl =
    (typeof options["url"] === "string" ? options["url"] : undefined) ??
    process.env["FORGE_URL"] ??
    DEFAULT_PROVIDER.baseUrl;
  const model =
    (typeof options["model"] === "string" ? options["model"] : undefined) ??
    process.env["FORGE_MODEL"] ??
    DEFAULT_PROVIDER.model;
  const apiKeyEnv =
    (typeof options["api-key-env"] === "string" ? options["api-key-env"] : undefined) ??
    process.env["FORGE_API_KEY_ENV"] ??
    inferredApiKeyEnv(baseUrl);
  const rawTpm =
    (typeof options["tpm"] === "string" ? options["tpm"] : undefined) ?? process.env["FORGE_TPM"];
  const parsedTpm = rawTpm === undefined ? Number.NaN : Number.parseInt(rawTpm, 10);
  const tokensPerMinute =
    Number.isInteger(parsedTpm) && parsedTpm >= 0
      ? parsedTpm
      : inferredTokensPerMinute(baseUrl, model);
  return {
    ...DEFAULT_PROVIDER,
    baseUrl,
    model,
    apiKeyEnv,
    tokensPerMinute,
    temperature: number("temperature", DEFAULT_PROVIDER.temperature),
    maxTokens: integer("max-tokens", DEFAULT_PROVIDER.maxTokens),
    contextWindow: integer("context", DEFAULT_PROVIDER.contextWindow),
  };
}

export function positiveIntegerOption(
  value: string | boolean | undefined,
  fallback: number,
): number {
  const parsed = typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function transcriptBudgetChars(
  config: Pick<ProviderConfig, "contextWindow" | "maxTokens" | "tokensPerMinute">,
): number {
  const window = config.contextWindow > 0 ? config.contextWindow : 48_000;
  const replyReserve = config.maxTokens > 0 ? config.maxTokens : 4_096;
  const modelBudget = Math.max(32_000, Math.floor(Math.max(8_000, window - replyReserve) * 2.5));
  const rateLimit = config.tokensPerMinute ?? 0;
  if (rateLimit <= 0) return modelBudget;

  // TPM is a throughput envelope, not a context window. Code can tokenize at
  // close to two characters/token, so size conservatively and reserve both the
  // completion plus 10% for wrappers/tokenizer variance. This prevents a large
  // model window from producing a request the service tier refuses outright.
  const derivedReply =
    config.maxTokens > 0
      ? config.maxTokens
      : config.contextWindow <= 0
        ? 3_000
        : Math.max(
            512,
            Math.min(
              8_192,
              Math.floor(config.contextWindow / 8),
              Math.floor(config.contextWindow / 4),
            ),
          );
  const outputTokens =
    config.maxTokens > 0
      ? derivedReply
      : Math.min(derivedReply, Math.max(256, Math.floor(rateLimit / 8)));
  const safetyTokens = Math.max(256, Math.ceil(rateLimit * 0.1));
  const inputTokens = Math.max(1_024, rateLimit - outputTokens - safetyTokens);
  const rateBudget = Math.floor(inputTokens * 2.5);
  return Math.min(modelBudget, rateBudget);
}

function assistedBudget(config: ProviderConfig): number {
  const output = replyBudget(config);
  const rate = config.tokensPerMinute ?? 0;
  return Math.max(
    0,
    Math.min(
      transcriptBudgetChars(config),
      config.contextWindow - output - 512,
      rate > 0 ? rate - output - Math.max(256, Math.ceil(rate * 0.1)) : Infinity,
    ),
  );
}

export function taskContextBudgetChars(config: ProviderConfig, fixedChars = 0): number {
  const available = transcriptBudgetChars(config) - Math.max(0, fixedChars) - 1_000;
  return Math.max(2_000, Math.min(24_000, available));
}

/** Keep setup, newest turns, and high-value omitted evidence under budget. */
export function boundTranscript(messages: readonly Message[], budgetChars: number): Message[] {
  return compactTranscript(messages, budgetChars);
}

function parseArgs(argv: readonly string[]): {
  command: string | null;
  rest: string[];
  options: Record<string, string | boolean>;
} {
  const options: Record<string, string | boolean> = {};
  const rest: string[] = [];
  let command: string | null = null;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index] ?? "";
    if (token.startsWith("--")) {
      const name = token.slice(2);
      const next = argv[index + 1];
      if (next !== undefined && !next.startsWith("--")) {
        options[name] = next;
        index += 1;
      } else {
        options[name] = true;
      }
      continue;
    }
    if (command === null) command = token;
    else rest.push(token);
  }
  return { command, rest, options };
}

/**
 * A malformed explicit provider, workspace or permission selection must not
 * be treated as an omitted option (which would inherit defaults/environment).
 * Keep the existing space-separated syntax and reject ambiguity before any
 * repository inspection, provider discovery, or generation.
 */
function selectorFlagError(argv: readonly string[]): string | null {
  const selectors = new Set(["url", "model", "profile", "api-key-env", "repo", "mode"]);
  const seen = new Set<string>();
  for (const [index, token] of argv.entries()) {
    if (!token.startsWith("--")) continue;
    const flag = token.slice(2);
    const name = flag.split("=", 1)[0] ?? "";
    if (!selectors.has(name)) continue;
    if (flag !== name) return `--${name} needs a separate value (use --${name} <value>).`;
    if (seen.has(name)) return `--${name} may only be specified once.`;
    seen.add(name);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--") || !next.trim())
      return `--${name} needs a nonempty value.`;
  }
  return null;
}

/** Explicit resource limits must never be truncated or replaced by defaults. */
function budgetFlagError(argv: readonly string[], usesProviderBudget: boolean): string | null {
  const budgets = new Set(["context", "max-tokens", "max-turns", "temperature", "tpm"]);
  const seen = new Set<string>();
  const unsignedInteger = (value: string): boolean =>
    /^[0-9]+$/.test(value) && Number.isSafeInteger(Number(value));
  const valid = (name: string, value: string): boolean => {
    if (name === "temperature") {
      // Decimal (including conventional scientific notation), not Number's
      // implicit empty/hex/binary conversions or non-finite values.
      return (
        /^\+?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(value) &&
        Number.isFinite(Number(value)) &&
        Number(value) >= 0 &&
        Number(value) <= 2
      );
    }
    return unsignedInteger(value) && (name !== "max-turns" || Number(value) > 0);
  };
  for (const [index, token] of argv.entries()) {
    if (!token.startsWith("--")) continue;
    const flag = token.slice(2);
    const name = flag.split("=", 1)[0] ?? "";
    if (!budgets.has(name)) continue;
    if (flag !== name) return `--${name} needs a separate value (use --${name} <number>).`;
    if (seen.has(name)) return `--${name} may only be specified once.`;
    seen.add(name);
    const next = argv[index + 1];
    if (next === undefined || !valid(name, next)) {
      const range =
        name === "temperature"
          ? "a decimal number from 0 to 2"
          : name === "max-turns"
            ? "a positive safe integer"
            : "a nonnegative safe integer";
      return `--${name} needs ${range}.`;
    }
  }
  // A valid explicit CLI cap overrides the environment, including zero.
  const envTpm = process.env["FORGE_TPM"];
  if (usesProviderBudget && !seen.has("tpm") && envTpm !== undefined && !unsignedInteger(envTpm))
    return "FORGE_TPM needs a nonnegative safe integer (0 disables the cap).";
  return null;
}

/**
 * The stable half of the prompt: the protocol and the rules, and nothing that
 * depends on the task.
 *
 * The repository used to be pasted in here, which was wrong twice over. It made
 * the system prompt change with the directory, defeating any prompt cache the
 * endpoint keeps; and it was the *same* listing whatever the task was, so the
 * one part of the prompt that should respond to what was asked never did.
 */
export function systemPrompt(
  native = false,
  batchActions = false,
  mode: PermissionMode = "workspace",
  mcpTools: readonly McpToolSummary[] | null = null,
  worklist = false,
): string {
  return [
    "You are a careful coding agent working inside a single repository.",
    "",
    // A model given native tools does not need the text protocol described, and
    // describing both invites it to mix them: half a tool call and half a
    // SEARCH block decodes to neither. The MCP tool listing appears only when
    // servers are enabled for this run; native providers still need it because
    // the discovered names are not part of the static tool schema.
    ...(native
      ? mcpTools === null
        ? []
        : [...mcpToolListing(mcpTools), ""]
      : [textProtocolPrompt(mcpTools === null ? {} : { mcpTools }), ""]),
    "Rules:",
    "- Read a file before you edit it.",
    ...(batchActions
      ? [
          "- Batch independent reads and searches when that saves a turn.",
          "- You may send several small edits only for files whose exact current",
          "  contents you have already seen. Never mix a new read with a blind edit.",
        ]
      : ["- One small edit per reply. Large replies get truncated and are wasted."]),
    "- Never invent file contents. If you have not read it, read it.",
    ...(worklist
      ? [
          "- Reviewed worklist: no command proposals; only exact owner edits and the ordinary configured completion checks.",
        ]
      : [
          "- Before editing a non-stub implementation, run the narrowest relevant test",
          "  once. If it already passes, preserve the working code.",
          "- A missing test runner or dependency is setup failure, not a failing test.",
          "  Set up the repository and rerun the test before editing implementation code.",
        ]),
    // Underspecified requests are where a small model does the most damage,
    // and it does it confidently. Asked to "make it better", the 30B added two
    // functions nobody mentioned, a default export, and edits to package.json.
    // None of it was wrong; none of it was asked for, and all of it has to be
    // read and undone by someone.
    "- Do the smallest thing that satisfies the request. Do not add functions,",
    "  exports, files or configuration that were not asked for.",
    "- If the request is ambiguous, make the narrowest reasonable change and say",
    "  in your DONE line what you assumed, rather than doing several things.",
    ...(mode === "plan"
      ? [
          "- PLAN MODE: do not edit files or run commands. Inspect with reads and searches only.",
          "- Finish with a concrete ordered implementation plan naming files, tests, risks, and assumptions.",
        ]
      : mode === "read-only"
        ? [
            "- READ-ONLY MODE: do not edit files or run commands.",
            "- Answer from repository inspection and state uncertainty explicitly.",
          ]
        : []),
  ].join("\n");
}

/** Like POSIX lexists: true for files, directories, and broken symlinks. */
function entryExists(target: string): boolean {
  try {
    lstatSync(target);
    return true;
  } catch {
    return false;
  }
}

function currentEntryMatches(
  target: string,
  entryType: EntryType,
  expectedRevision: string | null,
  expectedMode: number | null | undefined,
): boolean {
  try {
    const stat = lstatSync(target);
    const currentRevision =
      entryType === "directory"
        ? stat.isDirectory() && !stat.isSymbolicLink()
          ? null
          : "mismatch"
        : entryType === "symlink"
          ? stat.isSymbolicLink()
            ? revisionOfBytes(Buffer.from(readlinkSync(target), "utf8"))
            : "mismatch"
          : stat.isFile() && !stat.isSymbolicLink()
            ? revisionOf(target)
            : "mismatch";
    return (
      currentRevision === expectedRevision &&
      (process.platform === "win32" ||
        expectedMode === null ||
        expectedMode === undefined ||
        (stat.mode & 0o7777) === expectedMode)
    );
  } catch {
    return false;
  }
}

/** Files small enough that showing one is cheaper than a round trip to read it. */
const INLINE_FILE_MAX_CHARS = 6_000;
/**
 * Times a passing suite must pass before the completion gate believes it.
 *
 * Two, not more: one contradiction is enough to prove a pass does not
 * reproduce, and every extra round is paid on the success path of every run.
 */
const VERIFY_CONFIRMATIONS = 2;

/**
 * The task-dependent half: which files matter for *this* request.
 *
 * Ranked rather than dumped, and the top few are inlined whole. Inlining is the
 * point. A small model that is handed the file it needs can edit on turn one;
 * one handed a list of names has to spend a turn on READ, and every extra turn
 * is another chance to truncate, to guess an anchor, or to forget what it was
 * doing. The budget stops that from becoming "paste the whole repository".
 *
 * Returns the receipt too, so `/context` can show what was chosen and what just
 * missed the cut. A retrieval change nobody can inspect is a retrieval change
 * nobody can defend.
 */
export async function taskContext(
  workspace: Workspace,
  task: string,
  budgetChars: number,
  taskPacket = false,
): Promise<{ text: string; receipt: ContextReceipt }> {
  const index = indexRepository(workspace.root);
  const paths = repositoryFiles(index);
  const ranked = scoreFiles(paths, task);
  const hasCodeShapedIdentifier =
    /\b(?:[A-Za-z_$][A-Za-z0-9_$]*\.[A-Za-z_$][A-Za-z0-9_$]*|[A-Za-z_$]*[a-z][A-Z][A-Za-z0-9_$]*|[A-Z][A-Z0-9_$]{2,})\b/.test(
      task,
    );
  const supportedSourceFiles = paths.filter((candidate) =>
    /\.(?:[cm]?[jt]sx?)$/i.test(candidate),
  ).length;
  const semantic =
    hasCodeShapedIdentifier && supportedSourceFiles <= 200
      ? (await import("./symbols.js")).semanticContextPaths(workspace.root, task, index)
      : [];
  const semanticByPath = new Map(semantic.map((item) => [item.path, item]));
  const enriched = ranked
    .map((item) => {
      const evidence = semanticByPath.get(item.path ?? item.id);
      if (evidence === undefined) return item;
      return {
        ...item,
        score: item.score + evidence.score,
        reason:
          item.reason === "no query token matched"
            ? evidence.reason
            : `${item.reason}; ${evidence.reason}`,
      };
    })
    .sort((left, right) => right.score - left.score || left.id.localeCompare(right.id));
  const inlineBudget = Math.floor(budgetChars * 0.7);
  let inlined = 0;
  const inlinedPaths = new Map<string, string>();

  // "the tests fail — find and fix the bug" names no file, so a lexical scorer
  // gives every candidate zero and nothing is inlined — the model is handed a
  // list of names and must spend turns reading. That was 250 seconds per run on
  // exactly such a task, against 17 for a competitor that can grep.
  //
  // So when nothing matched, everything is a candidate: the budget decides
  // rather than the score. On a repository too large for that the budget bites
  // immediately and this costs nothing; on a small one it hands over the whole
  // problem at once, which is the case where a small model does best.
  const nothingMatched = enriched.every((item) => item.score <= 0);
  const smallRepositoryFallback = nothingMatched && paths.length <= 80;

  const items = enriched.map((item) => {
    const relative = item.path ?? item.text;
    // Only files the query matched are worth their contents -- unless nothing
    // matched at all, in which case withholding them helps no one.
    if ((item.score <= 0 && !smallRepositoryFallback) || inlined >= inlineBudget) {
      return item;
    }
    let contents: string;
    try {
      const read = readRepositoryText(workspace.root, relative, {
        maxChars: INLINE_FILE_MAX_CHARS + 1,
      });
      if (read.truncated || read.content.length > INLINE_FILE_MAX_CHARS) return item;
      contents = read.content;
    } catch {
      return item;
    }
    inlined += contents.length;
    inlinedPaths.set(relative, contents);
    return {
      ...item,
      kind: "file" as const,
      text: `${relative} — exact contents, quote from this and nothing else:\n${contents}`,
      reason: `${item.reason}; inlined ${contents.length} chars`,
    };
  });

  // Pull in what the inlined files import, before the listing, so a dependency
  // competes for budget on its own merit rather than as an afterthought.
  const alreadyInlined = new Set(inlinedPaths.keys());
  const resolve = createRepositoryModuleResolver(workspace.root, index);
  const followed: ContextItem[] = [];
  for (const item of items) {
    if (item.kind !== "file" || item.path === undefined) continue;
    const source = inlinedPaths.get(item.path);
    if (source === undefined) continue;
    for (const candidate of resolve(item.path, source)) {
      if (alreadyInlined.has(candidate)) continue;
      let contents: string;
      try {
        const read = readRepositoryText(workspace.root, candidate, {
          maxChars: INLINE_FILE_MAX_CHARS + 1,
        });
        if (read.truncated || read.content.length > INLINE_FILE_MAX_CHARS) continue;
        contents = read.content;
      } catch {
        continue;
      }
      alreadyInlined.add(candidate);
      followed.push({
        id: `import:${candidate}`,
        kind: "file",
        path: candidate,
        text: `${candidate} — exact contents, quote from this and nothing else:\n${contents}`,
        mandatory: false,
        // Just below its importer: included when the importer is, dropped
        // first when the budget is tight.
        score: Math.max(1, item.score - 1),
        reason: `imported by ${item.path}`,
      });
    }
  }
  items.push(...followed);

  const instructions = projectInstructionItems(workspace.root, task);
  // At most one keyword-matched skill, scored below instructions: it competes
  // for budget like everything else and its selection lands in the receipt.
  const skills = projectSkillItems(workspace.root, task);
  const packet = taskPacket ? taskPacketItems(workspace, task) : [];

  const listingItem = {
    id: "project-map",
    kind: "listing" as const,
    text: projectMap(index, Math.min(8_000, Math.max(2_000, Math.floor(budgetChars * 0.25)))),
    mandatory: true,
    score: 0,
    reason: "bounded complete repository map",
  };
  return compile([listingItem, ...instructions, ...skills, ...packet, ...items], budgetChars);
}

/** Known student-facing specification files hidden behind dot-directory listing rules. */
function taskPacketItems(workspace: Workspace, task: string): ContextItem[] {
  if (!/\b(exercise|implement|specification|requirements?|tests?)\b/i.test(task)) return [];
  return [".docs/introduction.md", ".docs/instructions.md", ".docs/instructions.append.md"].flatMap(
    (relative, index) => {
      try {
        const contents = workspace.read(relative);
        if (!contents.trim()) return [];
        return [
          {
            id: `packet:${relative}`,
            kind: "instruction" as const,
            path: relative,
            text: `${relative} — task specification:\n${contents}`,
            mandatory: false,
            score: 800 - index,
            reason: "known student-facing exercise specification",
          },
        ];
      } catch {
        return [];
      }
    },
  );
}

/** Executes the non-edit tools. Reads are unrestricted inside the workspace. */
function makeTools(
  workspace: Workspace,
  signal?: AbortSignal,
  backend: ExecutionBackend = hostExecutionBackend,
  mcp: McpManager | null = null,
) {
  return {
    // Keeps the bytes every edit replaced, so `forge undo` has something to
    // restore from. Content-addressed, so an unchanged file body costs nothing
    // however many times it is edited around.
    retain: (content: string | Buffer) =>
      typeof content === "string"
        ? storeObject(workspace.root, content)
        : storeObjectBytes(workspace.root, content),
    runTool: async (proposal: {
      kind: string;
      tool?: string;
      arguments?: Record<string, unknown>;
    }) => {
      const args = proposal.arguments ?? {};
      try {
        if (proposal.tool === "read") {
          const target = String(args["path"] ?? "");
          const start = typeof args["start"] === "number" ? args["start"] : undefined;
          const end = typeof args["end"] === "number" ? args["end"] : undefined;
          const read = readRepositoryText(workspace.root, target, {
            ...(start === undefined ? {} : { start }),
            ...(end === undefined ? {} : { end }),
          });
          const range = `${read.startLine}-${read.endLine} of ${read.totalLines}`;
          const continuation =
            read.truncated && read.endLine < read.totalLines
              ? `\n[read truncated; continue with READ ${read.path}:${read.endLine + 1}-${Math.min(read.totalLines, read.endLine + 200)}]`
              : "";
          return {
            ok: true,
            output: `${read.path} — exact lines ${range}, quote from this and nothing else:\n${read.content}${continuation}`,
          };
        }
        if (proposal.tool === "list") {
          const listed = listRepository(workspace.root, String(args["path"] ?? "."));
          return { ok: true, output: listed.output };
        }
        if (proposal.tool === "glob") {
          const result = globRepository(
            workspace.root,
            String(args["pattern"] ?? ""),
            String(args["path"] ?? "."),
          );
          return {
            ok: true,
            output: `${result.output}${result.truncated ? "\n[glob results truncated]" : ""}`,
          };
        }
        if (proposal.tool === "grep") {
          const result = searchRepository(workspace.root, String(args["pattern"] ?? ""), {
            path: String(args["path"] ?? "."),
            ...(typeof args["glob"] === "string" ? { glob: args["glob"] } : {}),
            ignoreCase: args["ignoreCase"] === true,
            literal: args["literal"] === true,
            context: typeof args["context"] === "number" ? args["context"] : 0,
          });
          return {
            ok: true,
            output: `${result.output}\n[${result.hits} matches in ${result.filesScanned} files${result.truncated ? "; truncated" : ""}]`,
          };
        }
        if (proposal.tool === "search") {
          const result = searchRepository(workspace.root, String(args["query"] ?? ""), {
            path: String(args["path"] ?? "."),
            literal: true,
            maxHits: 100,
          });
          return {
            ok: true,
            output: `${result.output}\n[${result.hits} matches in ${result.filesScanned} files${result.truncated ? "; truncated" : ""}]`,
          };
        }
        if (proposal.tool === "related") {
          return {
            ok: true,
            output: relatedRepository(workspace.root, String(args["path"] ?? "")).output,
          };
        }
        if (
          proposal.tool === "symbol" ||
          proposal.tool === "references" ||
          proposal.tool === "callers"
        ) {
          // Load the parser only for project intelligence. Ordinary runs should
          // not pay the compiler API's startup and memory cost.
          const { findRepositoryCallers, findRepositoryReferences, findRepositorySymbols } =
            await import("./symbols.js");
          const query = String(args["query"] ?? "");
          const symbolOptions = { path: String(args["path"] ?? ".") };
          return {
            ok: true,
            output:
              proposal.tool === "symbol"
                ? findRepositorySymbols(workspace.root, query, symbolOptions).output
                : proposal.tool === "references"
                  ? findRepositoryReferences(workspace.root, query, symbolOptions).output
                  : findRepositoryCallers(workspace.root, query, symbolOptions).output,
          };
        }
        if (proposal.tool === "run") {
          // The command reaches here only after the approval gate: for `run`
          // the human is the allowlist. How it executes is still bounded --
          // token array, no shell, group-killed on timeout, output capped.
          const command = args["command"];
          if (!Array.isArray(command) || command.some((t) => typeof t !== "string")) {
            return { ok: false, output: "run needs a token array, e.g. RUN npm test" };
          }
          const invocation = resolveCommandInvocation(command as string[], workspace.root);
          if (!invocation.ok) return { ok: false, output: invocation.output };
          const result = await backend.run(invocation.command, {
            cwd: invocation.cwd,
            root: workspace.root,
            signal,
          });
          const prefix = invocation.notice === null ? "" : `${invocation.notice}\n`;
          if (result.timedOut) {
            return {
              ok: false,
              output: `${prefix}timed out after ${result.seconds.toFixed(0)}s\n${result.output}`,
            };
          }
          const status = result.code === 0 ? "exit 0" : `exit ${result.code}`;
          return { ok: result.code === 0, output: `${prefix}${status}\n${result.output}` };
        }
        if (proposal.tool === "mcp") {
          // Reached only after the approval gate, like `run`: the human saw
          // the exact server, tool, and JSON arguments. The manager bounds how
          // it executes -- per-call timeout, output clip, frozen tool set.
          if (mcp === null) {
            return {
              ok: false,
              output:
                "MCP is not enabled for this run. Declare servers under mcp.servers in forge.json and start forge with --mcp.",
            };
          }
          const nested = args["arguments"];
          return await mcp.call(
            String(args["server"] ?? ""),
            String(args["tool"] ?? ""),
            nested !== null && typeof nested === "object" && !Array.isArray(nested)
              ? (nested as Record<string, unknown>)
              : {},
          );
        }
        return {
          ok: false,
          output: `the ${String(proposal.tool)} tool is not available in this build`,
        };
      } catch (error) {
        return { ok: false, output: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}

/**
 * Where this run's commands execute.
 *
 * Flags win over `forge.json` so an operator can contain a run without editing
 * a file the model can also edit. Resolution can throw -- a container runtime
 * named without an image -- and the caller reports that rather than silently
 * falling back to the host, because a silent fallback would run unsandboxed
 * exactly when someone asked for a sandbox.
 *
 * Exported for tests: the flag/config precedence is a security property, and
 * asserting it needs the function, not a full CLI run.
 */
export function executionBackendFor(
  project: ProjectConfig,
  options: Readonly<Record<string, string | boolean>>,
): ExecutionBackend {
  const requested = options["sandbox"];
  const runtime =
    typeof requested === "string" && requested !== ""
      ? (requested as ExecutionRuntime)
      : project.execution?.runtime;
  if (runtime !== undefined && !["host", "docker", "podman"].includes(runtime)) {
    throw new Error(`unknown execution runtime: ${runtime}; use host, docker, or podman`);
  }
  const image = typeof options["image"] === "string" ? options["image"] : project.execution?.image;
  const bound = (name: string, integer: boolean): number | undefined => {
    const raw = options[name];
    if (raw === undefined) return undefined;
    const value = typeof raw === "string" ? Number(raw) : Number.NaN;
    if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) {
      throw new Error(`--${name} needs a positive ${integer ? "integer" : "number"}`);
    }
    return value;
  };
  return resolveExecutionBackend({
    runtime,
    image,
    network: options["sandbox-network"] === true || project.execution?.network === true,
    memoryMiB: bound("sandbox-memory", true) ?? project.execution?.memoryMiB,
    cpus: bound("sandbox-cpus", false) ?? project.execution?.cpus,
    pids: bound("sandbox-pids", true) ?? project.execution?.pids,
    tmpfsMiB: project.execution?.tmpfsMiB,
    readOnlyRoot:
      options["sandbox-writable-root"] === true ? false : project.execution?.readOnlyRoot,
    limits: options["sandbox-no-limits"] === true ? false : project.execution?.limits,
  });
}

function makeRunEffects(
  workspace: Workspace,
  signal: AbortSignal,
  mode: PermissionMode,
  backend: ExecutionBackend = hostExecutionBackend,
  mcp: McpManager | null = null,
) {
  const tools = makeTools(workspace, signal, backend, mcp);
  if (mode === "workspace") return { workspace, ...tools };
  const refusal = modeRefusal(mode);
  return {
    workspace,
    ...tools,
    authorize: (proposal: ActionProposal): string | null => (mutates(proposal) ? refusal : null),
  };
}

function restoredSession(
  root: string,
  requestedId: string | undefined,
): { id: string; messages: Message[]; turns: number; notice: string } | { error: string } {
  const store = new SessionStore(root);
  const id = requestedId || store.list()[0]?.id;
  if (id === undefined) return { error: "nothing recorded here to resume" };
  const journal = store.load(id);
  if (journal === null) return { error: `no such session: ${id}` };
  if (journal.all().some((event) => event.type === "run.started" && event.worklist !== undefined))
    return {
      error:
        "Worklist execution cannot resume; inspect the historical receipt with forge show. A new reviewed task is required.",
    };
  const recovery = sessionRecovery(journal);
  if (recovery === null)
    return {
      error: `session ${id} contains mixed or invalid request history; inspect with forge show instead`,
    };
  return {
    id,
    messages: [{ role: "user", content: recovery.context }],
    turns: recovery.turns,
    notice: recovery.notice,
  };
}

/**
 * Drive one turn: stream, decode incrementally, hand the turn to the run.
 *
 * Decoding as the bytes arrive is what lets a proposal be shown while the model
 * is still talking. Nothing is *applied* until the turn completes and the user
 * approves, so an incremental view never becomes an incremental effect.
 */
async function oneTurn(
  run: Run,
  config: ProviderConfig,
  messages: Message[],
  signal: AbortSignal,
  onDelta: (text: string) => void,
  tracePath: string | null,
  native: boolean,
  batchActions: boolean,
  guided?: GuidedEditing,
  assisted?: AssistedRun,
  originalTask?: string,
  assistedCurrent?: () => boolean,
  assistedOwnerCurrent?: (path: string, revision: string) => boolean,
): Promise<{
  text: string;
  final: string | null;
  results: ActionResult[];
  finished: boolean;
  /** The run produced no action for several turns and should stop. */
  stalled: boolean;
  guardNotice: string | null;
  committedMutation: boolean;
  ranCommand: boolean;
}> {
  // Which codec is a per-endpoint decision, not a belief about which is better.
  // Text wins for weak models -- it removes the JSON escaping that dominates
  // their truncation failures -- and native wins where the provider constrains
  // generation to the schema. Both decode to the same ActionProposal, so
  // nothing below this line can tell which ran.
  let raw = "";
  let turn: TurnIntent;
  const compaction =
    guided === undefined
      ? compactTranscriptReported(
          messages,
          assisted === undefined ? transcriptBudgetChars(config) : assistedBudget(config),
        )
      : { messages: guided.messages(), report: null };
  let requestMessages = compaction.messages;
  // Recorded only when the transcript was actually altered, so a turn that fit
  // its budget stays silent in the journal.
  if (assisted === undefined && compaction.report !== null) run.recordCompaction(compaction.report);
  let guidedDecoded: ReturnType<GuidedEditing["decode"]> | undefined;
  if (guided !== undefined) {
    raw = await guidedCompletion(config, requestMessages, signal);
    onDelta(raw);
    guidedDecoded = guided.decode(raw);
    turn = guidedDecoded.turn;
  } else if (assisted !== undefined) {
    const validate = (candidate: readonly Message[]) =>
      validateAssistedPrompt(config, candidate, originalTask ?? "", assisted.currentNote);
    try {
      validate(requestMessages);
      if (compaction.report !== null) run.recordCompaction(compaction.report);
    } catch (error) {
      const refuseOriginal = (): never => {
        if (compaction.report !== null) run.recordCompaction(compaction.report);
        throw error;
      };
      // Only the existing byte/throughput admission refusal can enter this
      // fallback; no provider request has been issued or budget renewed.
      if (
        !(error instanceof AssistedPromptCapacityError) ||
        !assisted.active() ||
        assistedCurrent?.() !== true ||
        assistedOwnerCurrent === undefined
      )
        return refuseOriginal();
      const reduced = assisted.failedHistory.reduce(
        messages,
        requestMessages,
        run.journal.all(),
        assisted.attempts,
        run.snapshot().turn,
        error.reason,
        assistedPromptByteLimit(config),
        assistedOwnerCurrent,
        validate,
      );
      if (
        reduced === null ||
        !assisted.active() ||
        assistedCurrent?.() !== true ||
        run.snapshot().pendingApproval !== null ||
        run.snapshot().done
      )
        return refuseOriginal();
      const seq = run.recordAssisted(reduced.audit);
      if (
        !(await assisted.waitPersisted(seq)) ||
        !assisted.active() ||
        assistedCurrent?.() !== true
      )
        throw new Error("Assisted context reduction was not persisted or became stale.");
      requestMessages = reduced.messages;
    }
    if (!assisted.active() || assisted.attempts >= assisted.maxTurns)
      throw new Error("Assisted run exhausted or cancelled.");
    const seq = run.recordAssisted({ kind: "attempt", attempt: ++assisted.attempts });
    if (
      !(await assisted.waitPersisted(seq)) ||
      !assisted.active() ||
      assistedCurrent?.() !== true ||
      !assisted.active()
    )
      throw new Error("Assisted attempt not persisted, cancelled or stale.");
    raw = await guidedCompletion(config, requestMessages, signal);
    if (!assisted.active()) throw new Error("Assisted run cancelled before processing response.");
    onDelta(raw);
    const codec = new TextCodec();
    codec.feed(raw);
    turn = codec.finish();
    assisted.currentNote = null;
  } else if (native) {
    const codec = new NativeCodec();
    for await (const delta of streamNative(config, requestMessages, { signal })) {
      if (delta.text) {
        raw += delta.text;
        onDelta(delta.text);
      }
      codec.feed(delta);
    }
    turn = codec.finish();
  } else {
    const codec = new TextCodec();
    for await (const delta of streamCompletion(config, requestMessages, { signal })) {
      raw += delta;
      codec.feed(delta);
      onDelta(delta);
    }
    turn = codec.finish();
  }
  const decodedProposalCount = turn.proposals.length;
  const bounded = boundTurnIntent(
    turn,
    batchActions
      ? { proposals: 12, runs: 3, mutations: 2, filesystem: 8 }
      : { proposals: 8, runs: 2, mutations: 1, filesystem: 4 },
  );
  turn = bounded.turn;

  // FORGE_TRACE writes the exact bytes the model produced, per turn. This is
  // the first piece of the reliability laboratory: when a run misbehaves, the
  // question "what did the model actually say" must never be answered by
  // reconstruction.
  // Recorded unconditionally, not behind a flag. A corpus you have to remember
  // to switch on is empty exactly when you need it -- after the run that went
  // wrong. One line per turn is cheap, and `.forge/` is gitignored.
  for (const target of [tracePath, process.env["FORGE_TRACE"]]) {
    if (!target) continue;
    try {
      appendFileSync(
        target,
        `${JSON.stringify({ raw, proposals: turn.proposals, decodedProposalCount, droppedProposalCount: bounded.dropped, repairs: turn.repairs, final: turn.final, ...(guided === undefined ? {} : { guided: true }) })}\n`,
        "utf8",
      );
    } catch {
      // Recording is diagnostics. A full disk or a read-only checkout must not
      // take the run down with it.
    }
  }
  const outcome = await run.submit({ ...turn, repairs: turn.repairs });
  if (guided !== undefined && guidedDecoded !== undefined)
    guided.settle(guidedDecoded, outcome.results);
  // The transcript gets the *canonical* rendering, not `raw`. See renderTurn.
  return {
    text: renderTurn(turn),
    final: turn.final,
    results: outcome.results,
    finished: outcome.finished,
    stalled: outcome.stalled === true,
    guardNotice: guidedDecoded?.notice ?? bounded.notice,
    committedMutation: outcome.results.some(
      (result) =>
        result.ok &&
        ["applied ", "deleted ", "created directory ", "moved ", "copied "].some((prefix) =>
          result.output.startsWith(prefix),
        ),
    ),
    ranCommand: turn.proposals.some(
      (proposal) => proposal.kind === "call" && proposal.tool === "run",
    ),
  };
}

export async function main(
  argv: readonly string[],
  io: IO = consoleIO,
  input: ServeInput = process.stdin,
): Promise<number> {
  const { command, rest, options } = parseArgs(argv);
  const assistRequested = argv.some((token) => /^--assist(?:-seconds)?(?:=|$)/.test(token));
  if (assistRequested) {
    const allowed = new Set([
      "assist",
      "assist-seconds",
      "worklist",
      "repo",
      "url",
      "model",
      "profile",
      "context",
      "max-tokens",
      "max-turns",
      "temperature",
      "tpm",
      "api-key-env",
    ]);
    const flags = argv.filter((token) => token.startsWith("--"));
    if (
      command !== "run" ||
      options["assist"] !== true ||
      process.stdin.isTTY !== true ||
      process.stdout.isTTY !== true ||
      typeof options["worklist"] !== "string" ||
      new Set(flags).size !== flags.length ||
      flags.some((flag) => !allowed.has(flag.slice(2))) ||
      Object.entries(options).some(([name, value]) =>
        name === "assist" ? value !== true : typeof value !== "string" || !value.trim(),
      ) ||
      ["assist-seconds", "context", "max-tokens", "max-turns"].some(
        (name) => options[name] !== undefined && !/^[1-9][0-9]{0,8}$/.test(String(options[name])),
      ) ||
      Number(options["assist-seconds"] ?? 600) > 1800
    ) {
      io.err(
        "Assisted run requires an explicit reviewed text worklist in a real terminal, supported flags, and wall budget 1–1800 seconds; no --yes or JSON.",
      );
      return 2;
    }
  }
  const nativeProbeRequested = argv.some(
    (token) => token === "--native-probe" || token.startsWith("--native-probe="),
  );
  if (nativeProbeRequested) {
    const allowedValues = [
      "repo",
      "profile",
      "url",
      "model",
      "api-key-env",
      "context",
      "max-tokens",
    ];
    const flags = argv.filter((token) => token.startsWith("--"));
    if (
      command !== "doctor" ||
      options["native-probe"] !== true ||
      rest.length !== 0 ||
      new Set(flags).size !== flags.length ||
      Object.entries(options).some(([name, value]) =>
        name === "native-probe" || name === "json"
          ? value !== true
          : !allowedValues.includes(name) || typeof value !== "string" || !value.trim(),
      ) ||
      ["context", "max-tokens"].some(
        (name) => options[name] !== undefined && !/^[1-9][0-9]{0,8}$/.test(String(options[name])),
      ) ||
      (options["api-key-env"] !== undefined &&
        !/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(options["api-key-env"])))
    ) {
      io.err(
        "--native-probe requires forge doctor, no task or catalog-only flag, and only explicit endpoint/model/profile and optional context/token settings.",
      );
      return 2;
    }
  }

  if (options["version"] === true || command === "version") {
    io.out(FORGE_VERSION);
    return 0;
  }
  if (options["help"] === true || command === "help") {
    io.out(USAGE);
    return 0;
  }
  // Readable without starting a run, so a client can negotiate before it
  // launches anything -- and without a repository, so it works from anywhere.
  if (command === "contract") {
    io.out(JSON.stringify(contractHeader().contract, null, 2));
    return 0;
  }

  const selectorError = selectorFlagError(argv);
  if (selectorError !== null) {
    io.err(selectorError);
    return 2;
  }

  if (command === "worklist") return worklistPreviewCommand(argv, rest, options, io);

  if (options["catalog-only"] !== undefined && command !== "doctor") {
    io.err("--catalog-only is supported only by forge doctor");
    return 2;
  }
  // serve is stream-json by construction: its whole surface is the envelope
  // stream, so the flag is implied rather than required.
  if (command === "serve") options["stream-json"] = true;
  if (options["json"] === true && options["stream-json"] === true) {
    io.err("Choose either --json or --stream-json, not both.");
    return 2;
  }
  const root = path.resolve(typeof options["repo"] === "string" ? options["repo"] : ".");
  const workspace = new Workspace(root);
  let mode: PermissionMode;
  try {
    mode = resolvePermissionMode(options, command ?? "");
  } catch (error) {
    io.err(error instanceof Error ? error.message : String(error));
    return 2;
  }
  const requestedWorklist = options["worklist"];
  const guidedRequested = argv.some(
    (token) => token === "--guided-edit" || token.startsWith("--guided-edit="),
  );
  if (guidedRequested) {
    const allowed = new Set([
      "guided-edit",
      "worklist",
      "repo",
      "url",
      "model",
      "profile",
      "context",
      "max-tokens",
      "max-turns",
      "temperature",
      "tpm",
      "api-key-env",
      "yes",
      "json",
      "stream-json",
    ]);
    const flags = argv.filter((token) => token.startsWith("--"));
    if (
      options["guided-edit"] !== true ||
      typeof requestedWorklist !== "string" ||
      command !== "run" ||
      mode !== "workspace" ||
      new Set(flags).size !== flags.length ||
      flags.some((flag) => !allowed.has(flag.slice(2))) ||
      ["context", "max-tokens", "max-turns"].some(
        (name) => options[name] !== undefined && !/^[1-9][0-9]{0,8}$/.test(String(options[name])),
      ) ||
      Object.entries(options).some(([name, value]) =>
        ["guided-edit", "yes", "json", "stream-json"].includes(name)
          ? value !== true
          : typeof value !== "string" || !value.trim(),
      )
    ) {
      io.err(
        "Guided edit requires explicit reviewed worklist, headless text workspace run and supported flags.",
      );
      return 2;
    }
  }
  if (
    argv.some(
      (token) =>
        token === "--worklist-json" ||
        token.startsWith("--worklist-json=") ||
        token === "--resume-worklist" ||
        token.startsWith("--resume-worklist=") ||
        token.startsWith("--worklist="),
    )
  ) {
    io.err(
      "Worklist generation and execution resume are not supported; provide an explicit reviewed JSON manifest with --worklist.",
    );
    return 2;
  }
  if (
    requestedWorklist !== undefined &&
    (typeof requestedWorklist !== "string" ||
      new Set(argv.filter((token) => token.startsWith("--"))).size !==
        argv.filter((token) => token.startsWith("--")).length ||
      argv.filter((token) => token === "--worklist").length !== 1 ||
      (options["max-turns"] !== undefined &&
        (typeof options["max-turns"] !== "string" ||
          !/^(?:[1-9]|1[0-9]|2[0-4])$/.test(options["max-turns"]))) ||
      command !== "run" ||
      mode !== "workspace" ||
      [
        "isolate",
        "promote",
        "pr",
        "allow-risk",
        "no-verify",
        "hooks",
        "extensions",
        "mcp",
        "from-issue",
        "batch-actions",
      ].some((flag) => options[flag] !== undefined))
  ) {
    io.err(
      "--worklist requires one explicit manifest, headless workspace run, configured verification, and no isolation/promotion/hooks/extensions/MCP/issue/batch options.",
    );
    return 2;
  }
  if (command === "resume" || command === "continue") {
    const store = new SessionStore(root);
    const id = rest[0] ?? store.list()[0]?.id;
    const journal = id === undefined ? null : store.load(id);
    if (
      journal?.all().some((event) => event.type === "run.started" && event.worklist !== undefined)
    ) {
      io.err(
        "Worklist execution cannot resume; inspect the historical receipt with forge show. A new reviewed task is required.",
      );
      return 2;
    }
  }
  const isolate = options["isolate"] === true;
  const promote = options["promote"] === true;
  const allowRisk = options["allow-risk"] === true;
  const hooksEnabled = options["hooks"] === true;
  if (promote && !isolate) {
    io.err("--promote requires --isolate.");
    return 2;
  }
  if (promote && options["no-verify"] === true) {
    io.err("--promote requires verification; remove --no-verify.");
    return 2;
  }
  const pr = options["pr"] === true;
  // A string value means a following positional was swallowed by the flag
  // parser; silently dropping a publication request is worse than refusing.
  if (typeof options["pr"] === "string") {
    io.err("--pr takes no value; place the task before the flag.");
    return 2;
  }
  if (pr && !isolate) {
    io.err("--pr requires --isolate.");
    return 2;
  }
  if (pr && options["no-verify"] === true) {
    io.err("--pr requires verification; remove --no-verify.");
    return 2;
  }
  if (allowRisk && (!isolate || (!promote && !pr))) {
    io.err("--allow-risk requires --isolate --promote or --isolate --pr.");
    return 2;
  }
  if (isolate && (command !== "run" || mode !== "workspace")) {
    io.err("--isolate is currently supported only by `forge run` in workspace mode.");
    return 2;
  }
  if (hooksEnabled && command !== "run" && command !== "plan") {
    io.err("--hooks is currently supported only by headless `forge run` and `forge plan`.");
    return 2;
  }
  const extensionsEnabled = options["extensions"] === true;
  if (extensionsEnabled && command !== "run") {
    io.err("--extensions is currently supported only by headless `forge run`.");
    return 2;
  }
  const mcpEnabled = options["mcp"] === true;
  if (mcpEnabled && command !== "run") {
    io.err("--mcp is currently supported only by headless `forge run`.");
    return 2;
  }
  const fromIssue = options["from-issue"];
  let issueReference: IssueReference | null = null;
  if (fromIssue !== undefined) {
    if (command !== "run" && command !== "plan") {
      io.err("--from-issue is currently supported only by `forge run` and `forge plan`.");
      return 2;
    }
    issueReference = typeof fromIssue === "string" ? parseIssueReference(fromIssue) : null;
    if (issueReference === null) {
      io.err("--from-issue needs <n>, #<n>, owner/repo#<n>, or a full github.com issue URL.");
      return 2;
    }
  }
  const offline =
    (command === "bench" && typeof options["agent"] === "string") ||
    command === "replay" ||
    command === "compare" ||
    command === "compare-little-coder" ||
    command === "sessions" ||
    command === "show" ||
    command === "undo" ||
    command === "init" ||
    command === "config" ||
    command === "profiles" ||
    command === "doctor";
  const budgetError = budgetFlagError(
    argv,
    !offline || command === "config" || command === "doctor",
  );
  if (budgetError !== null) {
    io.err(budgetError);
    return 2;
  }
  const projectResult = readProjectConfig(root);
  if (nativeProbeRequested && projectResult.errors.length > 0) {
    io.err("Invalid forge.json; fix the project configuration before native probing.");
    return 2;
  }
  for (const warning of projectResult.warnings) io.err(warning);
  for (const error of projectResult.errors) io.err(error);
  if (projectResult.errors.length > 0) return 2;
  const project = projectResult.config;
  let selectedProfile: ReturnType<typeof selectModelProfile>;
  try {
    selectedProfile = selectModelProfile(
      project,
      typeof options["profile"] === "string" ? options["profile"] : undefined,
    );
  } catch (error) {
    io.err(error instanceof Error ? error.message : String(error));
    return 2;
  }
  const profile = selectedProfile.profile;
  let config = providerFrom(options);
  // Precedence: explicit CLI/environment values beat the selected profile,
  // which beats project-level compatibility keys, which beat defaults.
  const explicitUrl = typeof options["url"] === "string" || Boolean(process.env["FORGE_URL"]);
  const explicitModel = typeof options["model"] === "string" || Boolean(process.env["FORGE_MODEL"]);
  const explicitApiKeyEnv =
    typeof options["api-key-env"] === "string" || Boolean(process.env["FORGE_API_KEY_ENV"]);
  const explicitTpm = typeof options["tpm"] === "string" || process.env["FORGE_TPM"] !== undefined;
  if (!explicitUrl) config = { ...config, baseUrl: profile.url ?? project.url ?? config.baseUrl };
  if (!explicitModel) config = { ...config, model: profile.model ?? project.model ?? config.model };
  if (!explicitApiKeyEnv) {
    config = {
      ...config,
      apiKeyEnv: profile.apiKeyEnv ?? project.apiKeyEnv ?? inferredApiKeyEnv(config.baseUrl),
    };
  }
  if (!explicitTpm) {
    config = {
      ...config,
      tokensPerMinute:
        profile.tokensPerMinute ??
        project.tokensPerMinute ??
        inferredTokensPerMinute(config.baseUrl, config.model),
    };
  }
  if (typeof options["context"] !== "string" && profile.contextWindow !== undefined) {
    config = { ...config, contextWindow: profile.contextWindow };
  }
  if (typeof options["max-tokens"] !== "string" && profile.maxTokens !== undefined) {
    config = { ...config, maxTokens: profile.maxTokens };
  }
  if (typeof options["temperature"] !== "string" && profile.temperature !== undefined) {
    config = { ...config, temperature: profile.temperature };
  }
  if (nativeProbeRequested) {
    io.err(
      "Native probe may send one generation request to the selected endpoint. A metered endpoint may charge.",
    );
    const result = await probeNativeCapability(config);
    if (options["json"] === true) io.out(JSON.stringify(result, null, 2));
    else {
      io.out(`Native tool decoding: ${result.nativeProbe.status} (${result.nativeProbe.reason})`);
      io.out(
        "No tool was executed, verification was not run, and model and mode remain unchanged.",
      );
    }
    return result.ok ? 0 : 2;
  }
  if (typeof options["max-turns"] !== "string" && profile.maxTurns !== undefined) {
    options["max-turns"] = String(profile.maxTurns);
  }
  // Resolve the effective CLI/profile/default budget before validating the
  // worklist and before model discovery or provider preflight. The exact same
  // value is later consumed from the receipt by the headless loop.
  let checkedWorklist: CheckedWorklist | undefined;
  let guidedEditing: GuidedEditing | undefined;
  if (typeof requestedWorklist === "string") {
    try {
      checkedWorklist = CheckedWorklist.load(
        workspace,
        requestedWorklist,
        rest.join(" ").trim(),
        project,
        worklistTurnBudget(options["max-turns"]),
      );
      if (assistRequested) {
        if (profile.native === true)
          throw new Error("Assisted run requires an explicitly text-compatible profile.");
        validateAssistedConfig(config);
        if (executionBackendFor(project, options).settings !== null)
          throw new Error(
            "Assisted run currently requires ordinary host execution of trusted configured checks.",
          );
      }
      if (guidedRequested) {
        if (profile.native === true)
          throw new Error("Guided edit requires an explicitly text-compatible profile.");
        guidedEditing = new GuidedEditing(checkedWorklist, rest.join(" ").trim(), config);
      }
    } catch (error) {
      io.err(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (command === "init") {
    try {
      for (const option of ["url", "model", "api-key-env"]) {
        if (options[option] === true) throw new Error(`--${option} needs a value`);
      }
      const initialized = initializeProject(root, {
        ...(typeof options["url"] === "string" ? { url: options["url"] } : {}),
        ...(typeof options["model"] === "string" ? { model: options["model"] } : {}),
        ...(typeof options["api-key-env"] === "string"
          ? { apiKeyEnv: options["api-key-env"] }
          : {}),
      });
      const result = {
        created: initialized.created,
        file: path.relative(root, initialized.file) || "forge.json",
        config: initialized.config,
      };
      if (options["json"] === true) io.out(JSON.stringify(result, null, 2));
      else {
        io.out(
          initialized.created
            ? `Created ${result.file}. Review and commit it with your project.`
            : `${result.file} already exists and was left unchanged.`,
        );
        if (initialized.config.url !== undefined) io.out(`provider: ${initialized.config.url}`);
        if (initialized.config.model !== undefined) io.out(`model: ${initialized.config.model}`);
        const commands = initialized.config.verify ?? [];
        if (commands.length > 0)
          io.out(`verify: ${commands.map((item) => item.join(" ")).join(", ")}`);
      }
      return 0;
    } catch (error) {
      io.err(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (command === "profiles") {
    const profiles = Object.entries(project.profiles ?? {})
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, value]) => ({ name, selected: name === selectedProfile.name, ...value }));
    const result = { selected: selectedProfile.name, profiles };
    if (options["json"] === true) io.out(JSON.stringify(result, null, 2));
    else if (profiles.length === 0) io.out("No model profiles defined in forge.json.");
    else {
      for (const item of profiles) {
        io.out(
          `${item.selected ? "*" : " "} ${item.name} · ${item.model ?? "auto-model"} · ${item.url ?? "default endpoint"}${item.contextWindow === undefined ? "" : ` · ${item.contextWindow} ctx`}`,
        );
      }
    }
    return 0;
  }

  if (command === "config") {
    const result = {
      version: FORGE_VERSION,
      repository: root,
      source: projectResult.source,
      mode,
      profile: selectedProfile.name,
      provider: {
        url: config.baseUrl,
        model: config.model || null,
        apiKeyEnv: config.apiKeyEnv,
        tokensPerMinute: config.tokensPerMinute ?? 0,
        contextWindow: config.contextWindow,
        maxTokens: config.maxTokens,
        temperature: config.temperature,
        native:
          options["native"] === true ||
          (options["native"] === undefined && profile.native === true),
        maxTurns: positiveIntegerOption(options["max-turns"], 12),
      },
      verify: project.verify ?? detectCommands(root),
      hooks: project.hooks ?? {},
      hooksEnabled,
    };
    if (options["json"] === true) io.out(JSON.stringify(result, null, 2));
    else {
      io.out(`Forge ${result.version}`);
      io.out(`repository: ${result.repository}`);
      io.out(`config: ${result.source ?? "detected defaults"}`);
      io.out(`mode: ${result.mode}`);
      io.out(`profile: ${result.profile ?? "none"}`);
      io.out(`provider: ${result.provider.url}`);
      io.out(`model: ${result.provider.model ?? "auto-discover"}`);
      io.out(
        result.verify.length === 0
          ? "verify: none detected"
          : `verify: ${result.verify.map((item) => item.join(" ")).join(", ")}`,
      );
    }
    return 0;
  }

  if (command === "doctor") {
    const verification = project.verify ?? detectCommands(root);
    if (typeof options["catalog-only"] === "string") {
      io.err("--catalog-only takes no value");
      return 2;
    }
    const provider = await probeProvider(config, { completion: options["catalog-only"] !== true });
    // Advisory cross-check of profiles against what the probe advertised.
    // Never applied automatically, never written to disk, and never placed in
    // model context; computed only when the endpoint named any models at all.
    const recommendation: ProfileRecommendation =
      provider.models.length > 0 && provider.selectedModel !== null
        ? recommendProfile(
            {
              url: config.baseUrl,
              models: provider.models,
              contextWindow: provider.contextWindow,
              // The probe's window was read from the selected model's entry.
              contextWindowModel: provider.selectedModel,
            },
            project.profiles,
            selectedProfile.name,
          )
        : { recommended: null, reason: null, selectedFits: true, mismatches: [] };
    const nextSteps: string[] = [];
    if (projectResult.source === null) {
      nextSteps.push(
        "Run `forge init` to create forge.json; use --url and optionally --model to save your chosen endpoint explicitly.",
      );
    }
    if (verification.length === 0) {
      nextSteps.push(
        "Add a verification command to forge.json so Forge can prove completed changes.",
      );
    }
    if (!provider.ok) {
      if (provider.models.length > 1 && provider.selectedModel === null) {
        nextSteps.push(
          "Select one advertised model with --model <id>, or save an exact model in forge.json; no generation was attempted.",
        );
      } else if (recommendation.recommended !== null) {
        nextSteps.push(
          `Retry with --profile ${recommendation.recommended}, or set "profile" in forge.json.`,
        );
      } else if (
        provider.models.length > 0 &&
        config.model &&
        !provider.models.includes(config.model)
      ) {
        nextSteps.push(
          "Choose an advertised model with --model <id>, or adjust your configured model/profile; no model was silently selected.",
        );
      } else {
        nextSteps.push(
          `Start or fix the OpenAI-compatible model server at ${config.baseUrl}, or rerun with --url <base-url>.`,
        );
      }
    }
    if (provider.ok && options["catalog-only"] === true)
      nextSteps.push(
        "Catalog reachable; run forge doctor without --catalog-only before coding to check generation.",
      );
    const result = {
      ok: provider.ok,
      version: FORGE_VERSION,
      node: process.version,
      repository: root,
      config: projectResult.source,
      mode,
      profile: selectedProfile.name,
      verify: verification,
      provider,
      recommendation,
      nextSteps,
    };
    if (options["json"] === true) io.out(JSON.stringify(result, null, 2));
    else {
      io.out(`✓ Forge ${FORGE_VERSION} on ${process.version}`);
      io.out(`✓ repository ${root}`);
      io.out(
        projectResult.source === null
          ? "! config detected defaults; forge.json has not been created"
          : `✓ config ${path.relative(root, projectResult.source) || "forge.json"}`,
      );
      io.out(
        verification.length === 0
          ? "! no verification command detected"
          : `✓ verifier ${verification.map((item) => item.join(" ")).join(", ")}`,
      );
      if (provider.ok) {
        io.out(
          `✓ provider ${config.baseUrl} · ${provider.selectedModel} · ${provider.completionChecked ? "completion checked" : "catalog only (generation not checked)"}`,
        );
      } else {
        io.err(`✗ provider ${config.baseUrl}: ${provider.error ?? "unhealthy"}`);
      }
      if (provider.models.length > 0) {
        io.out(
          `  models: ${provider.models.slice(0, 10).join(", ")}${provider.models.length > 10 ? ` (+${provider.models.length - 10} more; --json lists all)` : ""}`,
        );
      }
      if (provider.selectedModel !== null && provider.models.includes(provider.selectedModel)) {
        io.out(`  advertised context: ${provider.contextWindow ?? "unknown"}`);
      }
      if (selectedProfile.name !== null && !recommendation.selectedFits) {
        const mismatch = recommendation.mismatches.find(
          (item) => item.name === selectedProfile.name,
        );
        io.out(
          `! profile ${selectedProfile.name} does not fit this endpoint${mismatch === undefined ? "" : `: ${mismatch.reason}`}`,
        );
      }
      if (recommendation.recommended !== null && recommendation.reason !== null) {
        io.out(`! ${recommendation.reason}`);
      }
      for (const step of nextSteps) io.out(`→ next: ${step}`);
    }
    return result.ok ? 0 : 2;
  }

  const codingCommand =
    command === null ||
    command === "run" ||
    command === "plan" ||
    command === "serve" ||
    command === "continue" ||
    command === "resume";
  // Bench and other model-backed non-coding commands still need a concrete
  // model identity. Coding commands resolve it inside their existing preflight
  // instead of doing a second catalog GET before emitting the stream contract.
  if (!config.model && !offline && !codingCommand) {
    const catalog = await probeProvider(config, { completion: false });
    if (!catalog.ok || catalog.selectedModel === null) {
      io.err(
        `Model discovery failed at ${config.baseUrl}: ${catalog.error ?? "no model selected"}`,
      );
      return 2;
    }
    config = { ...config, model: catalog.selectedModel };
  }
  // `auto` means text, and says why: the text surface is what removes the JSON
  // escaping that dominates a small model's truncation failures, and this
  // package's measured evidence is all on that path. `--native` opts into the
  // provider's own tool-calling for endpoints that constrain generation to the
  // schema. Neither is claimed to be better in general.
  const native =
    options["native"] === true || (options["native"] === undefined && profile.native === true);
  const controller = new AbortController();
  process.once("SIGINT", () => controller.abort());
  // Non-null only for `forge run --mcp`; every path out of the run shuts it
  // down so no server process group outlives the run that started it.
  let mcp: McpManager | null = null;

  if (codingCommand) {
    // First line, before anything that can fail. A client that reads a preflight
    // error as its first record still learns which contract that error is in.
    // serve owns its own first line, so printing here would double the header;
    // its preflight-failure path repeats the rule below.
    if (options["stream-json"] === true && command !== "serve") {
      io.out(JSON.stringify(contractHeader()));
    }
    // Checked before the provider is contacted: a sandbox misconfiguration is
    // local, certain, and cheap to report, and there is no reason to spend a
    // network round trip discovering it.
    try {
      executionBackendFor(project, options);
    } catch (error) {
      io.err(error instanceof Error ? error.message : String(error));
      return 2;
    }
    // Refused before the provider is contacted: an extension api this Forge
    // does not implement is a hard configuration error, never a silent skip.
    if (extensionsEnabled) {
      const apiError = checkExtensionsApi(project.extensions);
      if (apiError !== null) {
        io.err(apiError);
        return 2;
      }
    }
    // Started and handshaken before the provider is contacted: a declared
    // server that cannot start or initialize is a hard error, never a silent
    // capability drop discovered mid-run.
    if (mcpEnabled) {
      mcp = new McpManager(project.mcp?.servers ?? {}, { cwd: root });
      try {
        await mcp.start();
      } catch (error) {
        mcp.shutdown();
        io.err(error instanceof Error ? error.message : String(error));
        return 2;
      }
      controller.signal.addEventListener("abort", () => mcp?.shutdown(), { once: true });
    }
    const provider = await probeProvider(config, {
      completion: true,
      ...(assistRequested ? { noRetry: true, signal: controller.signal } : {}),
    });
    if (!provider.ok || provider.selectedModel === null) {
      const message = `Provider preflight failed at ${config.baseUrl}: ${provider.error ?? "unhealthy endpoint"}`;
      if (options["json"] === true) {
        io.out(
          JSON.stringify({ ok: false, error: "provider_preflight", message, provider }, null, 2),
        );
      } else if (options["stream-json"] === true) {
        // serve never starts, so its header-first promise is honored here.
        if (command === "serve") io.out(JSON.stringify(contractHeader()));
        io.out(JSON.stringify({ type: "error", error: "provider_preflight", message, provider }));
      } else io.err(message);
      mcp?.shutdown();
      return 2;
    }
    if (!config.model) {
      config = { ...config, model: provider.selectedModel };
    }
    // An explicit --context or a profile always wins; this only fills the gap
    // where Forge would otherwise fall back to a 3000-token reply budget and
    // truncate every large edit. Observed against a 256k endpoint, where that
    // fallback ended the run and read as a model failure.
    if (config.contextWindow <= 0 && provider.contextWindow !== null) {
      config = { ...config, contextWindow: provider.contextWindow };
      if (options["json"] !== true && options["stream-json"] !== true) {
        io.out(`  ⋮ context window ${provider.contextWindow} discovered from the endpoint`);
      }
    }
  }

  if (command === "compare") {
    const [baselineFile, candidateFile] = rest;
    if (baselineFile === undefined || candidateFile === undefined) {
      io.err("forge compare needs baseline and candidate report.json paths.");
      return 2;
    }
    try {
      const comparison = comparePolyglotReports(
        loadPolyglotReport(path.resolve(baselineFile)),
        loadPolyglotReport(path.resolve(candidateFile)),
      );
      io.out(
        options["json"] === true
          ? JSON.stringify(comparison, null, 2)
          : formatPolyglotComparison(comparison),
      );
      return 0;
    } catch (error) {
      io.err(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (command === "compare-little-coder") {
    const [forgeFile, littleCoderFile, manifestFile] = rest;
    if (forgeFile === undefined || littleCoderFile === undefined || manifestFile === undefined) {
      io.err(
        "forge compare-little-coder needs Forge report, Little Coder report, and case manifest paths.",
      );
      return 2;
    }
    try {
      const comparison = comparePolyglotWithLittleCoder(
        loadPolyglotReport(path.resolve(forgeFile)),
        path.resolve(littleCoderFile),
        path.resolve(manifestFile),
      );
      io.out(
        options["json"] === true
          ? JSON.stringify(comparison, null, 2)
          : formatCrossAgentComparison(comparison),
      );
      return 0;
    } catch (error) {
      io.err(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }

  if (command === "sessions") {
    const store = new SessionStore(root);
    const found = store.list();
    if (found.length === 0) {
      io.out("No sessions recorded here.");
      return 0;
    }
    for (const entry of found.slice(0, 20)) {
      const state = !entry.validHistory
        ? "mixed history"
        : entry.verification === "pending"
          ? "verification interrupted"
          : entry.finished
            ? entry.ok
              ? entry.verification === "passed"
                ? "verified"
                : "reported complete"
              : "failed"
            : "unfinished";
      io.out(
        `${entry.id}  ${String(entry.committed).padStart(2)} committed  ${state.padEnd(10)} ${entry.task.slice(0, 60)}`,
      );
    }
    return 0;
  }
  if (command === "show") {
    const id = rest[0];
    if (id === undefined) {
      io.err("forge show needs a session id. `forge sessions` lists them.");
      return 2;
    }
    const journal = new SessionStore(root).load(id);
    if (journal === null) {
      io.err(`No such session: ${id}`);
      return 2;
    }
    // Replayed through the same renderer the live run used, so what you read
    // afterwards is what you would have read at the time. A separate "history
    // formatter" would be a second thing to keep in step, and the one that
    // drifts is always the one nobody watches.
    const assistedHistory = assistedCompletion(journal);
    for (const event of journal.all()) {
      const line =
        assistedHistory !== "ordinary" && event.type === "run.finished"
          ? "Historical model completion claim (not configured verification)."
          : renderHeadless(event);
      if (line !== null) io.out(line);
    }
    const state = replay(journal);
    io.out("");
    const recovery = sessionRecovery(journal);
    const worklistStart = journal
      .all()
      .find((event) => event.type === "run.started" && event.worklist !== undefined);
    if (worklistStart?.type === "run.started")
      io.out(
        `Historical worklist receipt (not current verification; execution cannot resume): ${JSON.stringify(worklistStart.worklist)}`,
      );
    const verification = recordedVerification(journal);
    io.out(
      `${state.committed.length} path(s) changed · ${state.turn} turns · ${recovery?.notice ?? "mixed or invalid request history"}`,
    );
    return recovery !== null &&
      (assistedHistory === "ordinary" || assistedHistory === "verified") &&
      state.ok &&
      state.pendingApproval === null &&
      verification !== "pending" &&
      verification !== "failed"
      ? 0
      : 1;
  }
  if (command === "bench") {
    const suite = path.resolve(rest[0] ?? path.join(root, "bench"));
    let tasks: ReturnType<typeof loadSuite>;
    try {
      tasks = loadSuite(suite);
    } catch (error) {
      io.err(
        `Cannot load benchmark suite: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 2;
    }
    if (tasks.length === 0) {
      io.err(`No tasks in ${suite}. A task is a directory with task.json and repo/.`);
      return 2;
    }
    // With --json, stdout must be exactly one parseable document. Progress is
    // still worth seeing during a run that takes minutes, so it goes to stderr
    // rather than being suppressed: `forge bench --json > out.json` then shows
    // live progress on the terminal AND leaves a file a script can read.
    const asJson = options["json"] === true;
    const progress = asJson ? io.err : io.out;
    progress(`${tasks.length} tasks · ${suite}`);
    const trials = Number.parseInt(
      typeof options["trials"] === "string" ? options["trials"] : "1",
      10,
    );
    const binary = process.argv[1] ?? "forge";
    const agentCommand =
      typeof options["agent"] === "string"
        ? options["agent"].split(" ").filter(Boolean)
        : undefined;
    const flags = [
      ...(options["no-verify"] === true ? ["--no-verify"] : []),
      ...(native ? ["--native"] : []),
      ...(options["batch-actions"] === true ? ["--batch-actions"] : []),
      ...(config.contextWindow > 0 ? ["--context", String(config.contextWindow)] : []),
      ...(config.maxTokens > 0 ? ["--max-tokens", String(config.maxTokens)] : []),
      ...((config.tokensPerMinute ?? 0) > 0 ? ["--tpm", String(config.tokensPerMinute)] : []),
      ...["--temperature", String(config.temperature)],
      ...(typeof options["max-turns"] === "string"
        ? ["--max-turns", String(positiveIntegerOption(options["max-turns"], 12))]
        : []),
    ];
    const commandTemplate = agentCommand ?? [
      "node",
      binary,
      "run",
      "{task}",
      "--yes",
      "--json",
      ...flags,
    ];
    const identity = {
      subject:
        typeof options["name"] === "string"
          ? options["name"]
          : agentCommand === undefined
            ? "forge"
            : "external-agent",
      suiteFingerprint: fingerprintSuite(tasks),
      executableFingerprint:
        agentCommand === undefined
          ? fingerprintExecutable(binary)
          : fingerprintExecutable(agentCommand[0] ?? ""),
      command: commandTemplate,
      model: config.model || null,
      modelDigest: typeof options["model-digest"] === "string" ? options["model-digest"] : null,
      endpoint: config.baseUrl,
      nativeProtocol: native,
      batchActions: options["batch-actions"] === true,
    };
    const runOptions = {
      binary,
      url: config.baseUrl,
      model: config.model,
      // Passed straight through, so `--no-verify` measures what the gate
      // contributes by comparing two runs of the same suite.
      flags,
      // `--agent "cmd arg {task} arg"` benches something other than forge on
      // exactly these tasks, judged by exactly these checks.
      ...(agentCommand === undefined ? {} : { agentCommand }),
      identity,
      onProgress: (line: string) => progress(line),
      // Failures keep their whole working copy — traces, session journal and
      // the files as the agent left them. `FAIL` on its own is not a lead.
      keepFailures: path.join(root, ".forge", "bench-failures"),
    };
    if (trials > 1) {
      const summary = await runTrials(tasks, runOptions, trials);
      io.out(asJson ? JSON.stringify(summary, null, 2) : formatTrials(summary));
      // Any task that ever failed is a failure. A suite that passes on average
      // is not a suite that passes.
      return summary.minPassed === summary.total ? 0 : 1;
    }
    const report = await runSuite(tasks, runOptions);
    io.out(asJson ? JSON.stringify(report, null, 2) : formatBench(report));
    // Exit 1 on any failure, so a bench is usable as a gate and not only as a
    // report. The false-success count does not change the exit code: it is
    // already a failure by the only verdict that counts.
    return report.passed === report.total ? 0 : 1;
  }
  if (command === "polyglot") {
    const dataset = rest[0];
    const name = typeof options["name"] === "string" ? options["name"] : "";
    if (dataset === undefined || !name) {
      io.err("forge polyglot needs a dataset path and --name <stable-run-name>.");
      return 2;
    }
    const commaList = (key: string): string[] =>
      typeof options[key] === "string"
        ? options[key]
            .split(",")
            .map((item) => item.trim())
            .filter(Boolean)
        : [];
    try {
      const output = path.join(root, ".forge", "benchmarks", "polyglot", name);
      const discovery = options["discover"] === true;
      const report = await runPolyglot({
        dataset: path.resolve(dataset),
        output,
        binary: process.argv[1] ?? "forge",
        model: config.model,
        ...(typeof options["model-digest"] === "string"
          ? { modelDigest: options["model-digest"] }
          : {}),
        endpoint: config.baseUrl,
        temperature: config.temperature,
        contextWindow: config.contextWindow,
        maxTokens: config.maxTokens,
        nativeProtocol: native,
        taskPacket: options["task-packet"] === true,
        batchActions: options["batch-actions"] === true,
        discovery,
        languages: commaList("language"),
        cases: commaList("case"),
        smoke: options["smoke"] === true,
        limit: positiveIntegerOption(options["limit"], 0),
        ...(typeof options["per-language"] === "string"
          ? { perLanguage: positiveIntegerOption(options["per-language"], discovery ? 2 : 0) }
          : {}),
        batchSize: positiveIntegerOption(options["batch-size"], 0),
        jobs: positiveIntegerOption(options["jobs"], 1),
        tries: positiveIntegerOption(options["tries"], discovery ? 1 : 2),
        firstTurns: positiveIntegerOption(options["first-turns"], discovery ? 8 : 12),
        retryTurns: positiveIntegerOption(options["retry-turns"], 8),
        ...(typeof options["timeout"] === "string"
          ? { timeoutSeconds: positiveIntegerOption(options["timeout"], 900) }
          : {}),
        onProgress: io.err,
      });
      if (options["json"] === true) io.out(JSON.stringify(report, null, 2));
      else {
        io.out(
          `${report.passedCaseCount}/${report.completedCaseCount} passed · first attempt ${report.firstAttemptPassCount} · ${report.incomplete ? "incomplete" : "complete"}`,
        );
        io.out(`report: ${path.join(output, "report.json")}`);
      }
      return report.infrastructureErrorCount > 0 ? 2 : 0;
    } catch (error) {
      io.err(error instanceof Error ? error.message : String(error));
      return 2;
    }
  }
  if (command === "undo") {
    const store = new SessionStore(root);
    const id = rest[0] ?? store.list()[0]?.id;
    if (id === undefined) {
      io.err("Nothing to undo — no sessions recorded here.");
      return 2;
    }
    const journal = store.load(id);
    if (journal === null) {
      io.err(`No such session: ${id}`);
      return 2;
    }
    const mutations = journal.all().filter((event) => event.type === "mutation.committed");
    if (mutations.length === 0) {
      io.out(`Session ${id} changed nothing.`);
      return 0;
    }
    const workspace = new Workspace(root);
    let restored = 0;
    let skipped = 0;
    // Reverse order. Rich filesystem events are deliberately journalled in an
    // order whose reverse removes created leaves before directories, then
    // recreates deleted directories before their leaves.
    for (const event of [...mutations].reverse()) {
      if (event.type !== "mutation.committed") continue;
      const target = resolveInside(workspace.root, event.path);
      if (target === null) {
        io.err(`  ✗ ${event.path} is outside the workspace`);
        skipped += 1;
        continue;
      }
      if (event.afterRevision === undefined) {
        io.err(`  ✗ ${event.path} — session predates safe undo metadata`);
        skipped += 1;
        continue;
      }

      // Journals written before first-class filesystem operations had no entry
      // type or operation. Preserve their exact revision-guarded semantics.
      if (event.operation === undefined) {
        if (
          event.afterRevision === null
            ? entryExists(target)
            : revisionOf(target) !== event.afterRevision
        ) {
          io.err(`  ✗ ${event.path} changed since this session; left untouched`);
          skipped += 1;
          continue;
        }
        if (event.beforeRevision === null) {
          try {
            rmSync(target);
            io.out(`  ✓ removed ${event.path}`);
            restored += 1;
          } catch {
            io.err(`  ✗ ${event.path} could not be removed`);
            skipped += 1;
          }
          continue;
        }
        const content = loadObject(workspace.root, event.beforeRevision);
        if (content === null) {
          io.err(`  ✗ ${event.path} — the replaced content was not recorded`);
          skipped += 1;
          continue;
        }
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, content, "utf8");
        io.out(`  ✓ restored ${event.path}`);
        restored += 1;
        continue;
      }

      if (event.entryType === undefined) {
        io.err(`  ✗ ${event.path} — session has incomplete filesystem undo metadata`);
        skipped += 1;
        continue;
      }

      if (event.operation === "create") {
        const unchanged =
          entryExists(target) &&
          currentEntryMatches(target, event.entryType, event.afterRevision, event.afterMode);
        if (!unchanged) {
          io.err(`  ✗ ${event.path} changed since this session; left untouched`);
          skipped += 1;
          continue;
        }
        try {
          // Non-recursive by design. A directory that gained user files after
          // the session is not empty, so this fails rather than deleting them.
          if (event.entryType === "directory") rmdirSync(target);
          else rmSync(target);
          io.out(`  ✓ removed ${event.path}`);
          restored += 1;
        } catch {
          io.err(`  ✗ ${event.path} is no longer empty or could not be removed`);
          skipped += 1;
        }
        continue;
      }

      if (event.operation === "delete") {
        if (entryExists(target)) {
          io.err(`  ✗ ${event.path} changed since this session; left untouched`);
          skipped += 1;
          continue;
        }
        try {
          if (event.entryType === "directory") {
            mkdirSync(target, { mode: event.beforeMode ?? 0o755 });
            if (
              process.platform !== "win32" &&
              event.beforeMode !== null &&
              event.beforeMode !== undefined
            ) {
              chmodSync(target, event.beforeMode);
            }
          } else {
            const content =
              event.beforeRevision === null
                ? null
                : loadObjectBytes(workspace.root, event.beforeRevision);
            if (content === null) {
              io.err(`  ✗ ${event.path} — the deleted content was not recorded`);
              skipped += 1;
              continue;
            }
            mkdirSync(path.dirname(target), { recursive: true });
            if (event.entryType === "symlink") {
              symlinkSync(content.toString("utf8"), target);
            } else {
              writeFileSync(target, content);
              if (
                process.platform !== "win32" &&
                event.beforeMode !== null &&
                event.beforeMode !== undefined
              ) {
                chmodSync(target, event.beforeMode);
              }
            }
          }
          io.out(`  ✓ restored ${event.path}`);
          restored += 1;
        } catch {
          io.err(`  ✗ ${event.path} could not be restored`);
          skipped += 1;
        }
        continue;
      }

      // A write restores the exact prior file bytes only if the current entry
      // still matches what the session committed.
      const unchanged =
        entryExists(target) &&
        currentEntryMatches(target, event.entryType, event.afterRevision, event.afterMode);
      if (!unchanged || event.beforeRevision === null) {
        io.err(`  ✗ ${event.path} changed since this session; left untouched`);
        skipped += 1;
        continue;
      }
      const content = loadObjectBytes(workspace.root, event.beforeRevision);
      if (content === null) {
        io.err(`  ✗ ${event.path} — the replaced content was not recorded`);
        skipped += 1;
        continue;
      }
      try {
        mkdirSync(path.dirname(target), { recursive: true });
        writeFileSync(target, content);
        if (
          process.platform !== "win32" &&
          event.beforeMode !== null &&
          event.beforeMode !== undefined
        ) {
          chmodSync(target, event.beforeMode);
        }
        io.out(`  ✓ restored ${event.path}`);
        restored += 1;
      } catch {
        io.err(`  ✗ ${event.path} could not be restored`);
        skipped += 1;
      }
    }
    io.out(`${restored} restored, ${skipped} skipped — session ${id}`);
    return skipped === 0 ? 0 : 1;
  }
  if (command === "replay") {
    const source = rest[0] ?? path.join(root, TRACES_SUBDIRECTORY);
    const records = [];
    for await (const record of loadTraces(source)) records.push(record);
    const report = score(records);
    io.out(options["json"] === true ? JSON.stringify(report, null, 2) : formatReport(report));
    // An empty corpus is not a pass. Exit 2 so a pre-commit hook running this
    // cannot silently succeed on a directory with nothing in it.
    return records.length === 0 ? 2 : 0;
  }
  if (command === "serve") {
    // One assembled process serves many runs: the workspace, config, project,
    // mode and preflight above are paid once, and each run.start goes through
    // the same headless orchestration `forge run` uses -- with the channel
    // standing where the TTY user would for approvals.
    return await serve(input, io, {
      startRun: (task, channel) =>
        headless(
          task,
          workspace,
          config,
          controller,
          options,
          io,
          native,
          project,
          mode,
          undefined,
          channel,
        ),
      interrupt: () => controller.abort(),
    });
  }
  if (command === "run" || command === "plan") {
    try {
      let task = rest.join(" ").trim();
      let issueUrl: string | null = null;
      if (issueReference !== null) {
        // The issue body is untrusted task text: bounded, composed
        // deterministically, and never a command. Positional text rides along
        // as extra guidance.
        const fetched = await fetchIssueTask(issueReference, root, task);
        if (!fetched.ok) {
          io.err(fetched.error);
          return 2;
        }
        task = fetched.task;
        issueUrl = fetched.url;
      }
      if (!isolate) {
        return await headless(
          task,
          workspace,
          config,
          controller,
          options,
          io,
          native,
          project,
          mode,
          undefined,
          undefined,
          mcp,
          checkedWorklist,
          guidedEditing,
        );
      }
      let isolated: IsolatedWorktree;
      try {
        isolated = await createIsolatedWorktree(root, newSessionId());
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (options["json"] === true) {
          io.out(JSON.stringify({ ok: false, error: "isolation_setup", message }, null, 2));
        } else if (options["stream-json"] === true) {
          io.out(JSON.stringify({ type: "error", error: "isolation_setup", message }));
        } else io.err(`Isolation setup failed: ${message}`);
        return 2;
      }
      try {
        return await headless(
          task,
          new Workspace(isolated.root),
          config,
          controller,
          options,
          io,
          native,
          project,
          mode,
          isolatedFinalizer(isolated, promote, allowRisk, options, io, {
            requested: pr,
            task,
            issueUrl,
          }),
          undefined,
          mcp,
        );
      } catch (error) {
        try {
          await removeIsolatedWorktree(isolated);
        } catch {
          // The original exception is the causal failure. The worktree remains
          // discoverable through Git if cleanup also failed.
        }
        throw error;
      }
    } finally {
      mcp?.shutdown();
    }
  }
  if (command === "continue" || command === "resume") {
    return await interactive(
      workspace,
      config,
      controller,
      io,
      native,
      project,
      options["task-packet"] === true,
      options["batch-actions"] === true,
      mode,
      rest[0] === undefined ? {} : { id: rest[0] },
      options,
    );
  }
  if (command !== null) {
    io.err(`Unknown command: ${command}`);
    io.err(USAGE);
    return 2;
  }
  return await interactive(
    workspace,
    config,
    controller,
    io,
    native,
    project,
    options["task-packet"] === true,
    options["batch-actions"] === true,
    mode,
    null,
    options,
  );
}

/**
 * The verification gate.
 *
 * Runs the project's own checks when the model says it is done, and treats the
 * result as authoritative over the model's claim. A model that has just failed
 * to make a change will still report success -- that is not a hypothetical, it
 * is the single most dangerous behaviour this package has observed -- so the
 * only trustworthy completion is one something else agreed with.
 *
 * Returns a null objection when the run may finish, or the text to feed back
 * when it may not. An unconfigured project cannot be gated, and says so rather
 * than printing "verified" for the absence of evidence.
 *
 * The report travels with the objection so the caller can budget its retries
 * against what actually failed. It is null when no verification ran -- a hook
 * refusal or the read-back substitute -- and those paths stay unbudgeted.
 */
/**
 * The objection to a completion that changed nothing.
 *
 * Verification cannot produce this one. A suite that was green before the run
 * is still green after a run that did nothing, so `passed: true` says only that
 * the repository is not broken -- never that the task was done. Observed live:
 * a model failed every edit it attempted, wrote "I am unable to proceed" as its
 * final message, and the run exited 0 because `npm test` passed.
 */
const NOTHING_CHANGED =
  "You reported the task as complete, but this run has not committed a single change.\n" +
  "Verification only proves the existing suite still passes; it is not evidence that the work happened.\n" +
  "Either make the change now, or state plainly that you cannot and why.";

interface GateOutcome {
  readonly objection: string | null;
  readonly report: VerificationReport | null;
}

async function gate(
  run: Run,
  workspace: Workspace,
  config: ProviderConfig,
  task: string,
  commands: string[][],
  signal: AbortSignal,
  io: IO,
  quiet: boolean,
  native: boolean,
  hookReports: HookReport[] = [],
  hooksEnabled = false,
  project: ProjectConfig = {},
  sessionId = "",
  backend: ExecutionBackend = hostExecutionBackend,
): Promise<GateOutcome> {
  if (hooksEnabled) {
    const before = await runProjectHooks(project.hooks, {
      repository: workspace.root,
      sessionId,
      event: "beforeVerify",
      signal,
    });
    hookReports.push(before);
    if (!before.ok) return { objection: formatHookFailure(before), report: null };
  }
  if (commands.length === 0) {
    // No test command exists, so there is nothing to outrank the claim with --
    // and a claim is not evidence. Benched against a task whose project had no
    // `scripts.test`, forge accepted "done", printed "unchecked", and was
    // wrong; a competing agent on the same model and the same task got it
    // right. Trusting the model was the wrong default, and "I told you it was
    // unchecked" is not a defence when the exit code still said success.
    //
    // The substitute is weaker than tests and much better than nothing: read
    // back what was actually written and judge it against the original
    // request, with the file in front of you rather than from memory of having
    // written it.
    if (!quiet) io.out("  ⋮ no test command found — re-reading the changes instead");
    const objection = await reviewChanges(run, workspace, config, task, signal, native);
    if (hooksEnabled) {
      const after = await runProjectHooks(project.hooks, {
        repository: workspace.root,
        sessionId,
        event: "afterVerify",
        verified: objection === null,
        signal,
      });
      hookReports.push(after);
      if (!after.ok) return { objection: formatHookFailure(after), report: null };
    }
    return { objection, report: null };
  }
  // Checked before the suite runs. A green suite cannot notice a file that was
  // never written, and running it first would spend a full verification on a
  // completion that is already known to be incomplete.
  const missing = missingDeliverables(workspace.root, task);
  if (missing.length > 0) {
    return { objection: missingDeliverablesNotice(missing), report: null };
  }
  // Announced through the run's own event stream rather than printed here.
  // Printing directly raced the event subscriber and put this line above the
  // approval and commit it came after.
  run.verifying(commands.map((command) => command.join(" ")));
  // Confirm a pass before believing it. A suite that shares state between
  // parallel tests can pass by winning a race, and this gate also guards
  // candidate promotion -- so an unconfirmed pass can launder a bad change
  // into an accepted one. Only the success path repeats, so the cost is one
  // extra suite run on the finish that was about to be accepted anyway.
  // Adapters ride along validated: readProjectConfig already refused any
  // pattern that does not compile and any adapter naming an unknown command.
  const report = await verify(
    { commands, confirmations: VERIFY_CONFIRMATIONS, adapters: project.verifyAdapters },
    { cwd: workspace.root, signal, backend },
  );
  run.verified(report.passed);
  if (hooksEnabled) {
    const after = await runProjectHooks(project.hooks, {
      repository: workspace.root,
      sessionId,
      event: "afterVerify",
      verified: report.passed,
      signal,
    });
    hookReports.push(after);
    // A hook refusal is not a verification failure, so it is not budgeted as
    // one -- and the report it would carry may be a passing one.
    if (!after.ok) return { objection: formatHookFailure(after), report: null };
  }
  return { objection: report.passed ? null : formatForModel(report), report };
}

interface HeadlessResultDocument {
  readonly ok: boolean;
  /** Event-contract version this document and its stream conform to. */
  readonly contract?: string;
  readonly session: string;
  readonly mode: PermissionMode;
  readonly usage: Readonly<Record<string, number>>;
  readonly state: ReturnType<Run["snapshot"]>;
  readonly [key: string]: unknown;
}

interface HeadlessFinalization {
  readonly code?: number | undefined;
  readonly metadata?: Readonly<Record<string, unknown>> | undefined;
}

type HeadlessFinalizer = (result: HeadlessResultDocument) => Promise<HeadlessFinalization>;

function isolatedFinalizer(
  worktree: IsolatedWorktree,
  promotionRequested: boolean,
  allowRisk: boolean,
  options: Readonly<Record<string, string | boolean>>,
  io: IO,
  publish: {
    readonly requested: boolean;
    readonly task: string;
    readonly issueUrl: string | null;
  },
): HeadlessFinalizer {
  return async (result) => {
    const errors: string[] = [];
    let patch: Awaited<ReturnType<typeof captureIsolatedPatch>> | null = null;
    let risks: PatchRisk[] = [];
    let promoted = false;
    let promotionBlocked: string | null = null;
    try {
      patch = await captureIsolatedPatch(worktree);
    } catch (error) {
      errors.push(
        `could not capture isolated patch: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (patch?.changed === true) {
      try {
        risks = scanPatchRisks(readCapturedPatch(patch));
      } catch (error) {
        errors.push(
          `could not scan isolated patch: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    const riskDecision = decidePromotionRisk(risks, allowRisk);
    try {
      transferIsolatedArtifacts(worktree, result.session);
    } catch (error) {
      errors.push(
        `could not transfer session evidence: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (promotionRequested && result.ok && patch?.changed === true) {
      if (!riskDecision.allowed) {
        promotionBlocked = riskDecision.reason;
      } else {
        try {
          await promoteIsolatedPatch(worktree, patch);
          promoted = true;
        } catch (error) {
          errors.push(
            `could not promote isolated patch: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
    // Publication answers to the same gate as promotion: a verified result, a
    // real change, and a risk decision that allows release. It must run while
    // the worktree still exists, so it sits before removal.
    let publication: PullRequestPublication | null = null;
    let publicationBlocked: string | null = null;
    if (publish.requested) {
      if (!result.ok) {
        publicationBlocked = "the run did not pass its gates; nothing was published";
      } else if (patch?.changed !== true) {
        publicationBlocked = "the isolated run changed nothing; nothing was published";
      } else if (!riskDecision.allowed) {
        publicationBlocked = riskDecision.reason;
      } else {
        publication = await publishPullRequest(worktree, {
          sessionId: result.session,
          title: pullRequestTitle(publish.task),
          body: composePullRequestBody(result.session, publish.issueUrl),
        });
      }
    }
    try {
      await removeIsolatedWorktree(worktree);
    } catch (error) {
      errors.push(
        `could not remove isolated worktree: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    const patchPath = patch === null ? null : path.relative(worktree.repository, patch.file);
    if (options["json"] !== true && options["stream-json"] !== true) {
      if (patch?.changed === true) {
        io.out(
          promoted
            ? `isolated patch promoted · ${patchPath}`
            : `isolated patch retained; original repository unchanged · ${patchPath}`,
        );
      } else if (patch !== null) {
        io.out("isolated run produced no repository changes");
      }
      for (const risk of risks) {
        io.err(`${risk.severity}: ${risk.file ?? "patch"} · ${risk.message}`);
      }
      if (promotionBlocked !== null) io.err(promotionBlocked);
      if (publication !== null) {
        if (publication.ok) {
          io.out(`draft pull request opened · ${publication.url ?? publication.branch}`);
        } else io.err(publication.error ?? "draft pull request publication failed");
      }
      if (publicationBlocked !== null) io.err(publicationBlocked);
      for (const error of errors) io.err(error);
    }
    return {
      ...(errors.length > 0 ||
      promotionBlocked !== null ||
      publicationBlocked !== null ||
      publication?.ok === false
        ? { code: 2 }
        : {}),
      metadata: {
        isolation: {
          id: worktree.id,
          baseCommit: worktree.baseCommit,
          patch: patchPath,
          changed: patch?.changed ?? null,
          bytes: patch?.bytes ?? null,
          promotionRequested,
          promoted,
          risks,
          riskOverride: riskDecision.overridden,
          promotionBlocked,
          errors,
        },
        ...(publish.requested
          ? {
              github: {
                requested: true,
                branch: publication?.branch ?? null,
                pushed: publication?.pushed ?? false,
                pullRequest: publication?.url ?? null,
                blocked: publicationBlocked,
                error: publication?.error ?? null,
                invocations: publication?.invocations ?? [],
              },
            }
          : {}),
      },
    };
  };
}

function visibleAssistedText(text: string): string {
  return [...text]
    .map((c) => {
      const n = c.charCodeAt(0);
      return (n < 32 && n !== 9 && n !== 10) ||
        (n >= 127 && n <= 159) ||
        (n >= 0x202a && n <= 0x202e) ||
        (n >= 0x2066 && n <= 0x2069)
        ? `\\u${n.toString(16).padStart(4, "0")}`
        : c;
    })
    .join("");
}

async function headless(
  task: string,
  workspace: Workspace,
  config: ProviderConfig,
  controller: AbortController,
  options: Record<string, string | boolean>,
  io: IO,
  native: boolean,
  project: ProjectConfig,
  mode: PermissionMode,
  finalize?: HeadlessFinalizer,
  channel?: RunChannel,
  mcp: McpManager | null = null,
  worklist?: CheckedWorklist,
  guided?: GuidedEditing,
): Promise<number> {
  if (!task) {
    io.err("forge run needs a task description.");
    return 2;
  }
  let backend: ExecutionBackend;
  try {
    backend = executionBackendFor(project, options);
  } catch (error) {
    io.err(error instanceof Error ? error.message : String(error));
    return 2;
  }
  const effects = makeRunEffects(workspace, controller.signal, mode, backend, mcp);
  const assisted =
    options["assist"] === true && worklist !== undefined
      ? new AssistedRun(
          worklist.receipt.maxTurns,
          Number(options["assist-seconds"] ?? 600) * 1000,
          controller,
          io.out,
        )
      : undefined;
  const run: Run = new Run(
    worklist === undefined
      ? effects
      : {
          ...effects,
          ...(assisted === undefined
            ? {}
            : {
                beforeCommit: () =>
                  assisted.active() && worklist.observe(run.journal.all()) && assisted.active()
                    ? null
                    : "Assisted mutation refused: cancelled, expired or stale reviewed state.",
              }),
          authorize: (proposal) => {
            if (assisted !== undefined && !assisted.active())
              return "Assisted run cancelled or expired.";
            if (guided !== undefined) {
              try {
                worklist.assertGuidedNoProjectGuidance();
              } catch {
                return "Guided project guidance appeared; stop and use ordinary reviewed worklist.";
              }
            }
            return worklist.authorize(proposal);
          },
        },
    options["yes"] === true,
  );
  channel?.attach(run);
  const cancelAssisted = () => run.send({ type: "cancel" });
  if (assisted !== undefined) {
    controller.signal.addEventListener("abort", cancelAssisted, { once: true });
    if (controller.signal.aborted) cancelAssisted();
  }
  const asJson = options["json"] === true;
  const streamJson = options["stream-json"] === true;
  if (backend.settings !== null && !asJson && !streamJson) {
    io.out(`  ⋮ commands run in ${describeBackend(backend)}`);
  }
  const sessions = new SessionStore(workspace.root);
  const sessionId = newSessionId();
  const tracePath = traceFileFor(workspace.root, sessionId);
  const hooksEnabled = options["hooks"] === true;
  const hookReports: HookReport[] = [];
  // The manifest was snapshotted when `project` was read at startup, so a
  // mid-run edit to forge.json -- a file the model can write -- cannot change
  // the active extension set.
  const extensionsEnabled = options["extensions"] === true;
  const extensionResolutions: ExtensionResolution[] = [];
  let extensionRejects = 0;
  const collected: RunEvent[] = [];
  const drained = (async () => {
    for await (const event of run.events()) {
      collected.push(event);
      // Appended as it happens, not only saved at the end. The end is exactly
      // what a crash, a kill or a pulled terminal never reaches, and a session
      // that only exists once the run succeeds is no use for diagnosing the
      // runs that did not. The final save repairs any torn tail.
      if (assisted === undefined) sessions.appendTo(sessionId, event);
      else if (!assisted.journalFailed) {
        try {
          sessions.appendTo(sessionId, event);
          assisted.persisted(event.seq);
        } catch {
          assisted.failJournal();
        }
      }
      if (streamJson) io.out(JSON.stringify({ type: "event", event }));
      else if (!asJson) {
        const line =
          assisted !== undefined && event.type === "run.finished"
            ? "Model reported completion; configured verification is not yet confirmed."
            : renderHeadless(event);
        if (line !== null) io.out(assisted === undefined ? line : visibleAssistedText(line));
      }
      // Without --yes there is nobody to ask, so an approval request is a
      // refusal rather than a hang -- unless a serve channel is attached, in
      // which case the wire client stands where the TTY user would and its
      // explicit decision resolves the approval instead.
      if (event.type === "approval.requested") {
        if (assisted !== undefined) {
          const preview = event.preview;
          let approved = false;
          try {
            if (
              preview !== null &&
              preview.kind === "edit" &&
              preview.hunks.length <= 200 &&
              Buffer.byteLength(JSON.stringify(preview.hunks)) <= 16_384 &&
              assisted.active() &&
              worklist?.observe(run.journal.all())
            ) {
              io.out(
                `Review complete proposed diff (literal JSON strings): ${visibleAssistedText(preview.path)}`,
              );
              io.out(
                `Revision ${preview.baseRevision} -> ${preview.afterRevision}; final LF ${preview.before.endsWith("\n")} -> ${preview.after.endsWith("\n")}`,
              );
              for (const hunk of preview.hunks)
                io.out(`${hunk.kind} ${visibleAssistedText(JSON.stringify(hunk.text))}`);
              const answer = await assisted.prompt("approval");
              approved =
                answer?.kind === "approve" &&
                assisted.active() &&
                worklist.observe(run.journal.all());
              if (answer?.kind === "approve" && !approved)
                assisted.stop("stale or cancelled approval");
            } else if (assisted.active())
              io.out("Assisted approval refused: stale or unreviewable preview.");
          } catch {
            assisted.stop("terminal approval failed");
          }
          if (approved) assisted.approvals += 1;
          else assisted.denials += 1;
          run.send({ type: "approve", id: event.id, decision: approved ? "once" : "deny" });
        } else if (channel !== undefined) channel.requested(event.id);
        else if (options["yes"] !== true) {
          run.send({ type: "approve", id: event.id, decision: "deny" });
        }
      } else if (event.type === "approval.resolved") {
        channel?.resolved(event.id);
      }
    }
  })();

  run.start(task, worklist?.receipt);
  if (assisted !== undefined) {
    io.out(
      "Assisted run: notes are recorded locally and sent to the selected model. Do not enter secrets. Startup health is outside the run deadline; verification uses the remaining deadline.",
    );
    run.recordAssisted(assisted.startAudit());
  }
  if (worklist !== undefined && !asJson && !streamJson)
    io.out(`  reviewed worklist: ${JSON.stringify(worklist.status())}`);
  const prompt = systemPrompt(
    native,
    options["batch-actions"] === true,
    mode,
    mcp === null ? null : mcp.tools(),
    worklist !== undefined,
  );
  let contextFailed = false;
  const context =
    guided !== undefined
      ? { text: "" }
      : await taskContext(
          workspace,
          task,
          assisted === undefined
            ? taskContextBudgetChars(
                config,
                prompt.length + task.length + (worklist?.notice().length ?? 0),
              )
            : Math.max(
                0,
                assistedBudget(config) -
                  prompt.length -
                  task.length -
                  (worklist?.notice().length ?? 0) -
                  256,
              ),
          options["task-packet"] === true,
        ).catch((error) => {
          if (assisted === undefined) throw error;
          contextFailed = true;
          assisted.stop("context preparation failed");
          return { text: "" };
        });
  const messages: Message[] = [
    { role: "system", content: prompt },
    { role: "user", content: `${context.text}\n\n${task}${worklist?.notice() ?? ""}` },
  ];
  let code = contextFailed ? 2 : 1;
  if (hooksEnabled) {
    const started = await runProjectHooks(project.hooks, {
      repository: workspace.root,
      sessionId,
      event: "sessionStart",
      signal: controller.signal,
    });
    hookReports.push(started);
    if (!started.ok) {
      run.fail(formatHookFailure(started));
      code = 2;
    }
  }
  const progress = new ProgressWatch();
  const anchorRecovery = new AnchorRecoveryWorklist();
  const retries = new RetryBudget();
  let unchangedCompletions = 0;
  const commands =
    worklist?.commands ??
    (options["no-verify"] === true ? [] : (project.verify ?? detectCommands(workspace.root)));
  const usages: TurnUsage[] = [];
  const maxTurns = worklist?.receipt.maxTurns ?? positiveIntegerOption(options["max-turns"], 12);
  const verificationCadence = new VerificationCadence();
  let gateAttempted = false;
  let exhaustionEligible = false;
  let cleanWorklistTurns = true;
  let terminalCheckSignal: AbortSignal | undefined;
  let terminalCheck:
    | {
        trigger: "turn-budget-exhausted";
        status: "passed" | "failed" | "incomplete" | "stale" | "cancelled";
        modelCompleted: false;
        confirmed: boolean;
      }
    | undefined;
  const focusedVerification: Array<{
    readonly plan: unknown;
    readonly report: VerificationReport;
  }> = [];
  try {
    for (let turn = 0; code !== 2 && turn < maxTurns; turn += 1) {
      if (worklist !== undefined && !worklist.observe(run.journal.all())) {
        run.fail("Worklist state is stale before the next turn; no new generation.");
        break;
      }
      if (assisted !== undefined) {
        if (!assisted.active() || run.snapshot().done || run.snapshot().pendingApproval !== null)
          break;
        if (turn > 0) {
          const answer = await assisted.prompt("steer");
          if (answer === null || !assisted.active()) break;
          if (!worklist?.observe(run.journal.all())) {
            assisted.stop("reviewed state changed while paused");
            break;
          }
          if (answer.kind === "note") {
            const seq = run.recordAssisted({
              kind: "note",
              afterTurn: run.snapshot().turn,
              source: "terminal-user",
              text: answer.text,
            });
            assisted.notes += 1;
            if (!(await assisted.waitPersisted(seq)) || !assisted.active()) break;
            assisted.currentNote = `Terminal user clarification (original task, owners, checks and approvals unchanged): ${answer.text}`;
            messages.push({ role: "user", content: assisted.currentNote });
          }
        }
        if (!assisted.active() || !worklist?.observe(run.journal.all())) {
          assisted.stop("reviewed state stale or cancelled before generation");
          break;
        }
      }
      const assistedEventStart = run.journal.all().length;
      const meter = new TurnMeter(() => Date.now());
      meter.start();
      const result = await oneTurn(
        run,
        config,
        messages,
        controller.signal,
        (delta) => meter.delta(delta),
        tracePath,
        native,
        options["batch-actions"] === true,
        guided,
        assisted,
        task,
        assisted === undefined ? undefined : () => worklist?.observe(run.journal.all()) === true,
        assisted === undefined
          ? undefined
          : (path, revision) => worklist?.matchesReviewedOwnerRevision(path, revision) === true,
      );
      usages.push(meter.finish());
      if (
        worklist !== undefined &&
        (result.guardNotice !== null || result.results.some((r) => !r.ok))
      )
        cleanWorklistTurns = false;
      // A served client cancelled: the turn that observed it has journalled
      // run.cancelled, and continuing would burn the remaining turns
      // rediscovering the flag one proposal at a time.
      if (run.snapshot().cancelled || (assisted !== undefined && !assisted.active())) break;
      if (worklist !== undefined && !worklist.observe(run.journal.all())) {
        run.fail(
          "Worklist source or protected revision changed outside its recorded scope; no verified progress.",
        );
        break;
      }
      // Nothing is happening. Continuing would only spend the remaining turns
      // rediscovering that; the reason is already in the results above.
      if (result.stalled) break;
      if (result.finished) {
        // Checked before the gate runs, not after: a suite that was green
        // before the run is still green after a run that did nothing, so
        // verification here would cost a full suite and settle nothing.
        if (mode === "workspace" && run.snapshot().committed.length === 0 && commands.length > 0) {
          if (unchangedCompletions === 0) {
            unchangedCompletions += 1;
            run.reopen("completion reported with nothing committed");
            messages.push({ role: "assistant", content: result.text });
            messages.push({ role: "user", content: NOTHING_CHANGED });
            guided?.note("Completion refused: no actual edit committed.");
            continue;
          }
          // Told once, and it repeated the claim. Spending the remaining turns
          // would only collect the same answer.
          run.fail("run finished with nothing committed; the reported completion is not evidence");
          break;
        }
        if (worklist !== undefined && !worklist.ready()) {
          if (!worklist.observe(run.journal.all())) {
            run.fail("Worklist state changed before verification; no checked progress.");
            break;
          }
          run.reopen("reviewed worklist has pending owner edits");
          guided?.note("Completion refused: reviewed owner edits remain.");
          messages.push({ role: "assistant", content: result.text });
          messages.push({
            role: "user",
            content: `Completion refused: the reviewed worklist is incomplete.${worklist.notice()}`,
          });
          continue;
        }
        if (assisted !== undefined && !assisted.active()) break;
        gateAttempted = true;
        const outcome: GateOutcome =
          mode === "workspace"
            ? await gate(
                run,
                workspace,
                config,
                task,
                commands,
                controller.signal,
                io,
                asJson || streamJson,
                native,
                hookReports,
                hooksEnabled,
                project,
                sessionId,
                backend,
              )
            : { objection: null, report: null };
        if (assisted !== undefined && !assisted.active()) break;
        if (worklist !== undefined && !worklist.observe(run.journal.all())) {
          run.fail("Worklist files changed during verification; no checked progress.");
          break;
        }
        if (outcome.objection === null) {
          if (
            worklist !== undefined &&
            !worklist.verifyReport(outcome.report, VERIFY_CONFIRMATIONS, controller.signal.aborted)
          ) {
            run.fail(
              "Worklist verification evidence is incomplete, stale, cancelled or does not match the configured command confirmations.",
            );
            break;
          }
          // The gate passed; subscribed extensions review the completion last.
          // They can tighten the outcome -- reopen it or fail it -- but an
          // accept is only the absence of an objection, never an approval.
          if (extensionsEnabled && mode === "workspace") {
            const snapshot = run.snapshot();
            const report = await invokeExtensions(
              project.extensions,
              {
                repository: workspace.root,
                sessionId,
                event: "beforeCompletion",
                summary: snapshot.summary,
                mutatedPaths: snapshot.committed.map((entry) => entry.path),
                verification:
                  outcome.report === null
                    ? null
                    : {
                        passed: outcome.report.passed,
                        commands: commands.map((entry) => entry.join(" ")),
                      },
                signal: controller.signal,
              },
              {
                invoked: (invocation) => run.extensionInvoked(invocation),
                resolved: (resolution) => {
                  extensionResolutions.push(resolution);
                  run.extensionResolved({
                    name: resolution.name,
                    event: resolution.event,
                    decision: resolution.decision,
                    reason: resolution.reason,
                  });
                },
              },
            );
            if (report.failed !== null) {
              // Fail closed: a protocol failure must never launder a
              // completion into an accepted one. `code` stays 1.
              run.fail(
                `extension ${report.failed.name} failed to resolve beforeCompletion: ${report.failed.reason}`,
              );
              break;
            }
            if (report.rejected !== null) {
              extensionRejects += 1;
              if (extensionRejects > EXTENSION_REJECT_LIMIT) {
                run.fail(
                  `extension ${report.rejected.name} rejected the completion and the ${EXTENSION_REJECT_LIMIT}-reject budget is spent: ${report.rejected.reason}`,
                );
                break;
              }
              run.reopen(
                `extension ${report.rejected.name} rejected the completion: ${report.rejected.reason}`,
              );
              messages.push({ role: "assistant", content: result.text });
              messages.push({
                role: "user",
                content: `Extension ${report.rejected.name} reviewed the completion and rejected it:\n${report.rejected.reason}\nAddress the objection, then report completion again.`,
              });
              continue;
            }
          }
          code = 0;
          break;
        }
        // Repairing the same failure forever costs the same turns as repairing
        // it once and spends them learning nothing. The budget ends the run on
        // its own terms instead; `code` stays 1, so a stopped run is a failed
        // one and never a laundered success.
        const decision = outcome.report === null ? null : retries.record(outcome.report);
        if (decision?.action === "stop") {
          run.fail(stopNotice(decision));
          break;
        }
        // The model said done and the project disagreed. Its claim is
        // withdrawn and the failure goes back as the next observation.
        run.reopen();
        guided?.note("Configured verification failed; inspect the reviewed owner code.");
        messages.push({ role: "assistant", content: result.text });
        messages.push({ role: "user", content: outcome.objection });
        continue;
      }
      progress.observe(result.results);
      verificationCadence.observe(result);
      let impactNotice = "";
      if (result.committedMutation && worklist === undefined) {
        const { planChangeImpact } = await import("./impact.js");
        const impact = planChangeImpact(
          workspace.root,
          run.snapshot().committed.map((entry) => entry.path),
        );
        const { planFocusedVerification } = await import("./focused-verification.js");
        const focusedPlan = planFocusedVerification(workspace.root, impact, commands);
        impactNotice = `\n\n${impact.output}\n\n${focusedPlan.output}`;
        if (focusedPlan.commands.length > 0) {
          const report = await verify(
            {
              commands: focusedPlan.commands.map((entry) => entry.command),
              timeoutSeconds: 120,
            },
            { cwd: workspace.root, signal: controller.signal, backend },
          );
          focusedVerification.push({ plan: focusedPlan, report });
          impactNotice += report.passed
            ? `\n\nFocused verification passed (${report.ran.length} command${report.ran.length === 1 ? "" : "s"}). The authoritative completion gate is still required.`
            : `\n\n${formatForModel(report)}`;
        }
      }
      const recoveryWorklist =
        mode === "workspace" && worklist === undefined
          ? anchorRecovery.observe(
              result.results,
              workspace,
              run.snapshot().committed.length,
              turn + 1 < maxTurns,
            )
          : null;
      const pairStart = messages.length;
      messages.push({ role: "assistant", content: result.text });
      messages.push({
        role: "user",
        content: `${observationsFrom(result.results, result.guardNotice)}${impactNotice}${worklist === undefined ? (recoveryWorklist ?? progress.steer() ?? "") + (verificationCadence.steer() ?? "") : worklist.notice()}`,
      });
      if (assisted !== undefined)
        assisted.failedHistory.record(
          messages,
          pairStart,
          run.journal.all(),
          assistedEventStart,
          result,
          assisted.attempts,
          run.snapshot().turn,
        );
      if (worklist !== undefined && turn + 1 === maxTurns && result.committedMutation)
        exhaustionEligible = true;
    }
  } catch (error) {
    run.fail(error instanceof Error ? error.message : String(error));
    code = 1;
  }
  // A reviewed worklist can finish editing on its final original turn without
  // the model producing DONE. Record bounded configured-check evidence only;
  // do not manufacture a model final, renew its budget, or change exit 1.
  if (assisted !== undefined && !assisted.active()) {
    run.recordAssistedCancellation();
    code = 1;
  }
  const exhaustedState = run.snapshot();
  if (
    worklist !== undefined &&
    exhaustionEligible &&
    cleanWorklistTurns &&
    !gateAttempted &&
    code === 1 &&
    commands.length > 0 &&
    !hooksEnabled &&
    !extensionsEnabled &&
    !controller.signal.aborted &&
    usages.length === maxTurns &&
    exhaustedState.turn === maxTurns &&
    !exhaustedState.done &&
    !exhaustedState.ok &&
    !exhaustedState.cancelled &&
    exhaustedState.pendingApproval === null &&
    worklist.canCheckAtExhaustion(run.journal.all())
  ) {
    gateAttempted = true;
    terminalCheckSignal = AbortSignal.any([controller.signal, AbortSignal.timeout(300_000)]);
    terminalCheck = {
      trigger: "turn-budget-exhausted",
      status: "incomplete",
      modelCompleted: false,
      confirmed: false,
    };
    try {
      if (terminalCheckSignal.aborted) terminalCheck.status = "cancelled";
      else if (!worklist.observe(run.journal.all()) || !worklist.ready())
        terminalCheck.status = "stale";
      else {
        const outcome = await gate(
          run,
          workspace,
          config,
          task,
          commands,
          terminalCheckSignal,
          io,
          asJson || streamJson,
          native,
          hookReports,
          false,
          project,
          sessionId,
          backend,
        );
        const current = worklist.observe(run.journal.all()) && worklist.ready();
        if (terminalCheckSignal.aborted) terminalCheck.status = "cancelled";
        else if (!current) terminalCheck.status = "stale";
        else if (outcome.report !== null && !outcome.report.passed) terminalCheck.status = "failed";
        else if (
          outcome.objection === null &&
          worklist.verifyReport(outcome.report, VERIFY_CONFIRMATIONS, terminalCheckSignal.aborted)
        ) {
          terminalCheck.status = "passed";
          terminalCheck.confirmed = true;
        }
      }
    } catch {
      // The ordinary gate may throw. No model completion or checked proof
      // follows an interrupted/failed verification crossing.
      terminalCheck.status = terminalCheckSignal.aborted ? "cancelled" : "incomplete";
    }
  }
  if (hooksEnabled) {
    const ended = await runProjectHooks(project.hooks, {
      repository: workspace.root,
      sessionId,
      event: "sessionEnd",
      verified: code === 0,
      signal: controller.signal,
    });
    hookReports.push(ended);
    if (!ended.ok) code = 2;
  }
  let finalWorklistStatus = worklist?.status();
  if (worklist !== undefined) {
    if (
      code === 0 &&
      (!worklist.observe(run.journal.all()) ||
        !finalWorklistStatus?.current ||
        controller.signal.aborted)
    ) {
      run.fail("Worklist state changed before finalization; no checked progress.");
      code = 1;
    }
    if (terminalCheck !== undefined) {
      const current = worklist.observe(run.journal.all()) && worklist.ready();
      if (terminalCheckSignal?.aborted || controller.signal.aborted) {
        terminalCheck.status = "cancelled";
        terminalCheck.confirmed = false;
      } else if (!current) {
        terminalCheck.status = "stale";
        terminalCheck.confirmed = false;
      }
    }
    if (code !== 0 && !terminalCheck?.confirmed) worklist.clearChecks();
    // Capture one consistent receipt at the verified execution boundary,
    // before asynchronous subscriber draining. It is historical thereafter.
    finalWorklistStatus = worklist.status();
    if (terminalCheck?.confirmed && !finalWorklistStatus.current) {
      terminalCheck.status = "stale";
      terminalCheck.confirmed = false;
      worklist.clearChecks();
      finalWorklistStatus = worklist.status();
    }
    if (code === 0 && !finalWorklistStatus.current) {
      worklist.clearChecks();
      run.fail("Worklist state changed before finalization; no checked progress.");
      code = 1;
      finalWorklistStatus = worklist.status();
    }
  }
  if (assisted !== undefined && !assisted.active()) {
    run.recordAssistedCancellation();
    code = 1;
  }
  run.close();
  await drained;
  let assistedReceipt: ReturnType<AssistedRun["finishAudit"]> | undefined;
  if (assisted === undefined) sessions.save(sessionId, run.journal);
  else {
    // The ordinary subscriber has drained; it cannot race this terminal append.
    // Do not rewrite a possibly interrupted assisted journal.
    let persisted = run.journal.all().length;
    const invalidate = () => {
      if (controller.signal.aborted) run.recordAssistedCancellation();
      else run.fail("Assisted finalization found stale reviewed state.");
      code = 1;
      worklist?.clearChecks();
      finalWorklistStatus = worklist?.status();
      if (terminalCheck !== undefined) {
        terminalCheck.status = controller.signal.aborted ? "cancelled" : "stale";
        terminalCheck.confirmed = false;
      }
    };
    const current = () =>
      assisted.active() &&
      !assisted.journalFailed &&
      worklist?.observe(run.journal.all()) === true &&
      assisted.active();
    const appendTerminal = () => {
      assistedReceipt = assisted.finishAudit(
        code === 0 ? "verified" : terminalCheck?.confirmed ? "checked-incomplete" : "incomplete",
      );
      run.recordAssisted(assistedReceipt);
      if (assisted.journalFailed) return;
      try {
        for (const event of run.journal.all().slice(persisted)) {
          sessions.appendTo(sessionId, event);
          persisted += 1;
        }
      } catch {
        assisted.failJournal();
      }
    };
    try {
      const wasCurrent = current();
      if (!wasCurrent) invalidate();
      appendTerminal();
      // A late cancellation or stale revision must not leave checked success.
      if (wasCurrent && !current()) {
        invalidate();
        appendTerminal();
      }
      if (assisted.journalFailed) {
        run.fail("Assisted journal write failed; incomplete.");
        invalidate();
        assistedReceipt = assisted.finishAudit("incomplete");
      }
    } finally {
      assisted.dispose();
      controller.signal.removeEventListener("abort", cancelAssisted);
    }
  }
  const usage = summarize(usages);
  const actions = collected.filter((event) => event.type === "action.proposed").length;
  const committedPaths = run.snapshot().committed.map((entry) => entry.path);
  const impact =
    committedPaths.length === 0 || worklist !== undefined
      ? null
      : (await import("./impact.js")).planChangeImpact(workspace.root, committedPaths);
  const resultDocument: HeadlessResultDocument = {
    ok: code === 0,
    // Same version the stream announces, so a client that only ever sees the
    // final document is not the one consumer that has to guess.
    contract: EVENT_CONTRACT_VERSION,
    session: sessionId,
    mode,
    ...(mode === "workspace"
      ? {}
      : { verification: { status: "not-run", reason: "analysis-only mode" } }),
    usage: { ...usage, actions },
    state: run.snapshot(),
    ...(assistedReceipt === undefined ? {} : { assisted: assistedReceipt }),
    ...(guided === undefined
      ? {}
      : { guidedEdit: { version: 1, scope: "reviewed-existing-owners" } }),
    ...(finalWorklistStatus === undefined
      ? {}
      : {
          worklist: {
            ...finalWorklistStatus,
            ...(terminalCheck === undefined ? {} : { terminalCheck }),
          },
        }),
    impact,
    focusedVerification,
    hooks: {
      enabled: hooksEnabled,
      ok: hookReports.every((report) => report.ok),
      reports: hookReports,
    },
    extensions: {
      enabled: extensionsEnabled,
      // Protocol health, not decision history: a reject that led to accepted
      // rework is a working extension, a failed crossing is not.
      ok: extensionResolutions.every((resolution) => resolution.decision !== "failed"),
      rejects: extensionRejects,
      resolutions: extensionResolutions,
    },
  };
  let finalCode = code;
  let metadata: Readonly<Record<string, unknown>> = {};
  if (finalize !== undefined) {
    try {
      const finalized = await finalize(resultDocument);
      finalCode = finalized.code ?? finalCode;
      metadata = finalized.metadata ?? {};
    } catch (error) {
      finalCode = 2;
      metadata = {
        finalization: {
          error: error instanceof Error ? error.message : String(error),
        },
      };
    }
  }
  const finalDocument: HeadlessResultDocument = {
    ...resultDocument,
    ...metadata,
    ok: finalCode === 0,
  };
  if (!asJson && !streamJson) {
    for (const report of hookReports.filter((candidate) => !candidate.ok)) {
      io.err(formatHookFailure(report));
    }
  }
  if (streamJson) io.out(JSON.stringify({ type: "result", result: finalDocument }));
  else if (asJson) {
    io.out(JSON.stringify(finalDocument, null, 2));
  } else {
    const lastCheck = run.journal
      .all()
      .findLast(
        (event) => event.type === "verification.started" || event.type === "verification.finished",
      );
    const lastCheckFailed = lastCheck?.type === "verification.finished" && !lastCheck.passed;
    if (finalWorklistStatus !== undefined) {
      for (const line of renderReviewedOutcome(
        finalCode,
        finalDocument.state,
        finalWorklistStatus,
        assistedReceipt,
        terminalCheck,
        recordedVerification(run.journal),
        lastCheckFailed,
      ))
        io.out(line);
    } else if (mode === "workspace") {
      for (const line of renderWorkspaceOutcome(
        finalCode,
        finalDocument.state,
        recordedVerification(run.journal),
        lastCheckFailed,
        finalize !== undefined && finalCode !== code,
        finalize !== undefined,
      ))
        io.out(line);
    }
    if (finalCode === 0 && mode !== "workspace")
      io.out(`${mode} mode: analysis complete; code verification not run`);
    io.out(
      `${usage.turns} ${usage.turns === 1 ? "turn" : "turns"} · ${usage.chars} chars · ${usage.seconds.toFixed(1)}s · ${usage.charsPerSecond.toFixed(0)} ch/s · session ${sessionId}`,
    );
  }
  return finalCode;
}

/**
 * The chat loop.
 *
 * Three properties that make it a conversation rather than a sequence of
 * unrelated one-shots, each of which was absent in the first version:
 *
 * - **The transcript persists across messages.** "now add tests for that" has
 *   no referent otherwise, and rebuilding from a fresh system prompt each time
 *   makes every follow-up a non sequitur.
 * - **Standing approvals persist too.** "always allow edits" means for as long
 *   as the user is sitting there, not until their next message, so the policy
 *   is owned by the session and passed into each run.
 * - **Generation is visible.** A 30B at 130 tok/s spends five to twenty seconds
 *   per turn, and silence for that long reads as a hang.
 */
async function interactive(
  workspace: Workspace,
  config: ProviderConfig,
  controller: AbortController,
  io: IO,
  native: boolean,
  project: ProjectConfig,
  taskPacket: boolean,
  batchActions: boolean,
  mode: PermissionMode,
  initialResume: { readonly id?: string } | null,
  options: Readonly<Record<string, string | boolean>> = {},
): Promise<number> {
  let backend: ExecutionBackend;
  try {
    backend = executionBackendFor(project, options);
  } catch (error) {
    io.err(error instanceof Error ? error.message : String(error));
    return 2;
  }
  if (backend.settings !== null) io.out(`  ⋮ commands run in ${describeBackend(backend)}`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  // stdin can end at any moment -- Ctrl-D, a pipe running dry, a closed
  // terminal -- including while an approval is pending. `rl.question` throws
  // ERR_USE_AFTER_CLOSE in that state, which crashed the process mid-run and
  // left the approval unanswered. An ended input is a refusal, not an error.
  // Deliberately *not* driven by readline's `close` event. On a non-TTY --
  // a pipe, a heredoc, a test -- readline reaches EOF and emits `close` while
  // buffered lines are still perfectly readable, so a flag set there refuses
  // input that exists and silently denied every approval in a piped session.
  // Asking and catching is the honest test of whether input is available.
  const ask = async (prompt: string): Promise<string | null> => {
    // Raced against `close`, not merely try/caught. A pending `rl.question`
    // when readline closes neither resolves nor rejects, so the await never
    // settles: Node drains the event loop and reports an unsettled top-level
    // await instead of exiting. Ctrl-D at the prompt did exactly that.
    return await new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (value: string | null): void => {
        if (settled) return;
        settled = true;
        rl.off("close", onClose);
        resolve(value);
      };
      const onClose = (): void => finish(null);
      rl.once("close", onClose);
      rl.question(prompt).then(finish, () => finish(null));
    });
  };
  const policy = new ApprovalPolicy();
  const transcript: Message[] = [
    { role: "system", content: systemPrompt(native, batchActions, mode) },
  ];
  const tty = process.stdout.isTTY === true;
  const sessions = new SessionStore(workspace.root);
  // A configured verify list beats detection: the user knows which command
  // means "this project is working" and the guess does not.
  let commands = project.verify ?? detectCommands(workspace.root);
  let lastReceipt: ContextReceipt | null = null;
  let resumeNotice: string | null = null;
  if (initialResume !== null) {
    const restored = restoredSession(workspace.root, initialResume.id);
    if ("error" in restored) {
      rl.close();
      io.err(restored.error);
      return 2;
    }
    transcript.push(...restored.messages);
    resumeNotice = `resumed ${restored.id}: ${restored.turns} recorded turns; ${restored.notice}`;
  }

  io.out("");
  io.out(
    banner({
      color: useColor(tty, process.env),
      width: process.stdout.columns ?? 80,
      truecolor: useTruecolor(process.env),
    }),
  );
  io.out("");
  io.out(`  ${path.basename(workspace.root)} · ${config.model} · ${mode}`);
  if (resumeNotice !== null) io.out(`  ${resumeNotice}`);
  io.out("  /help for commands, /exit to leave");
  io.out("");

  try {
    for (;;) {
      const answer = await ask("› ");
      if (answer === null) break;
      const input = answer.trim();
      if (!input) continue;
      if (input === "/exit" || input === "/quit") break;
      if (input === "/help") {
        io.out(SLASH_HELP);
        continue;
      }
      if (input === "/clear") {
        // Keep the system prompt; drop the history. The equivalent of starting
        // a fresh conversation without losing the repository context.
        transcript.length = 1;
        io.out("  conversation cleared");
        continue;
      }
      if (input === "/verify") {
        commands = detectCommands(workspace.root);
        io.out(
          commands.length === 0
            ? "  no verification command detected for this project"
            : `  ${commands.map((c: string[]) => c.join(" ")).join(", ")}`,
        );
        continue;
      }
      if (input === "/sessions") {
        const found = sessions.list().slice(0, 10);
        if (found.length === 0) io.out("  none recorded");
        for (const entry of found) {
          io.out(`  ${entry.id}  ${entry.committed} committed  ${entry.task.slice(0, 48)}`);
        }
        continue;
      }
      if (input.startsWith("/resume")) {
        const wanted = input.slice("/resume".length).trim() || undefined;
        const restored = restoredSession(workspace.root, wanted);
        if ("error" in restored) {
          io.out(`  ${restored.error}`);
          continue;
        }
        // Appended to the live transcript rather than replacing it, so a
        // resume adds history instead of discarding whatever was said first.
        transcript.push(...restored.messages);
        io.out(`  resumed ${restored.id}: ${restored.turns} turns of history`);
        continue;
      }
      if (input === "/replay") {
        const records = [];
        for await (const record of loadTraces(path.join(workspace.root, TRACES_SUBDIRECTORY))) {
          records.push(record);
        }
        io.out(formatReport(score(records)));
        continue;
      }
      if (input === "/context") {
        if (lastReceipt === null) {
          io.out("  nothing compiled yet — ask something first");
          continue;
        }
        io.out(
          `  ${lastReceipt.includedChars} of ${lastReceipt.budgetChars} chars used, ${lastReceipt.droppedChars} dropped`,
        );
        for (const entry of lastReceipt.items.slice(0, 12)) {
          io.out(
            `  ${entry.included ? "✓" : "·"} ${String(entry.score).padStart(2)} ${entry.path ?? entry.id}  ${entry.reason}`,
          );
        }
        continue;
      }
      if (input === "/approvals") {
        const granted = policy.granted();
        io.out(granted.length === 0 ? "  nothing standing" : `  always: ${granted.join(", ")}`);
        continue;
      }
      if (input.startsWith("/")) {
        io.out(`  unknown command ${input}. /help for the list.`);
        continue;
      }

      // A Run owns one request and one immutable journal/trace pair. The
      // in-memory chat can span requests, but their sequence numbers cannot.
      const sessionId = newSessionId();
      const tracePath = traceFileFor(workspace.root, sessionId);
      const context = await taskContext(
        workspace,
        input,
        taskContextBudgetChars(config, (transcript[0]?.content.length ?? 0) + input.length),
        taskPacket,
      );
      lastReceipt = context.receipt;
      transcript.push({ role: "user", content: `${context.text}\n\n${input}` });
      const run = new Run(
        makeRunEffects(workspace, controller.signal, mode, backend),
        false,
        policy,
      );
      const drained = (async () => {
        for await (const event of run.events()) {
          sessions.appendTo(sessionId, event);
          const frame = renderInteractive(event);
          if (frame !== null) {
            clearStatus(tty);
            io.out(frame);
          }
          if (event.type === "approval.requested") {
            const reply = await ask("    > ");
            if (reply === null) {
              // Nobody left to ask. Deny and let the run unwind, rather than
              // waiting forever on an answer that cannot arrive.
              run.send({ type: "approve", id: event.id, decision: "deny" });
              run.send({ type: "cancel" });
              continue;
            }
            run.send({ type: "approve", id: event.id, decision: approvalChoice(reply) });
          }
        }
      })();

      run.start(input);
      const usages: TurnUsage[] = [];
      const progress = new ProgressWatch();
      const anchorRecovery = new AnchorRecoveryWorklist();
      const verificationCadence = new VerificationCadence();
      // Per input, not per session: each request gets its own budget, and a
      // repair that failed on the last task does not shorten the next one.
      const retries = new RetryBudget();
      let unchangedCompletions = 0;
      try {
        for (let turn = 0; turn < 12; turn += 1) {
          const meter = new TurnMeter(() => Date.now());
          meter.start();
          let generated = 0;
          const result = await oneTurn(
            run,
            config,
            transcript,
            controller.signal,
            (delta) => {
              meter.delta(delta);
              generated += delta.length;
              writeStatus(tty, `  ⋮ generating… ${generated} chars`);
            },
            tracePath,
            native,
            batchActions,
          );
          clearStatus(tty);
          usages.push(meter.finish());
          transcript.push({ role: "assistant", content: result.text });
          if (result.stalled) break;
          if (result.finished) {
            if (
              mode === "workspace" &&
              run.snapshot().committed.length === 0 &&
              commands.length > 0
            ) {
              if (unchangedCompletions === 0) {
                unchangedCompletions += 1;
                run.reopen("completion reported with nothing committed");
                transcript.push({ role: "user", content: NOTHING_CHANGED });
                continue;
              }
              const notice = "Nothing was committed, so the reported completion is not evidence.";
              run.fail(notice);
              io.out(`  ⋮ ${notice}`);
              break;
            }
            const outcome: GateOutcome =
              mode === "workspace"
                ? await gate(
                    run,
                    workspace,
                    config,
                    input,
                    commands,
                    controller.signal,
                    io,
                    false,
                    native,
                    [],
                    false,
                    project,
                    "",
                    backend,
                  )
                : { objection: null, report: null };
            if (outcome.objection === null) {
              if (mode !== "workspace")
                io.out(`  ${mode} mode: analysis complete; code verification not run`);
              break;
            }
            const decision = outcome.report === null ? null : retries.record(outcome.report);
            if (decision?.action === "stop") {
              // The user is present, so the run stops here and hands the
              // decision back to them rather than spending the rest of the turns.
              const notice = stopNotice(decision);
              run.fail(notice);
              io.out(`  ⋮ ${notice.split("\n").join("\n  ⋮ ")}`);
              break;
            }
            run.reopen();
            transcript.push({ role: "user", content: outcome.objection });
            continue;
          }
          progress.observe(result.results);
          verificationCadence.observe(result);
          let impactNotice = "";
          if (result.committedMutation) {
            const { planChangeImpact } = await import("./impact.js");
            const impact = planChangeImpact(
              workspace.root,
              run.snapshot().committed.map((entry) => entry.path),
            );
            const { planFocusedVerification } = await import("./focused-verification.js");
            const focusedPlan = planFocusedVerification(workspace.root, impact, commands);
            impactNotice = `\n\n${impact.output}\n\n${focusedPlan.output}`;
            if (focusedPlan.commands.length > 0) {
              const report = await verify(
                {
                  commands: focusedPlan.commands.map((entry) => entry.command),
                  timeoutSeconds: 120,
                },
                { cwd: workspace.root, signal: controller.signal, backend },
              );
              impactNotice += report.passed
                ? `\n\nFocused verification passed (${report.ran.length} command${report.ran.length === 1 ? "" : "s"}). The authoritative completion gate is still required.`
                : `\n\n${formatForModel(report)}`;
            }
          }
          const recoveryWorklist =
            mode === "workspace"
              ? anchorRecovery.observe(
                  result.results,
                  workspace,
                  run.snapshot().committed.length,
                  turn + 1 < 12 && !run.snapshot().cancelled,
                )
              : null;
          transcript.push({
            role: "user",
            content: `${observationsFrom(result.results, result.guardNotice)}${impactNotice}${recoveryWorklist ?? progress.steer() ?? ""}${verificationCadence.steer() ?? ""}`,
          });
        }
      } catch (error) {
        clearStatus(tty);
        run.fail(error instanceof Error ? error.message : String(error));
      }
      run.close();
      await drained;
      sessions.save(sessionId, run.journal);
      const usage = summarize(usages);
      if (usage.turns > 0) {
        io.out(
          `  ${usage.turns} ${usage.turns === 1 ? "turn" : "turns"} · ${usage.seconds.toFixed(1)}s · ${usage.charsPerSecond.toFixed(0)} ch/s`,
        );
      }
      io.out("");
    }
  } finally {
    rl.close();
  }
  return 0;
}

const SLASH_HELP = [
  "  /help        this list",
  "  /clear       forget the conversation, keep the repository context",
  "  /approvals   what you have standing-approved this session",
  "  /context     what went into the last prompt, and what just missed",
  "  /replay      re-score the decoder on every turn recorded here",
  "  /resume [id] load a recorded session's history into this conversation",
  "  /verify      the verification command detected for this project",
  "  /sessions    recent recorded sessions",
  "  /exit        leave",
  "",
  "  At an approval prompt: enter or `a` to apply, `always` for this kind,",
  "  anything else to skip.",
].join("\n");

/**
 * A transient one-line status, only on a terminal.
 *
 * Written with a carriage return and erased before any real output, so a piped
 * or redirected session -- CI, a test, `forge | tee` -- gets clean lines with
 * no escape sequences in them.
 */
function writeStatus(tty: boolean, text: string): void {
  if (tty) process.stdout.write(`\r\u001b[2K${text}`);
}

function clearStatus(tty: boolean): void {
  if (tty) process.stdout.write("\r\u001b[2K");
}

/**
 * The fallback check: look at what was written, against what was asked.
 *
 * A fresh read from disk rather than the model's own account of its edits --
 * the failure being guarded against is a model that believes it did something
 * it did not, and asking it to recall its own work consults exactly the belief
 * in question.
 */
async function reviewChanges(
  run: Run,
  workspace: Workspace,
  config: ProviderConfig,
  task: string,
  signal: AbortSignal,
  native: boolean,
): Promise<string | null> {
  void native;
  const mutationEvents = run.journal.all().filter((event) => event.type === "mutation.committed");
  const changed = [
    ...new Set(
      mutationEvents.flatMap((event) =>
        event.type === "mutation.committed"
          ? [event.rootPath, event.destinationPath, event.path].filter(
              (candidate): candidate is string => candidate !== undefined,
            )
          : [],
      ),
    ),
  ];
  if (changed.length === 0) {
    // A completion claim having changed NOTHING. The first version returned
    // early here, reasoning that a "done" with no edits is either a question
    // answered or a task not started, and so none of this function's business.
    // That was wrong, and it cost a benchmark task: asked to thread a field
    // through three files, the model claimed success in three seconds having
    // touched none of them, and the review skipped itself.
    //
    // Noticing that a change was asked for and none was made is precisely this
    // function's business. It cannot be decided from the file list alone --
    // "what does parse() do?" legitimately changes nothing -- so it is asked.
    return await judge(
      config,
      signal,
      [
        "The request below was reported as complete, but NO repository paths were changed.",
        "",
        "Reply DONE <one line> only if the request genuinely required no change",
        "to any repository path — a question, or something already true of the code.",
        "Reply PROBLEM <what is missing> if it asked for work that was not done.",
      ].join("\n"),
      `The request was:\n${task}`,
    );
  }
  const reviewLimit = 200;
  const shown = [
    ...changed.slice(0, reviewLimit).map((file) => {
      const target = resolveInside(workspace.root, file);
      if (target === null) {
        return `${file} \u2014 the path can no longer be resolved safely; the result is not confirmed`;
      }
      if (!entryExists(target)) {
        return `${file} \u2014 deleted or moved away; the path no longer exists`;
      }
      try {
        const stat = lstatSync(target);
        if (stat.isSymbolicLink()) {
          return `${file} \u2014 symbolic link exists and points to ${JSON.stringify(readlinkSync(target))}`;
        }
        if (stat.isDirectory()) {
          return `${file} \u2014 directory exists`;
        }
        return `${file} \u2014 as it now stands on disk:\n${workspace.read(file)}`;
      } catch {
        return `${file} \u2014 file exists but is binary or could not be read back as text`;
      }
    }),
    ...(changed.length > reviewLimit
      ? [
          `${changed.length - reviewLimit} additional changed path(s) omitted from this bounded review.`,
        ]
      : []),
  ].join("\n\n");

  const messages: Message[] = [
    {
      role: "system",
      content: [
        "You are checking work that has already been applied. Be strict.",
        "",
        "Reply with exactly one of:",
        "  DONE <one line> if the paths below fully satisfy the request and",
        "  nothing that worked before is now broken.",
        "  PROBLEM <what is wrong> otherwise.",
        "",
        "Do not propose edits. Do not restate the paths. Judge only.",
      ].join("\n"),
    },
    { role: "user", content: `The request was:\n${task}\n\n${shown}` },
  ];

  return await judge(config, signal, messages[0]?.content ?? "", messages[1]?.content ?? "");
}

/**
 * Ask the model to judge, and treat anything but an explicit DONE as an
 * objection.
 *
 * Fails closed on both sides: a reviewer that cannot be reached is not
 * approval, and a reply that is neither DONE nor PROBLEM is not approval
 * either. This path exists precisely because there is no test to fall back on,
 * so an ambiguous verdict has to cost a turn rather than end the run.
 */
async function judge(
  config: ProviderConfig,
  signal: AbortSignal,
  system: string,
  user: string,
): Promise<string | null> {
  let raw = "";
  try {
    for await (const delta of streamCompletion(
      config,
      [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      { signal },
    )) {
      raw += delta;
    }
  } catch {
    return "The work could not be reviewed and no test command exists, so it is unverified.";
  }
  const verdict = raw.trim();
  if (/^\s*DONE\b/im.test(verdict)) return null;
  const problem = /PROBLEM\s*:?\s*([\s\S]*)/i.exec(verdict)?.[1]?.trim();
  return [
    "A review of the work as it now stands found a problem:",
    problem || verdict || "the request does not appear to have been carried out",
  ].join("\n");
}

export function observationsFrom(
  results: readonly ActionResult[],
  guardNotice: string | null = null,
  limit = 12_000,
): string {
  if (results.length === 0 && guardNotice === null) {
    return "No action was taken. Reply using one of the directives, exactly as shown.";
  }
  const blocks = guardNotice === null ? [] : [guardNotice];
  const seen = new Set<string>();
  let duplicates = 0;
  for (const result of results) {
    const key = `${result.ok ? "ok" : "failed"}\0${result.output}`;
    if (seen.has(key)) {
      duplicates += 1;
      continue;
    }
    seen.add(key);
    blocks.push(`${result.ok ? "ok" : "failed"}: ${clipObservation(result.output)}`);
  }
  if (duplicates > 0) blocks.push(`${duplicates} duplicate result(s) omitted.`);

  const included: string[] = [];
  let used = 0;
  let omitted = 0;
  for (const block of blocks) {
    const cost = block.length + (included.length > 0 ? 2 : 0);
    if (used + cost > limit) {
      omitted += 1;
      continue;
    }
    included.push(block);
    used += cost;
  }
  if (omitted > 0) included.push(`${omitted} additional result block(s) omitted by context guard.`);
  return included.join("\n\n").slice(0, limit);
}

function clipObservation(output: string, limit = 4_000): string {
  if (output.length <= limit) return output;
  const head = Math.floor(limit * 0.6);
  const tail = limit - head - 50;
  return `${output.slice(0, head)}\n… ${output.length - head - tail} chars omitted …\n${output.slice(-tail)}`;
}

/** Ask for executable feedback before a sequence of speculative edits consumes the run. */
export class VerificationCadence {
  private consecutiveMutationTurns = 0;
  private lastSteeredAt = 0;

  observe(turn: { readonly committedMutation: boolean; readonly ranCommand: boolean }): void {
    if (turn.ranCommand) {
      this.consecutiveMutationTurns = 0;
      this.lastSteeredAt = 0;
      return;
    }
    if (turn.committedMutation) this.consecutiveMutationTurns += 1;
  }

  steer(): string | null {
    if (this.consecutiveMutationTurns < 2 || this.consecutiveMutationTurns === this.lastSteeredAt) {
      return null;
    }
    this.lastSteeredAt = this.consecutiveMutationTurns;
    return [
      "",
      `You have changed code for ${this.consecutiveMutationTurns} turns without running it.`,
      "Run the narrowest relevant compile or test command now, before making another edit.",
    ].join("\n");
  }
}

/**
 * Notices when the same thing keeps failing, and says so.
 *
 * The first version of this counted turns in which nothing succeeded, and it
 * never fired on the case it was written for: a model stuck on a failing test
 * commits a *successful* edit every turn, so by that measure it is making
 * progress the whole time it is going nowhere. Twelve turns, every edit
 * applied, the same test red at the end.
 *
 * The signal that actually distinguishes stuck from slow is a failure that
 * recurs. Keyed by the first line of the failure, because a test runner's
 * output varies in timings and paths while the assertion that failed does not.
 *
 * The steer names the possibility the model was not considering. In the case
 * this was built from, the test was correct and the module under test held
 * mutable state at module scope; the model spent eight turns rewriting the
 * test because nothing had suggested the code could be the thing that was
 * wrong.
 */
class ProgressWatch {
  private readonly failures = new Map<string, number>();

  observe(results: readonly ActionResult[]): void {
    for (const result of results) {
      if (result.ok) continue;
      const key = (result.output.split("\n").find((line) => line.trim()) ?? "").slice(0, 120);
      if (!key) continue;
      this.failures.set(key, (this.failures.get(key) ?? 0) + 1);
    }
  }

  /** The steer to append, or null while nothing is repeating. */
  steer(): string | null {
    const stuck = [...this.failures.entries()].find(([, count]) => count >= 3);
    if (stuck === undefined) return null;
    return [
      "",
      `This has now failed ${stuck[1]} times the same way.`,
      "Repeating the approach will not change it. Consider that the code being",
      "tested may be what is wrong, not the test — read it again and say in one",
      "line what it actually does. If you cannot make progress, say DONE and",
      "explain what is blocking you.",
    ].join("\n");
  }
}
