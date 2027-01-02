# Using Forge on a real project

Practical guide. What it does well, what it does badly, and how to drive it
without getting hurt. Everything here is backed by measurements in `bench/`.

## Install and updates

Install the public package globally with `npm install --global @aglegg/forge-harness`.
A proven global npm install checks for a newer stable release at most once every
12 hours and installs an exact compatible version before loading the CLI. Use
`forge update` to force a check or set `FORGE_AUTO_UPDATE=0` to disable automatic
checks. Source checkouts, project-local installs, `npx`, and CI are never
self-modified, and update/network failures never block a normal Forge startup.

## 1. Point it at a model

Forge talks to any OpenAI-compatible endpoint and asks `/v1/models` what is
served. Before an interactive, run, plan, or resumed coding session, it also
performs a one-token completion preflight. This catches gateways that advertise
a model whose runtime profile is not actually active.

```sh
export FORGE_URL=http://127.0.0.1:8790/v1      # default
export FORGE_MODEL=qwen3-coder-30b-a3b-instruct-q4_k_m
forge doctor                                    # models, active runtime, verifier
```

For a fresh project, save an explicit local endpoint once rather than passing
it on every run:

```sh
# Example: a running Ollama server; use your server's actual /v1 URL
forge init --url http://127.0.0.1:11434/v1
forge doctor --catalog-only  # GET model list only; does not check generation
forge doctor                 # checks a minimal completion as well
forge                        # uses the saved endpoint
```

LM Studio and llama.cpp can use their own configured port in the same command.
Omit `--model` to auto-select only when the endpoint advertises exactly
one distinct usable model ID. If several models are available (including
local and potentially cloud-routed models), Forge stops with a list and a
model-selection hint rather than calling the first one. `forge doctor --catalog-only --json`
still returns the entire usable ID list with no generation; exit 2 means
a model must be selected before coding. Explicitly choose one with
`forge doctor --model <id>`, then pin it in a new `forge.json` or an existing
profile, or pass that option on every run. A loopback endpoint alone does
not prove a model runs locally; check its model and runtime configuration.
Use separate values (for example, `--model coder:7b`, not
`--model=coder:7b`). Explicit provider, profile, repository and mode selection
options require a nonblank value and may only appear once. Invalid selection
syntax exits 2 before provider discovery or generation rather than inheriting
an unintended endpoint, model, repository or permission mode.
Set `--api-key-env NAME` only if the server needs a credential; never
pass the secret itself. Init is offline and only saves explicit flags (not
inherited environment variables, default model names, or keys). Existing
`forge.json` files are not overwritten; conflicting init settings return an
error. To change an existing project, edit its config or select a profile.
If you explicitly want to test native tool decoding, use the configured model
(or choose an advertised ID) with `forge doctor --native-probe --model <id>`.
This sends one catalog GET and at most one small native model request to your
selected OpenAI-compatible endpoint (a metered endpoint can charge). It may
wait up to four minutes on a CPU. It does not execute a tool, open the synthetic
path, read project source, run a verifier, create a session or change your
configuration; it uses the normal native schema and codec. `demonstrated`
means that the expected single synthetic call decoded with a clean successful
terminal reason and unambiguous wire identity, not that a
model can safely edit code. `not-demonstrated` or `inconclusive` means there is
no such proof. Plain text or JSON-looking prose is not native tool evidence.
The normal doctor and `--catalog-only` behavior are unchanged; text remains
the default protocol, and no native setting or model is selected automatically.
Use `--json` for the separate `nativeProbe` receipt and exit status.

Doctor shows advertised IDs and context where available. An HTTP-200 error
or empty, whitespace-only or malformed completion is not reported as a healthy runtime. A nonblank reasoning-only first token confirms generation, not tool/protocol competence. A catalog
check is deliberately not proof that a model can generate. No endpoint scans,
model downloads, server installations, or cloud fallback are performed.

Per-project, commit a `forge.json` at the repo root. Named profiles let one
project switch between local models without repeating fragile flags:

```json
{
  "profile": "local-30b",
  "profiles": {
    "local-30b": {
      "url": "http://127.0.0.1:44100/v1",
      "model": "qwen3-coder-30b-a3b-instruct-q4_k_m",
      "contextWindow": 65536,
      "maxTokens": 4096,
      "temperature": 0.1,
      "native": false,
      "maxTurns": 12
    },
    "quick-9b": {
      "url": "http://127.0.0.1:44100/v1",
      "model": "qwen3.5-9b-q4_k_m",
      "contextWindow": 32768,
      "maxTurns": 8
    }
  },
  "verify": [["npm", "test"]]
}
```

Use `forge profiles` to list them and `--profile quick-9b` for a one-run
override. Explicit CLI flags and `FORGE_URL` / `FORGE_MODEL` win over profiles.
Legacy top-level `url` and `model` keys remain supported below profiles in the
precedence order.

For authenticated OpenAI-compatible providers, configure the **environment
variable name**, never the secret value. Forge reads `FORGE_API_KEY` by default,
accepts `apiKeyEnv` in a profile or `--api-key-env <NAME>`, and automatically
uses `GROQ_API_KEY` for the exact HTTPS host `api.groq.com`. Lookalike and HTTP
hosts do not receive that inference.

A Groq Qwen profile can therefore stay safe to commit:

```json
{
  "profiles": {
    "groq-qwen-27b": {
      "url": "https://api.groq.com/openai/v1",
      "model": "qwen/qwen3.6-27b",
      "apiKeyEnv": "GROQ_API_KEY",
      "tokensPerMinute": 8000,
      "contextWindow": 131072,
      "temperature": 0.6,
      "maxTurns": 12
    }
  }
}
```

Then export the key in the shell that launches Forge and run:

```sh
export GROQ_API_KEY="..."
forge doctor --profile groq-qwen-27b
forge run "<task>" --profile groq-qwen-27b
```

For `qwen/qwen3.6-27b` on the exact Groq API host, Forge currently infers an
8,000-token/minute provider cap even when the model's declared context is
131,072. Those are different limits: `contextWindow` describes what the model
can address, while `tokensPerMinute` constrains what the service tier will
accept in a minute. Under that 8K cap Forge defaults the completion reservation
to 1,000 tokens, shrinks repository/transcript context to leave input headroom,
and retries one HTTP 429 after the provider's advertised reset. Use `--tpm <n>`
or `FORGE_TPM` for a different tier; `--tpm 0` explicitly disables the inferred
cap. Avoid an explicit large `maxTokens` on the free tier because the provider
can count the reserved completion against TPM before generation starts.

Use separate numeric values (`--context 4096 --max-tokens 256 --max-turns 3`).
Forge rejects missing, duplicate, malformed, fractional integer and unsafe integer
budgets rather than silently truncating them or using defaults. `--context 0`
and `--max-tokens 0` retain automatic budget derivation, `--tpm 0` disables the
inferred cap, `--max-turns` must be positive, and `--temperature` accepts decimal
values from 0 to 2. A valid explicit `--tpm` overrides `FORGE_TPM`; an invalid
used environment cap fails before the model endpoint is contacted. An invalid environment cap does not block offline history commands.

`verify` is worth setting explicitly. Forge auto-detects npm, pnpm, Yarn, Bun,
Python, Rust, and Go root checks; for JavaScript projects it prefers a root
`check` script and falls back to `test`. Naming the commands still removes the
guess — and the verifier is what stops a confident wrong finish. Monorepo checks
can safely select a package without a shell:

```json
{
  "verify": [
    ["cd", "packages/api", "&&", "pnpm", "test"],
    ["cd", "apps/web", "&&", "pnpm", "check"]
  ]
}
```

**Model size matters more than anything else you will configure.** Measured on
the pinned 42-case screen: 7B **4.8%**, 14B **11.9-14.3%**, 30B-MoE
**64-67%**. There is a cliff, not a gradient. Below roughly 30B-MoE capability
the harness runs correctly and still loses, because orchestration cannot rescue
a model that does not emit compiling code. See `bench/MODEL_SCALING.md`.

## 2. Drive it

```sh
forge                          # interactive, in the current directory
forge run "<task>"             # one shot, exits 0 on success
forge run "<task>" --yes       # approve workspace effects (CI, batch)
forge run "<task>" --yes --isolate
                               # clean detached worktree; original unchanged
forge run "<task>" --yes --isolate --promote
                               # verify, conflict-check, then apply the patch
forge plan "<task>"            # read/search and return a plan; no effects
forge run "<question>" --read-only
forge continue [id]            # reopen a recorded request, without replaying actions
forge doctor                   # provider/model/verifier health
forge init                     # create forge.json from detected checks
forge config --json            # resolved project/profile/provider settings
forge profiles                 # list named local-model profiles
forge update                   # force an npm update check
forge sessions                 # what has been run here
forge show <id>                # replay a recorded session
forge undo [id]                # put back what a session changed
```

For ordinary human-readable workspace runs, the closing receipt distinguishes
completion with configured checks from completion without independent check
evidence, incomplete work, cancellation and isolated finalization failure.
It reports recorded distinct committed paths, not all possible filesystem
changes, and points to the historical session. A prior check or model claim
is not a verified final state; inspect the current diff and recheck it before
relying on it. JSON/stream JSON and reviewed-worklist output are unchanged.

Each interactive user request has its own session journal and trace, even
when several requests were made in one live chat. Use `forge sessions` to find
its ID, then `forge continue <id>` or `/resume <id>` to recover that request's
task, recorded mutation paths, action outcomes and verification state. A live
chat retains its current conversation in memory; a reopened session is a
bounded historical recovery summary, not a full transcript. It deliberately
omits raw model output, approval previews, command arguments and tool output.
It never executes a recorded action, carries forward an approval, or starts
verification by itself. An interrupted action's outcome may be unknown and a
historical verification pass is not a new pass. Inspect current files, provide
a new instruction, and grant any new required approvals. Mixed legacy journals
remain available for `forge show` but are not resumed as if they represented a
single request.

Useful in-chat: `/context` (what went into the last prompt, and what just
missed), `/verify` (the verification command it detected), `/replay`,
`/approvals`.

At an approval prompt: enter or `a` applies, `always` approves that kind for the
session, anything else skips. Text edits, each filesystem verb, and commands are
separate approval classes. `plan` and `read-only` are capability restrictions
inside the Run actor: `--yes`, native tool calls, and malformed model output
cannot bypass them.

For automation, `--json` writes one final document. `--stream-json` writes one
JSON object per durable Run event and ends with a `{"type":"result",...}` record.
Do not combine the two modes.

`forge serve` serves that same stream bidirectionally over stdio for a client
that spawns the process: the contract header is the first line and now
advertises the accepted request types, then the client submits NDJSON requests —
`{"type":"run.start","task":...}`, `{"type":"approve","id":...,"decision":
"once"|"always"|"deny"}`, `{"type":"cancel"}`, `{"type":"shutdown"}` — and runs
execute serially through the same orchestration, permission modes, gate, and
session journals as `forge run`. Without `--yes`, approvals are resolved by the
client's `approve` request instead of being auto-denied. Malformed or unknown
requests get an error envelope and never affect an active run; client disconnect
denies pending approvals, cancels the active run, and exits nonzero.

Headless lifecycle hooks are explicit opt-in repository code. Define token-array
commands under `hooks.sessionStart`, `hooks.beforeVerify`, `hooks.afterVerify`,
and `hooks.sessionEnd`, then add `--hooks` to `forge run` or `forge plan`.
Hooks execute sequentially with no shell, a scrubbed environment, bounded output,
and a 60-second timeout. Failures block the run or final exit and appear in JSON
results. Inspect hook commands before enabling them; they can execute arbitrary
repository-controlled programs.

### Optional reviewed worklist (experimental)

Use `forge run "your exact task" --worklist reviewed.json --max-turns 12` for a
small, deliberate multi-file change whose source ownership and checks you already
know. This is an additional scope restriction, not a grant of permission. Normal
headless approvals still apply (`--yes` is the existing explicit auto-approval
option). Ordinary `forge run` is unchanged.

The repository must already have an indexed `forge.json` with explicit `verify`
commands and the existing checker files. `reviewed.json` must be a direct,
indexed repository-relative JSON file. Automatic semantic plan generation and
execution resume are not implemented, but there is no need to hash files by hand.
Create a short ownership draft (you or a separate model can help write the draft;
review it yourself). For example, save `worklist-draft.json`:

```json
{
  "version": 1,
  "protected": ["check.mjs"],
  "steps": [
    { "id": "normalization", "goal": "Normalize input", "owners": ["src/normalize.js"], "checks": [0] },
    { "id": "caller", "goal": "Update the caller", "owners": ["src/caller.js"], "checks": [1] }
  ]
}
```

Then prepare the exact existing v1 manifest and validate it offline:

```sh
forge worklist prepare "your exact task" --draft worklist-draft.json --out reviewed.json
forge worklist validate "your exact task" --manifest reviewed.json
# Only after reviewing the ownership and actual configured checks:
forge run "your exact task" --worklist reviewed.json --max-turns 12
```

Preparation without `--out` prints deterministic JSON to stdout and creates
nothing, including on non-Git projects. The optional create-only output supports
new root-level JSON filenames in Git-indexed repositories, refuses existing or
ignored destinations (including case aliases/links), never creates directories,
and validates the saved bytes again. If the repository changes during creation,
the new file may remain invalid; inspect it instead of running it. You can save
a stdout preview yourself and use `validate` against an indexed file.

Validation reports the current snapshot, ordered owners, effective CLI/profile
budget, and zero-based configured check indexes with command hashes (not raw
arguments). It does not run those checks, contact a provider, start a session,
auto-update or authorize execution. The `run` command remains separate and
revalidates everything. Preview is structural evidence only; inspect the actual
configured checks and source ownership to make sure they fit the task.

If every reviewed owner is actually edited by the final original model turn,
with no earlier action failure, denial, completion or verification attempt,
Forge can run the existing configured completion checks once (including the
normal second confirmation of a pass). This is only for an explicitly reviewed
worklist; it does not add any model turns, provider requests or new commands.
The terminal check has a separate total deadline of 300 seconds and may add
verification time after the last model turn; an external timeout or
cancellation can stop it sooner. A passing current receipt marks steps
checked and reports terminalCheck in JSON, but the model did not report
completion: exit 1, ok:false and state.done:false remain. The checks prove
only what the configured commands inspect. Incomplete, failed, cancelled or
stale evidence never marks steps checked. Historical show is not current proof,
and worklist execution still cannot resume.

The human end-of-run summary gives the final outcome and exit status,
each reviewed step's status, recorded commit count and verification
evidence. A matching reviewed state or recorded edit count is not a new
disk inspection; a check pass applies to the run's verification boundary.
Partial edits can remain on disk after a failed, cancelled or incomplete
run, so review files and checks before creating a fresh reviewed task.
Use `forge show <session-id>` for historical events. Machine-readable
results remain available through the existing `--json` and
`--stream-json` options where supported. Assisted mode continues to
require a terminal; it does not accept those flags.

**Experimental human-assisted terminal run.** Use this when you want to
correct the model during one original reviewed worklist run, rather than
start a new task with a fresh budget:

```sh
forge run "your exact task" --worklist reviewed.json --assist --max-turns 6 --assist-seconds 600
```

Set an explicit model ID, context (at least 4096) and output limit (1–1024)
in the text profile or CLI flags; the conservative prompt byte cap may
require a larger context. The existing explicit configured checks must
be trusted and use ordinary host execution. This option requires an
actual input/output terminal and does not combine with `--yes`, native,
guided, JSON/serve, resume, extensions, hooks, or batch actions.
Normal text editing remains the default. Assisted uses the ordinary text
codec with the existing strict bounded SSE transport, no redirects or
rate-limit generation retries (also no retry in its startup health check).

After each eligible nonterminal original turn, Forge shows remaining
turns and seconds and a fresh phase token. Type exactly the displayed
`continue <token>`, `note <token> <correction>` or `stop <token>`.
A note is a single line of at most 512 UTF-8 bytes, at most two accepted
notes per run. The local journal append must succeed before the next model
request (not a power-loss durability guarantee), and that request must contain the exact user-role correction.
Do not enter secrets. A note can clarify work on the original reviewed
owners only; it cannot change scope, checks, approvals, or the total
budget. Ordinary compaction may omit older notes; the next note must fit intact.
If exact byte admission would otherwise refuse a request, assisted mode can
omit an older whole assistant/failure pair only when a consecutive newer
pair is exactly identical and both are typed anchor misses on the same
current reviewed owner. The newest failure, original task/setup, accepted
notes and all other observations stay intact in that fallback. Mixed
failures, reads, approvals, mutations, checks and stale state are not
eligible. The full original transcript, journal, trace and loop guards
are unchanged. Forge records the bounded reduction before dispatch; it
does not enlarge the prompt cap, retry a request, add a turn, or grant
permission. A request that still does not fit is refused.
Invalid commands are refused, and repeated invalid input stops rather
than guessing a decision. Input outside a prompt is not queued.

Every edit shows a bounded complete diff with revisions and requires
the separate displayed `approve <token>`, `deny <token>` or
`stop <token>`; no standing approval, truncated large diff, or silent
approval. A stale reviewed revision, EOF, Ctrl-C or expired deadline
stops further generation/effects. The wall admission/cancellation
budget is 1–1800 seconds (default 600) from the run start, including
user waits, generation and configured verification, not a hard real-time
guarantee for synchronous operations or OS cleanup. Startup catalog and
one-token health calls have separate finite timeouts; the generation
stream also has its own 300-second maximum. No extra model turn or
automatic retry is added. An attempt is reserved and journaled before
dispatch; an interrupted reservation may never reach the endpoint.
The receipt distinguishes note/approval/denial counts, elapsed time and
original attempts from actual model completion. Existing terminal
configured-check evidence still exits 1 without model DONE.
No worklist execution resume or silent fresh budget. This is a
human-assisted mechanism, not evidence of improved autonomous coding.

For reproducible offline acceptance, the repository includes an optional
Linux/POSIX Python 3 stdlib PTY smoke (not a cross-platform CI prerequisite).
It uses the already built CLI and a scripted loopback server, not an actual
model or metered endpoint. Only the explicitly new receipt directory is
retained; project, home and temporary directories are disposable.

```sh
npm run build
smoke=$(mktemp -d)
python3 -I -B scripts/assisted-pty-smoke.py --out "$smoke/receipts"
replay=$(mktemp -d)
python3 -I -B scripts/assisted-context-replay.py --out "$replay/receipts"
```

**Experimental guided short edits.** For a small reviewed existing-file task
where a local model struggles to quote exact anchors, explicitly add
`--guided-edit --context 4096 --max-tokens 256` to the reviewed text worklist
run. A compatible profile can supply context/output limits instead. This is
not a default or a provider/model switch. It requires a task no larger than
1024 bytes, context at least 4096 and output limit 1–1024, and current direct
indexed UTF-8 LF owner files of 2+ lines (16 KiB maximum, lines <=512 bytes).
It refuses binary/linked/aliased, CRLF, oversized or unsupported owners and
does not create/delete/rewrite files, infer ownership or run arbitrary model
commands. Use ordinary editing when a task is outside this narrow scope. Guided mode
does not silently drop project guidance: a root AGENTS.md or CLAUDE.md
entry, nonempty scoped .forge/instructions or .forge/skills directory,
or ambiguous guidance path refuses before provider contact. No guidance
file content is read or transmitted by this check; use the ordinary
reviewed worklist for projects needing these instructions. Empty direct
guidance directories are acceptable. This adds a deliberate setup
restriction, not an instruction override.

Forge shows the model one numbered owner card at a time. `VIEW o1 1 END`
selects a visible window; `PATCH v1 3 4 "replacement\n" END` proposes an
exact inclusive visible line range against that one-use card (at most
12 old/new lines and 1024 replacement bytes), and `DONE END` reports model
completion. These are **model replies**, not new terminal commands. The
replacement is literal JSON-string text, including indentation and matching
newline boundary; an ambiguous repeated anchor or whole-file range refuses.
Every edit remains subject to ordinary exact preview, approval, revision
checks and configured verification. One command per original turn, one
generation POST (no retries, separate ordinary startup catalog/health),
complete single-choice text SSE with one data line per complete blank-separated
event and explicit stop and DONE required, no malformed/late/truncated response repair. Each
generation has a separate 300-second deadline; cancellation still wins.
A positive configured tokens-per-minute cap also limits each compact prompt
conservatively (UTF-8 bytes plus output and safety reserve); this is
per-request admission, not minute-wide rate pacing.
A fresh short card and current progress are supplied each turn, not a long
history of invented anchors. No extra model turns or hidden authority,
and a terminal checked receipt without model DONE still exits 1. This
experimental route remains opt-in: the first matched actual local trial
completed 0/2 tasks in each mode; guided copied a literal VIEW example
without making an edit. See the [candidate handoff and exact receipts](docs/NEXT_VERSION_V03.md#independent-guided-qualification-no-coding-benefit-demonstrated).
Ordinary text/native/interactive workflows are unchanged.

If you prefer to write the execution manifest manually, the format below is
schematic: replace each `SHA256` with the exact 64-digit lowercase SHA-256 of
the named file's bytes (e.g. `shasum -a 256 <file>` on macOS), and hash the exact
UTF-8 task text (without a trailing newline). Verify indexes are zero-based
positions in the existing `forge.json` verify array, not commands.

```json
{
  "version": 1,
  "taskSha256": "SHA256",
  "configSha256": "SHA256",
  "protected": [{ "path": "check.mjs", "revision": "SHA256" }],
  "steps": [
    {
      "id": "normalization",
      "goal": "Normalize input",
      "owners": [{ "path": "src/normalize.js", "revision": "SHA256" }],
      "checks": [0]
    },
    {
      "id": "caller",
      "goal": "Update the caller",
      "owners": [{ "path": "src/caller.js", "revision": "SHA256" }],
      "checks": [1]
    }
  ]
}
```

The first slice is deliberately limited to 1–4 ordered steps, 1–3 disjoint
existing source files per step, 1–12 existing unique configured verify commands,
at most 12 declared existing protected files, an 8 KiB manifest, 512 KiB per
tracked file and 1–24 effective execution turns (explicit CLI limit overrides
the selected profile, otherwise default 12). Protect every checker input whose
integrity matters; the manifest and `forge.json` are always protected. Duplicate
keys, unknown fields, traversal, hidden/ignored/missing paths, aliases, links,
ambiguous ownership and stale revisions are refused before contacting the model.
Only exact reviewed owner edits are allowed, in order; model command proposals,
file creation/deletion/moves and other mutations are refused. No automatic source
ownership inference or new commands. The user's original task is still the
semantic requirement; manifest labels are data, not new model instructions.

An actual approved Run commit that changes the owner's reviewed revision records
`edited / awaiting check`. A revert resets progress. A model's DONE, reads,
no-op edits, denials and external file changes are not checked progress. Only the
ordinary authoritative configured verification report, with all of its existing
confirmations on the matching current state, marks steps `checked`. No additional
focused commands run in this mode. Failed/incomplete/stale checks cannot certify
completion, and a green command is evidence only for what it actually tests.
The hashes and approval constraints are not a hostile-code sandbox for arbitrary
checker code or racing filesystem writers.

This first slice is headless workspace only, incompatible with `--no-verify`,
`--isolate`, publication, hooks, extensions, MCP, issue and batch-action options.
It adds no model turns or new verification retry budget. Inspect an interrupted or
finished run with `forge show <session-id>` (historical receipt, not current
verification). `forge resume` refuses these receipts before provider contact;
a fresh reviewed task and fresh hashes are required, never replay old approvals or
silently renew an interrupted run's budget. `--json` / `--stream-json` returns
worklist ownership and observed status. No change to the normal interactive flow.

## 3. How Forge sees a real project

Forge indexes the complete bounded repository instead of stopping at a shallow
200-file listing. Git repositories use tracked plus non-ignored untracked paths;
non-Git directories use a bounded recursive walk. The task starts with a compact
map of top-level areas and important manifests, then the model can navigate with:

```text
LIST packages/api
GLOB **/*.test.ts
GREP RequestHandler
SEARCH exact literal text
RELATED packages/api/src/server.ts
SYMBOL RequestHandler
READ packages/api/src/server.ts:120-220
```

`LIST` is one directory level. Glob and search operate over paths at any depth.
`RELATED` reports a TypeScript/JavaScript file's nearest package root, direct
relative dependencies, inbound dependents, and nearby tests. When a task explicitly names a code-shaped symbol, Forge automatically includes matching declaration, direct caller, syntax-reference, and one-hop dependency files under the normal context budget. Automatic pre-turn semantic analysis is capped at 200 supported source files; larger repositories retain the explicit tools. `SYMBOL` reports exact TypeScript/JavaScript declarations and named members with line/column ranges, export status, and a source revision. Ranged reads make
large source files usable without flooding the model context. Ordinary context
also follows one dependency hop through the same resolver. It excludes
dependency/build/cache directories, common credential
files, `.docs`, and `.meta`; hidden exercise instructions remain opt-in through
`--task-packet`.

The current safety bounds are 50,000 indexed entries, 2 MiB per searched file,
200 regex GREP matches, 100 literal SEARCH matches, and 16,000 characters per
read action. Ranged, clipped, and failed reads do not authorize whole-file
replacement; large files require anchored edits. Relationship and symbol scans consider at
most 10,000 supported TypeScript/JavaScript files and 512 KiB per file. They
resolve relative imports, export-from declarations, `require`, string-literal
dynamic imports, common source extensions, TypeScript `.js` specifiers, and
directory indexes. For TypeScript imports, the same relationship and impact graph and one-hop named task context can follow explicit exact or single-wildcard `paths` mappings in the nearest indexed, non-inherited `tsconfig.json`. It respects bounded simple file/include/exclude scope rules, optional repository-relative `baseUrl`, exact/longest wildcard precedence, and ordered target lists only when earlier candidates are demonstrably absent. Ambiguous, symlinked, ignored, outside-root, directory/package, malformed, or unsupported mappings are omitted rather than guessed. Config inheritance, project references, `moduleSuffixes`, package exports and runtime resolution remain unsupported; this is static evidence rather than a TypeScript project service. Alias scans have additional 64 KiB config, 128 mapping, 8 targets per mapping, 64 specifiers per file and 50,000 exact-probe limits. Symbol lookup uses a pinned TypeScript compiler syntax parser and is exact but not semantic: aliases, inferred types, overload identity, locals, package imports, path aliases, package exports, and language-server references remain planned.

## 4. What it is good at

| task | evidence |
|------|----------|
| implement a function against existing tests | 60.0% on 225-case Polyglot (`bench/POLYGLOT_FULL225.md`) |
| small multi-file edits in an existing repo | **14/14** on the local suite, 0 false successes, 0 damaged |
| find and fix a bug with no file named | included in that 14/14 (`07-cross-file`) |
| refactor with behaviour preserved | included (`09-refactor`) |
| thread a field through several files | included (`15-three-files`) |

This is the sweet spot: **a repo that already exists, with tests that already
exist.** Give it a task at that scale and it is genuinely useful.

## 5. What it is bad at, concretely

**Greenfield projects, unsupervised.** It will build the thing — a from-scratch
CLI project took 14 turns and 62 seconds, correct structure, working commands.
Then it reported success on a suite that failed. It had written two test files
sharing one JSON file, and `node --test` runs files in parallel, so the suite
raced and it won the race once. Full account in `bench/PROJECT_TRIAL.md`.

**Root causes, when a symptom is easier.** Asked to fix that race, it hardened
JSON parsing — a real improvement at the wrong layer — and left 1 run in 6
failing, against a task that said "reliably every time."

**Anything long-horizon or architectural.** Nothing measured here requires
deciding *what* to build. Do not assume it transfers.

## 6. How to actually use it safely

1. **Prefer `--isolate` for headless changes.** It requires the selected path
   to be the Git root and completely clean, including untracked files. The run
   happens in a detached temporary worktree and leaves a patch under
   `.forge/isolated/`. Add `--promote` only when you want a successful verified
   run applied after HEAD, cleanliness, and `git apply --check` are revalidated.
   This protects repository mutations, not the host from repository scripts.
2. **Set `verify` in `forge.json`.** A run with no verification command reports
   that it could not verify rather than pretending — but you get far more from
   a real command.
3. **Review filesystem previews carefully.** Forge supports `DELETE`, `MKDIR`,
   `MOVE`, `COPY`, and `RENAME` for files, directories, binary data, and symlinks.
   Recursive operations revalidate the complete bounded tree before commit and
   retain binary-safe undo data first. Destinations must be absent, and the
   repository root plus `.git`, `.forge`, and `.codex-bridge` are protected.
   First-class tree operations stop above 10,000 entries or 128 MiB; larger or
   specialized work requires an explicitly approved command without structured
   per-entry undo.
4. **Use `--sandbox` on a repository you do not trust.** `--sandbox docker
   --image node:22` (or `podman`) runs the model's commands and the
   verification gate inside a container: only the repository is mounted, at
   `/workspace`, with no network unless you add `--sandbox-network` and none of
   your host's PATH, HOME, or credentials. This is the control that addresses
   repository-controlled build and test scripts, which `--isolate` does not.
   The image must have your toolchain in it; Forge will not guess one. Set it
   permanently with an `execution` block in `forge.json`.
5. **Do not enable unfamiliar hooks.** Forge never auto-runs configured hooks;
   `--hooks` is your explicit consent to execute those repository commands.
6. **Read the diff.** Its self-report is not evidence. The one measured failure
   mode that matters is a confident wrong finish, and the defence is your eyes.
7. **Prefer many small tasks to one large one.** The 14/14 tasks are all
   single-purpose. Nothing suggests a 10-step request behaves as well.
8. **Re-run your tests yourself after it finishes.** Since 2026-08-04 the
   completion gate re-runs a passing suite to confirm it (`bench/PROJECT_TRIAL.md`),
   but your suite is yours.

An anchored text edit normally requires the literal SEARCH to appear exactly
once. In one narrowly evidenced repair, a literal miss with all outer edit
markers carrying the same small ASCII-space prefix may remove that single
wrapper prefix from both bodies. The resulting multi-line SEARCH must match
exactly once at complete LF line boundaries; relative indentation is preserved,
and the actual diff and repair are visible to approval/audit. Raw literal
matches take precedence. Mixed, unindented, CRLF, partial, ambiguous, nested
marker, native and creation/rewrite cases do not use this fallback. This is
not fuzzy matching or an exception to the normal verification gate.

A successful `forge plan` or `forge run --read-only` is an analysis result, not
a verified code change. Its final JSON identifies the selected `mode` and
`verification: {"status":"not-run","reason":"analysis-only mode"}`. Forge does
not demand a mutation or invoke the workspace verifier for a successful analysis;
the normal workspace completion gate still refuses a false DONE that committed
nothing on a project with tests. Explicit optional integrations retain their
documented behavior and require their own opt-in flags.

## 7. A first test run

```sh
cd ~/some/project
git switch -c forge-trial
# commit or stash every tracked and untracked change first

forge run "add <one small, well-specified thing>" --yes --isolate
cat .forge/isolated/*.patch    # inspect the retained patch; checkout unchanged

forge run "add <one small, well-specified thing>" --yes --isolate --promote
git diff                       # read the promoted result
npm test                       # your tests, not its claim

forge undo                     # if you dislike a promoted session
```

Then try interactive `forge` for something exploratory, and use `/context` when
an answer looks like it missed a file — that shows what was in the prompt and
what just missed the budget.

## 8. Reading the numbers honestly

The 42-case screen has **±5 cases of run-to-run variance** on an unchanged
system (observed 28, 27, 23). Treat any single 42-case difference smaller than
that as noise; the 225-case number is the one with a confidence bound on it.

Two interventions have been measured and **rejected**, both of which sounded
obviously good beforehand:

- `--task-packet` (feed the model the spec) — `bench/TASK_PACKET.md`
- raising the turn budget to 18 — same doc

That is the house style: measure, then decide. Plausibility has lost twice.
