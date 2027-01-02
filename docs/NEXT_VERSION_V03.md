# Forge v0.3: trustworthy local coding

Status: development plan, not a published version. Baseline: `ad983a3d6281f7cca21c123fb5e98926ad7ee206` (0.2.2 public alpha). Keep the current CLI, local-first/provider-neutral architecture, permission model, journals and explicit promotion. No default paid service or cloud fallback.

## Integrated candidate handoff

**One consolidated review candidate**, [PR #62](https://github.com/andreglegg/forge/pull/62)
against main, branch `codex/forge-v03-consolidated`. The stacked draft
review history #40–61 is retained; earlier checkpoints below are historical
evidence, not alternative product builds. The package is still 0.2.2;
no main merge, release, npm publish or global install. The verified
published source of the assisted qualification below is #62
`3d3075441586a2ef2fe8a834bc284abf48a95df9`, tree
`0bdaffc4a7deee19090c1257ffa996ee04be34a2`, with all six
[automatic push CI jobs](https://github.com/andreglegg/forge/actions/runs/53112368504)
green on Linux/macOS/Windows Node22/24. The preceding assisted runtime
packet (local `212166d6dadcb08ae6a0efbdcbe5eb729e1395ef`, tree
`39ce3911e0fdd8c4d66be6ce87a881f649641ccd`) passed local check and prepack
(880 tests, five historical skips); the repository-owned 25-case
scripted acceptance and later actual bounded 7B comparison are distinct
evidence below. Use the actual reviewed #62 head when building; this
document does not predict a future remote SHA or CI result.

At historical guided checkpoint [PR #61](https://github.com/andreglegg/forge/pull/61),
exact `40e5b075ebcd0d20db26ba97bd665a4f173500eb`, tree
`52820aa6ef9c14ce9ed2ae67c3da4790f8bfcaa5`, all six
[automatic CI jobs](https://github.com/andreglegg/forge/actions/runs/53103832823)
and local check/prepack (875 + five historical skips) passed, including
15 built CLI controls and 17 recorded wire replays. The actual guided
and 7B comparisons below used that independently installed runtime, not
the later assisted implementation.

The integrated candidate adds a stronger independent persistence grader,
local endpoint onboarding and honest health checks, mode-specific completion,
narrow anchored recovery, durable request history, TypeScript path context,
strict edit integrity, reviewed worklists with offline preparation, a
native capability diagnostic, and bounded final-turn verification evidence.
Guided short edits and terminal assistance are explicitly experimental;
**ordinary text remains the default**. No automatic native/guided/assisted switch, cloud fallback, approval
override, model downloads, extra model turns or fabricated success.
Worklist resume and automatic semantic plan generation remain unsupported.
Deterministic mechanism and platform CI evidence is substantial; independent
actual small-model task completion is still inconsistent. This is a review
candidate, not release-ready.

### Independent installed-package acceptance (#58 historical checkpoint)

At [PR #58](https://github.com/andreglegg/forge/pull/58), exact remote
`a9b3a1635d6fd8502a426e6499b2711c9f563c37`, tree
`e33e3b1dc5a7d8a80f33059bb902527013f5a1d1` (local `8090f7c`),
all six [automatic CI jobs](https://github.com/andreglegg/forge/actions/runs/53095781501)
passed. Local check and prepack each passed 786 tests with five historical skips.

Fresh Git archive of the reviewed exact tree, unrelated disposable Linux
consumer, existing cached lock-integrity dependencies, local package build
and install. Independent prepack passed 786 + five skips. Initial npm pack
failed writing npm's default cache log (retained infrastructure evidence);
explicit writable local cache with successful standalone build and
`npm pack --ignore-scripts` succeeded. Offline consumer install passed with
the locked cached dependency bodies. No remote provider or paid compute.
This establishes an installed Linux consumer with an existing cache,
not an unaided installation on every OS or correctness of every project.

**22 scripted CLI scenarios passed their expected outcomes**: 14 independent
installed regressions and eight installed replays of the reviewed terminal
smoke. They cover explicit local init/catalog, ordinary verified edit,
read-only analysis, offline prepare/validate (zero requests/checks/session),
stale input/restart refusal, explicit two-owner worklist and malformed native
refusal. The fresh independent tank/booking test used two original model-script
turns plus catalog/health requests, both real approved owner commits and actual
configured checks in both confirmation rounds. External grade0, both current
steps checked, no model DONE: CLI exit1, `modelCompleted:false`,
`terminalCheck.confirmed:true`. Partial/failure/reopened/default controls did
not manufacture proof; normal explicit DONE retains its ordinary gate. All
protected inputs unchanged. This is scripted mechanism proof, not new
model inference or evidence that the earlier actual Ministral run performed
those checks.

SHA-256: installed local tarball `645ef7f03741b7dbe5d379e344f3ce056376938116b7126c82da7e098d44fb33`;
consumer lock `5acdca10595a91b55ead05e716cdabb8b251b7ba23c12618773ba2bec4ff7a01`;
independent summary `725dcb739be516355f697072b18ad468fc225874f6dec0f6689107f17063b250`;
individual receipts `57db3daa9a3b81da8ed6973a2eb7c9ce96885300e7b9df8b771f5c157648443f`;
loopback server `19cb0588c734b9629815062e88cf23db9d920f8fc7892d6e9868878127c2240a`;
installed terminal smoke `529f60f44e1ac8e8fa5114d433ea8f5dfa97c3a725f2bf49861d548c5db7357e`.
These identify the retained local evidence, not downloadable npm assets.

### Independent varied-workflow qualification: no full passes

The frozen practical default-text comparison used public baseline `ad983a3d6281f7cca21c123fb5e98926ad7ee206` (tree `6c4f1a2087d4f737da518f335047553c7bf46f34`) and exact nominated #58 runtime `a9b3a1635d6fd8502a426e6499b2711c9f563c37` (tree `e33e3b1dc5a7d8a80f33059bb902527013f5a1d1`), both separately installed local packages. Same pinned Ministral 3B Q4_K_M/llama.cpp CPU runtime and predeclared practical sampling profile: context 4096, cap 256 output, six turns, seed42, temp0, one CPU/batch thread, GPU0, parallel1, 6.5 GiB available-memory prelaunch, 1.5 GiB watchdog floor, 8 GiB disk buffer, 360 s per arm. Order T baseline/candidate, P candidate/baseline, J baseline/candidate. Exactly one attempt each; no paid inference or post-result tuning.

Three fresh synthetic but varied workflow fixtures: T shipping quote in a TypeScript monorepo with alias/shared dependency and rounding/discount invariants; P Python CSV reconciliation with Unicode normalization, aggregation, order and atomic error behavior; J persistent JSON notes CLI with actual independent process invocations, IDs, validation and persistence. Independent external graders and guarded finite safe after-images; known-good/partial/wrong/false-completion scripted proofs on both actual packages were frozen before inference, with separate installed restart control. This is not untrusted real-repository isolation or unrestricted coding: the finite guard can reject a correct unlisted after-image. The Python caller proposal was guard-refused once in each actual arm. The loopback relay and constrained filesystem/commands are not a comprehensive network namespace sandbox.

| Task | Baseline elapsed / turns | Candidate elapsed / turns | External pass; qualified |
| --- | ---: | ---: | --- |
| T | 331.661 s / 6 | 340.069 s / 6 | Neither |
| P | 335.201 s / 6 | 308.383 s / 6 | Neither |
| J | 228.197 s / 5 | 234.190 s / 5 | Neither |

Both source versions **0/3 external code pass and 0/3 qualified**. All six CLI exit1, zero committed edits, zero configured verification children, zero false terminal successes, protected files unchanged, all servers exit0. J state.done:true was a failed terminal state (ok:false), not task completion. Exact aggregate 1777.701 s, 34 streamed turns, 46 total requests including catalog/health; 16 of 17 paired decoded response texts identical. T repeated malformed/combined READ+EDIT, fabricated old code and truncated replacement; P read/proposal loops and wrong or nonexistent anchors; J orphan edit marker blocks, fabricated code and repeated unsupported completion. The observed failures do not justify weaker safety or automatic anchor repair. They also do not negate the separate earlier opt-in reviewed-worklist code-level success; that used different tasks and scope. These are honest failures of this bounded default-text practical profile, not a model ranking, release qualification, or proof of broad improvement. This motivated the explicit guided short-edit comparison recorded below; no changes or actual reruns authorized by this receipt.

SHA-256 aggregate `5dc4761b999242237616948ece0e86a3d291406ba9fec27e944a2ea78ce84bd0`; spec `d6789d64478306371f903dd6fad4cf2eab2d223aeff920e9f7e699ea72d2d459`; proof index `b8eeb81e2ae432761b567ace8ed7e3d85a4fc5987a09b4b686b990c2ddbbd336`; fixtures `6c02fe9a6264582798361774e529136cc5dfc91390f1b4de57f6af41a1549c13`; driver `fb6cdc46cb131b27ba2baf826851eee459558274531e3cc8c214596f1eee727b`; guard `b85aa9a6af7b87fb030cadb5aa7942b1a6783f8ca539b8cefe3f2410a9285783`; launch `4c333ceb5295a6d6470d6958090bc5d1647efff33de55f26edf820eae3f77825`; grader launcher `086860198ca503f77c6b3c76560a03950b867a78ff2fc57d4f26ffb5f48a5aba`. All 298 files in actual aggregate independently hash-checked. Installed artifacts:

- B tarball `efd793150c761dd06d1876f7db1534931f8990b8f158f29fec7a6bc9511df085`; consumer lock `706776488fe5cde73e8592b7c8cc43d081450886bcb575bfb1091e018df503ca`.
- C tarball `645ef7f03741b7dbe5d379e344f3ce056376938116b7126c82da7e098d44fb33`; consumer lock `5acdca10595a91b55ead05e716cdabb8b251b7ba23c12618773ba2bec4ff7a01`.

Actual per-arm summary/wire identities:

- T B: summary `d5bf7a668342cff8ce149b69052458fcb876577e1a6dd03f7b5aa7f48c3d72b0`; wire `5f35f7b03c6878f5e5c3b85b140d3797d151b4fe6567fae29d5017daebbdcc2f`.
- T C: summary `b73f0182c73e3e687545f29a4c70efd84c65ef0a6221cf9e5d6c5e01930986d2`; wire `49a5da8c296a67479eb71c3b04895b4767e0d54c4a273050324eda63632984e8`.
- P C: summary `d8066f84cfcd4c3d92a714392030f51df273bd6eac1dcf149fc3a7d1f8890b7f`; wire `57e382bb4e0d13c4c7eb7b2975f39f77e1cbbec942eaf682976782428d785fd0`.
- P B: summary `227003231caaa986c34168a88f8a5eec4ec141faa95a7b238bd795580252810f`; wire `1c7a3ab036de37be4b99cb4e1f9a565fe77c06b012b967c5213dcb8f408f6db0`.
- J B: summary `a5177de6ee8ef24975e81b1ba4434bc528232650e68300aa6bc4afd6c417025f`; wire `aef8ad74320c7ba547fa2618c2b619dcaf9c267c9f2999a78488fc92c3e48f9d`.
- J C: summary `5ea2947b4285386cf9a4f06badb1ce0947a8c65da1ef5c9fc6e2975a907cb8c1`; wire `a7e9c24f6d87413024f3ee61643feb82138fad451e91bb6b5d2983b757d2ad3f`.

### Independent guided qualification: no coding benefit demonstrated

On exact #61, one installed package was used for both ordinary reviewed
worklist (O) and explicit guided (G). Two fresh synthetic fixtures:
A single-owner tag normalization (including JavaScript lowercase and encounter-order constraints)
and B two-owner pure HTTP-retry policy (integer status/attempt rules).
Both modes received identical task, reviewed owner/check hints and finite
guard. Known-good and negative installed controls preceded inference.
Same pinned Ministral 3B Q4_K_M (SHA `9ed150d4367e68df0ac8e1540f6ddc65b42d0ee26378329d1ecbca60f93fc5f8`)
and llama.cpp b13876 CPU runtime (archive SHA
`c6d9e1fc078b2e0de8321f014c93356b2495ccc4522482e255e5f45b161c4fe5`),
4096 context, 256 output, six turns, seed42, temperature0, one CPU/batch
thread, GPU0, parallel1. One predeclared attempt each, order A-O/A-G/B-G/B-O,
no retry, no paid inference.

| Task/mode | Elapsed | Prompt tokens across six streamed turns | External grade / Forge exit |
| --- | ---: | ---: | --- |
| A ordinary | 246.575 s | 9,214 | 1 / 1 |
| A guided | 78.852 s | 2,132 | 1 / 1 |
| B guided | 64.448 s | 1,994 | 1 / 1 |
| B ordinary | 252.511 s | 10,439 | 1 / 1 |

Both modes **0/2 independent passes and 0/2 qualified completions**. All
four arms made no committed edits, ran no configured checker, reported no
false success, preserved protected inputs and ended with server exit0.
24 streamed turns, 32 total requests including health/catalog, 23 stop
and one length finish, 642.387 seconds aggregate measured wall time.
Guided repeated the literal illustrated `VIEW o1 1 END` on 12/12 turns,
never PATCH; existing repeated-action refusal held. Ordinary A repeatedly
combined read and edit before seeing the actual source. Ordinary B had
two guard-denied proposals accepting 429–599 including incorrect 430–499,
as well as fabricated anchors and read/edit ordering failures. The finite
after-image guard can reject an unlisted valid edit; these two actual
denials were demonstrably wrong. The compact prompts consumed fewer
observed prompt tokens (4,126 vs 19,653) and guided arms took 143.300 s
vs 499.087 s ordinary (~3.48x lower elapsed), but both failed to edit.
This is **not** faster successful coding, a causal explanation of the
literal-copy behavior, model ranking or release qualification. Keep guided
experimental and opt-in; no repeated trial or prompt tuning on these tasks.

Evidence SHA-256: installed tarball
`d879af6a11b5e82ac40b052f18b68fc5e4e85341971ef5b626be4548242e42e4`,
consumer lock `f926d99847b646883acc50e296c14be31db18a3b4c0128d12d11ad3b4905b604`,
frozen spec `28a8579a25d85c9bba6b30f79bbd9eaaba26913e7c6494e2d161678255d80ccc`,
proof index `9ae16047cbeb809c9def1e258262a8b40e345220e1c89f2b56c4af06f7de0e5f`,
aggregate actual receipt `1b8995847c77ec01ead517a1484f2924ae0595cbc5321ce922359f468a101734`
with all 205 indexed evidence files independently hash-checked. Per-arm
summary hashes: A-O `fb26438856eb569085fc3795c47b011c9a5900c03d2fd33bdfa57463f07aa2ff`;
A-G `0ae29ce4e610ff2acce15164f05591c205fe8db73245edfaa2d7d1a9cb926b72`;
B-G `b9a44ae7316accb1963822348b7b237ed0709ca9f0867103b408918c3cbb96b2`;
B-O `e18570def20d4d65e75aa15e419e5205844ac910c1374a48f8fce0255204b6e8`.
These identify retained evidence, not downloadable npm artifacts.

### Independent 7B default-text qualification: no full passes

The next predeclared comparison tested Qwen2.5-Coder-7B-Instruct Q4_K_M
(revision `13fb94bfda8c8cf22497dc57b78f391a9acb426a`, weights SHA-256
`509287f78cb4d4cf6b3843734733b914b2c158e43e22a7f4bf5e963800894d3c`).
Same pinned llama.cpp b13876/6ea86e841 CPU runtime (archive SHA
`c6d9e1fc078b2e0de8321f014c93356b2495ccc4522482e255e5f45b161c4fe5`),
context4096, max384 output, six turns, seed42, temperature0, top_k40,
top_p0.95, min_p0.05, presence0, one CPU/batch thread, GPU0, parallel1.
Per-arm wall cap1200s, available memory prelaunch7,000,000 KiB, floor
1,572,864 KiB, disk buffer8GiB. Exact installed public baseline B
`ad983a3d6281f7cca21c123fb5e98926ad7ee206` versus candidate C
`40e5b075ebcd0d20db26ba97bd665a4f173500eb` (same runtime as consolidated
draft #62); both used default text with the same task/profile/checks,
no worklist, guided mode, extra owner hints, metered inference or retries.

Three fresh independent synthetic tasks: X TypeScript event sorting and
pagination without input mutation; Y Python half-open booking overlap
and existing validation/error contract; Z persistent Python SQLite
queue register/finish with parameterized SQL and separate CLI processes.
Known-good, partial, wrong and false-completion controls were frozen
before inference; approved finite after-images and protected inputs
restrict source/command effects. Finite approval can refuse unknown
valid alternatives; no valid alternative was identified in actual
responses. This is not a general arbitrary-code isolation guarantee.
Serial order X B/C, Y C/B, Z B/C.

| Task | Baseline elapsed / streamed turns | Candidate elapsed / streamed turns | Independent pass; qualified |
| --- | ---: | ---: | --- |
| X | 244.957 s / 5 | 241.647 s / 5 | Neither |
| Y | 124.015 s / 6 | 124.045 s / 6 | Neither |
| Z | 283.008 s / 5 | 283.721 s / 5 | Neither |

Both **0/3 independent code passes and 0/3 qualified completions**.
All six returned CLI1, no committed edits, no configured verification,
no false success, unchanged protected inputs; all servers exited0.
32 streamed turns, 44 total requests including startup health/catalog,
all32 explicit stop finishes; aggregate measured elapsed1301.392s.
All 16 paired decoded response texts were identical. X incurred two
finite-guard denials per arm for demonstrably incorrect feed after-images
and an anchor miss. Y alternated reads and malformed/no-action edits
with the wrong required preserved error text; no finite-guard denial.
Z proposed an ambiguous anchor, then repeated nonexistent anchors
and unsupported DONE, correctly refusing completion. These are bounded
matched failures of this profile, not a universal model ranking or new
release qualification. Faster or identical failure is not a coding win.

SHA-256: frozen spec
`a0830d39d3b3862415eb0cbbaa65e2cd972d0beac40d7352daafb77565999f6f`,
proof index `1861eae3a7d9c02fe5866a497cb47442f9ac177471640f5efdb299cd20589a29`,
aggregate actual receipt `6beb32d27a5dcca4f68681a3f1af639d2b5929661800cd644527be08fcc18346`
(all 284 indexed actual files independently hash-checked). Installed
baseline tarball `efd793150c761dd06d1876f7db1534931f8990b8f158f29fec7a6bc9511df085`
and candidate tarball `d879af6a11b5e82ac40b052f18b68fc5e4e85341971ef5b626be4548242e42e4`.
Actual arm summary/wire hashes:

- X B: `834d18f1292d00c45ed1ac653473f10477a92f01b24d0e7a9aaa6a9bf5f1a658` / `0b48e762df489d4246aa89236f36358896b0e537ee74b37bf78e9a37b6af8564`.
- X C: `accb2ece1b7fec9499e7977249e6ae6dc7d6d76d0e1fb83350cf0882374940f2` / `76e53af263c57497c0f212a4980bec7bfa57e7ab6a3a3d88528f422af8f8fe19`.
- Y C: `0d9bdc6619c5e2f6380e21d0e8b21110541c2d743a9a3b9a7bfa2088d5cba1ff` / `38bd57a8075fcd3dcdc5b17bccdc399834e5a70bdd2bf3cce357595cc41558af`.
- Y B: `6f5cd3fea43f65181adf67efa3ef115e2655318934c4ba8249366127f8f4e029` / `062dd36ef289ccc2e7af0cc1da972f9461285c74490303916602daf15c6b3111`.
- Z B: `f3050fc35ccad31857996535e12167148bc5641545ad278fdb1413b552975a43` / `e9194dab9a23575aba678a62aa6dc2bbc5645357271ed8115f361b1ac21a76cc`.
- Z C: `5201dd1ccc69180f2f50ba5975c7c11c0b3b75bc6c6675af3d0780029b6b6900` / `7abdeba285eef8aa992f95de9fa4d73bca70da1341e7ef12a6aa59d548ef2c0b`.

### Try the source-pinned candidate without replacing stable Forge

Use Node >=22.12 (Node22/24 CI), Git and an already running local
OpenAI-compatible endpoint. Build in a separate directory; the global
package is untouched. This POSIX example expects a populated cache.
If offline dependency resolution fails, stop or obtain ordinary dependencies
from their verified lock; no paid model service is required.

```sh
set -eu
printf 'Paste the reviewed full head SHA from PR #62: '
IFS= read -r reviewed_head
case "$reviewed_head" in ''|*[!0-9a-f]*) exit 2;; esac
test "${#reviewed_head}" -eq 40
work=$(mktemp -d)
git clone --single-branch --branch codex/forge-v03-consolidated \
  https://github.com/andreglegg/forge.git "$work/source"
cd "$work/source"
git checkout --detach "$reviewed_head"
test "$(git rev-parse HEAD)" = "$reviewed_head"
git rev-parse HEAD 'HEAD^{tree}'   # record the exact source identity
npm ci --offline --no-audit --no-fund
npm run check
npm run build
candidate="$work/source/bin/forge"
export FORGE_AUTO_UPDATE=0
node "$candidate" --version
```

Keep the same terminal, move into a disposable project copy and use your
actual loopback URL/model ID. Use the candidate executable rather than
the global `forge`. For a fresh project only:

```sh
node "$candidate" init --url http://127.0.0.1:11434/v1
node "$candidate" doctor --catalog-only
node "$candidate" doctor
node "$candidate"
```

Catalog-only does not generate; ordinary doctor does. Explicit
`doctor --native-probe` separately tests native wire capability without
executing a tool; remote metered endpoints can charge. Keep text mode unless
you explicitly select another. Start with a small bounded task and inspect
diffs and actual configured checks, not just model DONE.

For known multi-file ownership, the optional reviewed worklist requires
indexed direct owner/checker files, existing explicit verify commands in
`forge.json`, and a user-reviewed JSON draft. See the [draft example and
offline preparation](../USING_FORGE.md#optional-reviewed-worklist-experimental).
Use the same task text each time:

```sh
node "$candidate" worklist prepare "your exact task" --draft worklist-draft.json --out reviewed.json
node "$candidate" worklist validate "your exact task" --manifest reviewed.json
node "$candidate" run "your exact task" --worklist reviewed.json --max-turns 12
```

Preparation/validation do not execute or approve anything. Worklist
adds scope constraints; normal approvals and actual configured verification
remain required. If the last original turn edits every owner, a narrowly
eligible terminal check may confirm the current state without model DONE.
This still exits 1, `ok:false`, `state.done:false`; a checked receipt is
evidence only for the configured checks, not a completed model task.
Do not resume worklist execution or reuse stale manifests. For ordinary
requests, [request history](../USING_FORGE.md) does not replay past actions
or approvals. Never grant a test harness private data or untrusted
host-wide command authority.

To experiment with guided mode on a **fresh** equivalent disposable snapshot,
prepare a fresh manifest and add `--guided-edit --context 4096 --max-tokens 256`
to the worklist run. It only handles bounded existing UTF-8 LF owners;
no root AGENTS/CLAUDE or nonempty scoped instruction/skill directories.
It is not a general editing route and did not pass either actual task above.
Use [Using Forge](../USING_FORGE.md) for its exact constraints and model
requirements, not as a recommendation to replace normal text editing.

### Readiness and next substantial qualification

- The pinned Qwen2.5-Coder 7B passed one matched narrow parser-repair task
  after the fix; broader cart/article tasks failed and its reviewed
  worklist percentage task completed only one owner. Its separate native
  capability diagnostic was negative.
- At #54, Ministral 3B passed 1/2 text tasks and Qwen3 4B 0/2; each separately
  demonstrated a native synthetic call. A held-out Ministral calendar pair
  made one correct helper edit in both modes but both whole tasks failed.
  A different reviewed worklist pair made both correct owner edits
  (1/1 independent code pass vs 0/1 default) but remained incomplete with
  Forge's configured checks unrun. #58 last-turn verification is a
  scripted mechanism proof, not a rerun of that task.
- The #58 varied default-text comparison above was 0/3 in each arm;
  the #61 guided comparison was 0/2 in each arm. Keep these denominators
  separate. No reliable general autonomous multi-file coding or release
  claim. Earlier source-specific receipts remain below.

The #61 fresh 7B default-text comparison was also 0/3 per arm. No-cost
local execution and safe failure are demonstrated, but autonomous coding
reliability on these small-model profiles is not. Keep a single candidate
and avoid another prompt tweak or repeat of the failed suite.

Next possible human-participation experiment (proposal only; the
scripted terminal-operator comparison below is separate): test a
human-assisted local workflow with the existing ordinary text/interactive or reviewed-worklist
modes on a new frozen set of two or three independently graded practical
tasks. Use a separate denominator from unattended coding. Predeclare the
model/profile, tasks, time/turn budgets, exact checks, guard and intervention
limits (for example, at most two explicit human corrections per task).
Measure ownership/check setup time, number of human corrections and approval
decisions separately, model turns/requests, elapsed, exact changes,
configured + independent success, partials, safe failure and protected
damage; do not silently provide a solution or renew an exhausted budget.
If comparing modes or runtimes, provide matched ownership hints and
assistance under the same predeclared rules, not one-sided extra context.
A completed human-assisted task is not autonomous completion. No new
runtime change or experiment authorized here; review exact design first.
Confirm hostile-code isolation before untrusted real-project execution;
fresh actual Mac/Windows installed consumer acceptance, worklist resume,
semantic planning and broader provider support remain open. No paid
compute or hidden fallback.

**Candidate handoff:** stop adding runtime features for now. The final
human reviewed-run summary separates checked, pending and incomplete
work, without changing machine receipts, permissions or exit codes.
Keep one source-pinned review candidate and use the quickstart above.
Remaining release gates are an exact installed-package acceptance
on target platforms (including a real interactive Mac terminal and a
chosen local endpoint), safe execution isolation for untrusted projects,
and a newly predeclared user-assisted workflow with independent
behavior tests and measured human intervention. Existing deterministic
evidence is not a substitute for those gates. No new autonomous coding
claim, release, or model run follows from this handoff.

### Experimental terminal assistance (offline mechanism)

An explicitly selected `--assist` reviewed worklist can accept a bounded
terminal-user clarification only between original turns, with a separate
phase-token prompt for each edit approval. One Run/session, immutable
original turn and monotonic wall admission budget (including pauses and
configured checks), two notes maximum, no new mutation/check authority
or resumed execution. The note must be successfully appended to the
local journal before dispatch of the next original attempt (not a
power-loss guarantee); strict transport, currentness, cancellation and
context/throughput admission refuse rather than silently retry or
drop it. See [Using Forge](../USING_FORGE.md#optional-reviewed-worklist-experimental)
for exact setup and constraints. Journal event contract 1.4 adds an
assisted audit event; the serve request vocabulary is unchanged.
The original 22 built-CLI scripted terminal controls are retained. The
repository-owned optional [POSIX PTY smoke](../scripts/assisted-pty-smoke.py)
now reproduces them and adds three positive controls: no-note assisted
and ordinary reviewed text worklist (distinct existing scoped `--yes`
approval surface, no assisted audit) each passed the two-owner independent
grader with two generations plus startup catalog/health, both exact edits,
and both configured checker confirmations; a small **4096-context**
one-owner assisted task passed with one generation plus startup, one human
approval, two configured checks and independent grade0. Its actual
serialized messages occupied 2,541 UTF-8 bytes; 384 output tokens and the
512-byte safety reserve fit the conservative 4,096 bound (3,437 total).
The two-owner correction cases used context 16,384 and actual message
sizes 2,862 / 3,691 / 4,237 bytes. The small 4,096 example is admission
and mechanism proof, not a claim that larger assisted tasks fit that
window.

**25 scripted controls passed**, 30 streamed generation requests and
72 total loopback requests; neither actual model inference nor external
service traffic. Two successful two-owner correction arms each used
three generation requests, two startup requests, one exact user-role
note already appended to the journal before its next request, two
individual human approvals, two checker confirmation rounds and
independent grade0. A last-turn two-owner arm with no DONE remained
grade0/CLI1 with confirmed checks; cancellation during a checker also
stayed incomplete despite independently correct source edits. Negative
controls cover unsupported flags, non-TTY, low throughput, wrong phase
and owner, exhausted notes, timeout, EOF, cancellation during pause,
approval and generation, stale pause/approval, journal failure,
rate limiting without retry, and explicit denial. Fresh-process
show/continue checks refused worklist execution resume; a journal
with the terminal receipt removed no longer reported success despite
a provisional model DONE and historical green checks. Human approval
counts match only requested/resolved terminal decisions, not automatic
read decisions. The ordinary control has no assisted audit. No actual
model trial, broader workflow reliability, or evidence of success on
a real user project; do not interpret assisted completion as autonomy.

Reproduce locally (Python 3 stdlib, Linux/POSIX PTY, not an all-platform
CI prerequisite):

```sh
npm run build
smoke=$(mktemp -d)
python3 -I scripts/assisted-pty-smoke.py --out "$smoke/receipts"
```

The script creates disposable projects, homes and temporary directories,
uses a sanitized subprocess environment, binds only a numeric loopback
scripted endpoint, and preserves just the explicitly new receipt folder.
No inherited provider credentials, overrides, proxies, traces or updater.
The script also refuses disabled Python assertions before creating output.
SHA-256 of repository-owned driver
`c11a2b9a456ec43ef1068060df7a3c4fae17019e8259078c02b645768905b4ce`,
aggregate receipt
`b3f4691134d180652d2854d26dea45e164c28b46624e668e6905266b120a7392`.
The earlier scratch-only 22-case driver and aggregate remain historical
evidence (`8e10e9bd98dbcb586211ad78df65378da9cfc81d94fc1ad3af8913f8330fde19`
and `6ec882be3d4d56980d114def9c98758d59ba57a6e809e58602984fde9f78deee`).

### Independent terminal-assistance qualification: one matched pass, one unmatched failure

Both arms use the **same installed exact #62** assisted runtime
`3d3075441586a2ef2fe8a834bc284abf48a95df9` / tree
`0bdaffc4a7deee19090c1257ffa996ee04be34a2` and the same reviewed
worklists. A scripted operator simulation explicitly approved/denied
finite reviewed visible after-images; control C always continued,
A could provide at most two distinct neutral cue categories based
on public journal outcomes. Neither arm is a human study or unattended
autonomy benchmark. No hidden solution or extra turn authority.

Pinned Qwen2.5-Coder-7B-Instruct Q4_K_M revision
`13fb94bfda8c8cf22497dc57b78f391a9acb426a`, weights SHA-256
`509287f78cb4d4cf6b3843734733b914b2c158e43e22a7f4bf5e963800894d3c`,
llama.cpp b13876/6ea86e841 archive SHA
`c6d9e1fc078b2e0de8321f014c93356b2495ccc4522482e255e5f45b161c4fe5`.
Seed42, temperature0, top_k40, top_p0.95, min_p0.05, presence0,
one CPU/batch thread, GPU0, parallel1, context12,288, max384 output,
six turns, max2 notes, inner wall1,180s, outer1,200s, startup memory
7,200,000 KiB, watchdog floor1,572,864 KiB, disk buffer8GiB.
The original 8,192-context offline long K stress stopped safely before
the sixth request after five attempts/two notes; retained failed
preflight evidence. One revised 12,288 static matrix was approved and
frozen before any actual task-generation requests. Scripted known-good,
partial, false-DONE, stale, denial, wrong-owner, timeout and accepted-note
controls plus independent graders and finite guards preceded inference.
Unknown valid after-images can be refused; finite guards also permit
some demonstrably wrong safe code. No general hostile-code safety claim.

Tasks K: JavaScript preference precedence in one reviewed owner;
R: Python preference migration/update across two reviewed owners with
independent fresh-process persistence checks. Frozen serial order K C,
K A, R A, R C. Only three of four arms actually ran.

| Task / arm | Streams / notes / approvals | Elapsed | Independent / Forge exit |
| --- | ---: | ---: | --- |
| K C continue | 2 / 0 / 1 | 173.477s | PASS / 0, qualified |
| K A cues | 3 / 2 / 1 | 190.777s | PASS / 0, qualified |
| R A cues | 4 / 2 / 0 | 396.808s | FAIL / 1, incomplete |
| R C continue | UNRUN | — | No comparison |

K both applied the **same exact owner bytes**, SHA-256
`bdd9d9f742b857a1d1ea9fc231c4fc689eea5597ca5435c3f10bb73c8a893479`,
ran the configured command twice and independently passed. First decoded
response was identical. Assisted consumed one extra attempt and 17.3005s
longer in this pair; no measured completion benefit. R A made four
invalid schema.py anchor proposals, no edits, approvals or configured
checks. After two neutral cues the strict serialized prompt admission
refused the fifth generation before any additional request, not a model
context truncation. Per the frozen stop rule R C remained unrun; do not
compare R, rerun or retune. All three actual protected inputs unchanged,
zero guard denials, no false success, server exits0, no paid service.
Aggregate 9 generation streams, 15 requests including catalog and
health, 761.062s measured elapsed across three arms.

| Actual arm | Serialized message bytes (each dispatched generation) | Actual prompt tokens |
| --- | --- | --- |
| K C | 4,542 / 4,963 | 1,257 / 1,335 |
| K A | 4,542 / 5,239 / 6,186 | 1,257 / 1,380 / 1,561 |
| R A | 4,811 / 6,644 / 8,333 / 9,875 | 1,190 / 1,600 / 1,981 / 2,334 |

The unchanged conservative byte ceiling was 11,392 (12,288 - 384 -
512 reserve). Read-only reconstruction using the identical decoded
attempt-3/4 assistant and failure observation pairs yields a would-be
fifth candidate of 10,793 content characters and 11,417 serialized bytes,
25 bytes beyond the ceiling. It is **not an actual fifth prompt** or
inference result. Existing general compaction counts content characters;
its report is null on that candidate, and exact byte admission refuses.
The subsequent offline implementation is a narrow assisted-only
overflow fallback. It can omit an older whole exact duplicate of a
consecutive typed anchor-miss pair on the same current reviewed owner
revision, with no intervening read/approval/mutation/check or mixed
failure. Exact raw result equality is required as well as the rendered
assistant/observation pair. It retains original setup, latest failure,
all notes and other observations, complete journal/trace, loop guards
and the unchanged admission/turn/time budgets. Audit is appended before
the original attempt is dispatched; failed append, cancellation or
stale state prevents dispatch. Ordinary successful admission is
unchanged. No retry or additional authority is introduced.

SHA-256 frozen spec `65ceed16ec88e6b7555f4aecf1af04e6de0cc38488c2e31b1be82d6ec3ad121d`,
proof index `65edcbc0748a8de13bead8f6fc5333189c56861ddb8eaed221e0c3ca262ed804`,
installed local tarball `70a9775c6bcfbca4a4a3b82a4dda19a98f56a97322ac2924294113b0308b5714`,
consumer lock `706574379963df1502142d81305ae69ec9654e59026056b15aab94a1dbc5fca5`,
aggregate actual receipt `19237ad81efc1b1a88c04e0c8da0785d5c2444b43c6842c24ac5dc7bf7bd9c57`
(all 118 indexed actual evidence files independently hash-checked);
retained frozen pre-inference backup index
`325931ebd56e889f5ff53809a88d731489a3affb1e575add449b31103c13b893`
(1,222 indexed members); distinct actual backup index
`23c5d02c2cb040f9f326aef0767e806a5725924fe0a4793c806d2ff2e3dd34a7`
(all 123 member hashes independently verified). Actual summary/terminal
receipt hashes:

- K C: `4249ec27d4cdb5ddd1d8154a4f33a04d774f76c545a1a80e50af4556938a11ba` / `9d5294c2ca9092d97f3c18bb0b212c47c792135392e703e0371a9f2433c49a2f`.
- K A: `947e3256a5ce522d0dba69f80565851e1e2982472a5d35ec9a2f3ee4c83021d2` / `444a3ce9c269d69966ed1f3fda77c825db57e5d1bf1b3e98b511aecea3fc870b`.
- R A: `c0d1a414f285c5f170e946a34ffdccad5d0ca8205638d6f1b0ed115b5bb237a1` / `548b05637f93e072daecbf0b736f5b1ca8ef40755039f82c7661dd203bc0b752`.

These identify retained synthetic receipts, not publicly downloadable
model artifacts. One completed matched task and one unmatched safe
failure are neither evidence of autonomous improvement nor general
reliability or release readiness. No causal claim about notes, context,
prompt examples or model quality from this small incomplete suite.

### Offline assisted admission fallback

The repository-owned [POSIX replay](../scripts/assisted-context-replay.py)
uses the built CLI, a scripted local loopback, exact frozen decoded R
responses and notes, and disposable synthetic files. Original R
checkers are replaced by tripwires, never invoked in that replay.
The first four request message byte counts and hashes matched the
actual receipt on the Cloud interpreter path (portable replay records
normalized hashes if that path differs). The would-be fifth was reduced
from 11,417 to 10,075 bytes at the same 11,392 ceiling, retaining attempt
4 and omitting only its duplicate attempt 3. The original scripted bad
anchor remained refused; the sixth admitted original attempt also
failed safely. No edits, approvals or checks; CLI 1. **The actual R
run never sent a fifth request.** This is admission mechanism evidence,
not coding benefit or a changed historical grade.

Two distinct scripted held-out owner edits and both configured checks
passed independently (CLI 0) under the same 10,004-byte ceiling with
either the context cap or the configured throughput cap. Exactly one
duplicate was omitted (10,215 to 8,640 bytes); unique history retained.
A near-duplicate unequal assistant response refused instead. Separate
historical journal-failure, stale and cancellation controls dispatched
no fifth request. All seven cases passed, 31 scripted generation requests
and 45 total loopback requests including startup; the original 25-case
PTY regression also passed. No actual model call occurred.

SHA-256 replay driver
`a798b8c6710d82313c68ee0348c1a86dfe1bc69a67a04f5e641cac5bd4a30c20`,
frozen synthetic fixture
`9d6c7c873217dc218f51cb5e47a38e968356c00bb29400b4d79ebdecf6dbbcd9`,
aggregate replay receipt
`5b0b2e8552eee9d88acee5236e62a96fb97a077a2d00dab3584fecc404f1825a`,
aggregate original PTY regression
`3ac6f941f19493d063af66339c113dcba831aa5f1e2f9701df72d21159cd0fe2`.
See [offline commands](../USING_FORGE.md) in the assisted terminal
section of the user guide. No default-mode change or new qualification
claim follows from these receipts.

## Product outcome

A developer with a small local model can install Forge, choose a working local endpoint, give a bounded real-project task, see the plan and justified edits, recover from failures or restart, and receive either independently verified changes or an honest explanation of why the work is incomplete. Prior work already ships indexing, static relationships, symbol/caller lookup for TypeScript/JS, focused tests, bounded verification retries, isolated worktrees, Docker/Podman, MCP and stdio client support. Do not reinvent those mechanisms.

## Evidence, not feature volume

- Historical 30B project trials succeeded on 14 existing-repo tasks but hit false-green generated tests and missed a flaky root cause. The previous greenfield judge accepted an in-memory-only store because all calls were made inside one process. Fix the measurement before optimizing the model.
- Historical Qwen3.5 9B Polyglot baseline: 74/225; earlier paired hosted runs scored 81/225 and 66/225. These aren't fresh results; score spread means a single improvement is not evidence. Reuse matched tasks, model identity, seed/config, harness fingerprint and actual independent verifier results. Keep historical receipts unchanged.
- `bench/traces/` and scripted loopback HTTP providers let us regress the harness at zero inference cost. Replay conversion is not model coding capability. Missing tool telemetry is unknown, never zero.
- A bounded CPU smoke on the baseline used local llama.cpp with Qwen2.5-Coder-0.5B Q4 and achieved about 27–29 tokens/s. A tiny edit task took 6.8s/two model turns; the model attempted DONE twice without an edit, Forge correctly returned `ok=false`, and independent grading failed. This is evidence of a working free loopback path and honest refusal, not qualification of 7–9B models or aggregate model quality. Preserve that exact two-reply trace as a workspace negative control. Its no-commit check also exposed a separate headless/interactive bug: successful read-only and plan-mode analysis on tested repositories was wrongly rejected for making no change. Scope the mutation gate to workspace mode, keep verifier/approval semantics intact, and report analysis as unverified code-wise.

- A matched 7B Q4 CPU pilot on the reviewed evaluation slice (`3cd4a20`) completed four model turns in 161.769 seconds, zero committed, independent verifier failed. The first reply proposed the correct subtract function but wrapped all three edit markers and body in two extra spaces; exact SEARCH failed twice. A later unindented-marker reply proposed replacing `add` rather than adding `subtract`. Preserve this evidence unchanged. The narrow offline mechanism accepts only an explicitly framed text edit after a literal miss and a unique full-line match; literal matches take precedence, uncertain/ambiguous edits remain refused. The replay proves the exact first recorded reply is now executable and independently verified; it is not evidence of improved aggregate model capability. The separate bounded matched live run succeeded in one turn/one approved action (73.719 s), compared with four turns/three rejected actions (161.769 s) in the baseline. Its first raw reply was byte-identical, and the unchanged trusted verifier and independent grader passed. Only the intended four lines in `src/math.js` changed; protected files remained identical. This is one observed task and a specific parser fix, not an aggregate score or claim about general coding ability.

  Reproduction identities: baseline `3cd4a20a1fee9dd1f5b343efb3331fd1e47345e1`, candidate `362572f45bd9d5bdbfd80bf8d0ca9d7efc7c98c9` (draft #43). Model `Qwen/Qwen2.5-Coder-7B-Instruct-GGUF` revision `13fb94bfda8c8cf22497dc57b78f391a9acb426a`, Q4_K_M SHA-256 `509287f78cb4d4cf6b3843734733b914b2c158e43e22a7f4bf5e963800894d3c`; llama.cpp b13876 build `6ea86e841`, Ubuntu CPU asset SHA-256 `c6d9e1fc078b2e0de8321f014c93356b2495ccc4522482e255e5f45b161c4fe5`. CPU 1 thread, context 4096, seed 42, temperature 0, max 192 output tokens, four-turn bound. Baseline trace SHA-256 `ab3755e591e319a0580132ff480b27891b1729bcb449409866d02712483dd9a1`, candidate trace `28d68ede9443f70508370adb63e21bb16d287eaf234c2490fbc021ce5cae1bf7`, shared first raw reply SHA-256 `b8383da18fb2f23668bbd21470bfc0a722d1fe6c7a9247dc12d226937a232029`. The baseline trace remains in `tests/fixtures/qwen25-7b-marker-indent.jsonl`.

- A real interactive subprocess on the marker-repair baseline (`362572f`) received two distinct requests, but persisted only one journal (the second request) while appending both turns to a shared trace. This lost the first request and could pair later observations with the wrong turn on resume. Fix the per-request journal/trace identity, preserve existing legacy files, and resume from bounded durable historical facts rather than replaying raw traces or approvals. The real subprocess tests kill at a pending approval, restart, require a fresh approval, verify the one intended commit, and reopen read-only without duplicating mutations or verification. A recorded completion followed by interrupted verification is not a verified success.

- The existing dependency/context resolver missed a monorepo TypeScript `paths` alias from `packages/app/src/cart.ts` to `packages/shared/src/rate.ts`. A disposable two-package project with an independent failing compiler assertion on the total and a deterministic local scripted provider failed on the old built CLI (`9524fede`): no exact alias source context, two completion attempts, zero edits and compiler still failing. The narrow shared resolver now supplies that unique indexed file, inbound/impact closure and the dependent test, preserving the original relative-module behavior. The user task changes the shared rate only, not the cart, test, local decoy or verifier, and passes independent compilation. This is deterministic harness evidence, not model accuracy. Unsupported mappings (inheritance/references, module suffixes, ambiguous, non-file, unindexed, unsafe or directory/package targets) stay unresolved; semantic CALLERS/package resolution are separate future slices.

## Ordered delivery slices

| Slice | Acceptance evidence |
| --- | --- |
| 0. Trusted measurement (implemented; offline controls pass) | Benchmark greenfield store judged beyond candidate workspace: fresh-process reopen, distinct stable ids, persisted task text and completion, failed/deleted state rejection, repeated real tests, missing judge error, score identity includes trusted judge bytes. Existing legacy suite tasks retain their old contracts. |
| 1. Local model setup (implemented; installed-package smoke passes) | `doctor`/profiles reports endpoint, advertised model/context, timeout and actionable correction without paid fallback. Add local offline rehearsal of first project using scripted providers; test genuine first-run, connection failure, wrong model, rejected tool output and successful verified edit. |
| 2. Real-project reliability (specific fixes implemented; multi-file actual model gate still open) | Select existing small TypeScript/JS monorepo, Python project and greenfield fixture cases; add independent invariant/guard and adversarial controls. Fix biggest reproducible failure classes via typed mechanisms (bounded reads, exact edit/revision, safe retry and focused verification). One coherent change per tested PR; no indiscriminate prompt/turn expansion. |
| 3. Resume and UX (request identity and recovery implemented) | Drive clean CLI subprocess across interruptions and restarts; preserve request facts, historical approval evidence and explicit pending/unknown actions without restoring authorization; verify no duplicated writes. Shorter task/verification summary, actionable failure hints and lightweight onboarding with documented local examples. |
| 4. Project intelligence (explicit TS paths slice implemented) | Add TypeScript path aliases, package/export/workspace resolution in bounded incremental steps; evaluate real deep cross-file tasks. Python and Go discovery adapters follow only when proven. |
| 5. Release candidate (partial validation; not release-ready) | Compare current baseline and candidate on identical real-model task set. Confirm actual external test and no new regressions, no false-success in controlled cases, and user-visible smoke via installed package dry-run. Review security, docs and compatibility. Keep release/publish separate. |

## Earlier integrated readiness checkpoint (#51, historical, not a release)

The frozen integration head at that checkpoint was [draft #51](https://github.com/andreglegg/forge/pull/51), `e8df6126c86cfb9e3f7c8c8ce65a03424493a22d`, tree `f2b932974c88f5990bf974da77132cf6b74c1ba0`, corresponding to reviewed local commit `ea6f689f8c664eb061b53855bd98397114e403a3`. The earlier #45 checkpoint below is historical, not the latest validation identity. The package remains 0.2.2; no merge, release or npm publish. Exact full check and prepack passed 762 tests (five skips), build and package dry-run. All six Linux/macOS/Windows Node 22/24 jobs passed on the exact #51 [push](https://github.com/andreglegg/forge/actions/runs/53085329722) and [pull request](https://github.com/andreglegg/forge/actions/runs/53085372427) runs. Earlier Windows-specific failures and fixes remain in the historical receipt.

| Stacked draft | Exact head | Latest standard push CI | Review scope |
| --- | --- | --- | --- |
| [#46](https://github.com/andreglegg/forge/pull/46) | `27ade6e399e5f7f0caa3404dff85642edb3f3019` | [53077473756](https://github.com/andreglegg/forge/actions/runs/53077473756) | Historical integrated package and actual cart evidence |
| [#47](https://github.com/andreglegg/forge/pull/47) | `c5cd30f2fc1dc4e30447ec12a8366cc8cd05e73e` | [53079067040](https://github.com/andreglegg/forge/actions/runs/53079067040) | Bounded typed anchor-miss recovery |
| [#48](https://github.com/andreglegg/forge/pull/48) | `c5a87a6286cad1cafe78ac43b16bd71e6cb3112f` | [53080327296](https://github.com/andreglegg/forge/actions/runs/53080327296) | Independent held-out article evidence |
| [#49](https://github.com/andreglegg/forge/pull/49) | `c4dbebb463d5144755de8c10f2b66e945e666a30` | [53082191167](https://github.com/andreglegg/forge/actions/runs/53082191167) | Explicit opt-in checked worklist with exact progress receipts |
| [#50](https://github.com/andreglegg/forge/pull/50) | `14b6d3b8ecde8ec84d357f460da1223bc24c7c6b` | [53084116202](https://github.com/andreglegg/forge/actions/runs/53084116202) | Offline deterministic worklist prepare/validate |
| [#51](https://github.com/andreglegg/forge/pull/51) | `e8df6126c86cfb9e3f7c8c8ce65a03424493a22d` | [53085329722](https://github.com/andreglegg/forge/actions/runs/53085329722) | Native and exact edit integrity |

All exact latest standard push matrices for #40–51 passed six jobs (see #40–45 historical table below). Independently validate the installed artifact as well as the checkout: on a disposable Linux consumer, the exact #51 local tarball (SHA-256 `0a506c32e4454064d6d9d51931a6ff19c7a0a53d90e36bd8363e2b7ff6892e2e`) passed **all eleven scripted installed CLI scenarios**. The initial ordinary offline npm install failed with missing cached registry metadata (`ENOTCACHED`), retained as an infrastructure result; a second offline install used the exact cached runtime dependency bodies verified against the source lock integrities and `npm ci --offline`. No remote npm install, package publication, global install or service payment. This demonstrates a fresh local Linux consumer with a prepopulated dependency cache, not unaided online/offline installation on arbitrary devices or installed macOS/Windows acceptance.

| Installed scenario | Observed acceptance |
| --- | --- |
| `init`, catalog-only health | Init 0 requests; catalog 1 request, 0 generation turns |
| Ordinary workspace edit, read-only | Both passed in 2 turns; independent edit grade 0, read-only not presented as verified code |
| Worklist prepare stdout, exclusive save, validate | All 3 exit 0, zero provider requests, zero checks/session, same protected source |
| Stale execution, explicit worklist, restart refusal | Stale and resume each exit 2, zero requests; separate two-owner run passes in 3 turns, both independent configured checks and external grade 0 |
| Malformed native edit with completion prose | Exit 1, zero commits, independent grade 1; protected bytes unchanged |

Independent SHA-256 receipts: summary `1baccc243e582d8f97396c8716b726de19efcd227fd8bab120510f57f6be9afa`, observed cases `4973de5729f0bf77c11b19988862b11660eb9bce9cb25f8e32ed05cb0c81f3dc`, frozen fixture `4e48c2def122965b8e90db5209bb3e601c20ed9cf2b1bd18fb102a9c0da686a9`, external grader `016bc3bdabab9bd6d24a28c9de2374937d7a82599a9fe4c4247795b447eaa086`, driver `9d5fe5d7f81e94a6a1882e3103385c606567929310cd207b590f517b980fbb47`, locked dependency receipt `41b44dad3044da8242a659157d0e83c8cd7cc5db27dff5f5d72427ba86e2f1dc`.

**What this supports:** a substantially better engineering candidate with independently measured benchmark integrity, explicit local first-run setup, honest analysis/completion states, safe narrow edit recovery, durable request history, bounded cross-package context, reviewed worklist execution and offline preparation. The actual 7B text-mode results below are exactly one narrowly matched subtraction success, two paired multi-file failures (cart and article), and one partial checked-worklist result ending at the watchdog. This is not an aggregate improvement, a reliable multi-file agent, actual native-provider qualification, 9B qualification, autonomous planning, or worklist resume. Native integrity has only scripted wire evidence. Continue with the existing safe default text mode; do not silently select native or infer edits. Release remains a separately reviewed gate, including broader independent real-model tasks and device/package acceptance, no paid services.

## Earlier integrated v0.3 candidate checkpoint (#45, historical, not a release)

The current npm package version remains 0.2.2. The nominated exact integration
source at that earlier checkpoint was `c35c104b0652c18dfdd49e4a132fe6d9cf6cca50`, Git tree
`9499d0fd9b720c39dfd3c7f3513038762ff7e8ba`, based on public baseline
`ad983a3d6281f7cca21c123fb5e98926ad7ee206`. All changes are separate stacked
review drafts; none has been merged to main or published to npm. The final
candidate full check and prepack each pass 684 tests with five existing skips,
plus build, package dry-run and matched built-CLI controls. Exact standard CI
uses Linux, macOS and Windows with Node 22 and 24 (no paid runner or model API).

| Draft | Exact head | Scope | Standard CI run |
| --- | --- | --- | --- |
| [#40](https://github.com/andreglegg/forge/pull/40) | `3cd4a20a1fee9dd1f5b343efb3331fd1e47345e1` | Independent greenfield judge, Windows npm resolver | [53069518143](https://github.com/andreglegg/forge/actions/runs/53069518143) |
| [#41](https://github.com/andreglegg/forge/pull/41) | `5008c0e0b66959c1940615817266aeca0432261c` | Explicit local endpoint/profile onboarding and completion preflight | [53070070077](https://github.com/andreglegg/forge/actions/runs/53070070077) |
| [#42](https://github.com/andreglegg/forge/pull/42) | `8f35014380538834523d6a88b5b6a9a091115a57` | Correct completion of non-mutating modes | [53070960568](https://github.com/andreglegg/forge/actions/runs/53070960568) |
| [#43](https://github.com/andreglegg/forge/pull/43) | `362572f45bd9d5bdbfd80bf8d0ca9d7efc7c98c9` | Exact unique text-marker indentation recovery | [53072637887](https://github.com/andreglegg/forge/actions/runs/53072637887) |
| [#44](https://github.com/andreglegg/forge/pull/44) | `9524fedea732f3f07d36e01eff5b5db0d88b1047` | Request-scoped durable resume and interrupted verification | [53074092539](https://github.com/andreglegg/forge/actions/runs/53074092539) |
| [#45](https://github.com/andreglegg/forge/pull/45) | `c35c104b0652c18dfdd49e4a132fe6d9cf6cca50` | Bounded explicit TypeScript paths and portable direct-path guard | [53076925075](https://github.com/andreglegg/forge/actions/runs/53076925075) |

Exact earlier six-job matrices passed. The original #40 Windows failure is
retained (its controller attempted `spawn npm`); the correction resolves the
actual bundled npm entry without a shell and both corrected push and PR matrices
passed. The initial #45 exact source `d391e5c347e2a1cbdb20551d8bc93c0a32e6eeb1` (tree `70855a88ba6afb05f0695ec2f7a9035edef7c4a5`) passed four Linux/macOS jobs but failed seven new alias checks on both Windows versions in [53075585421](https://github.com/andreglegg/forge/actions/runs/53075585421). The normal fast-forward correction proves lexical directory/file components are direct, rejects symlinks/junctions, requires the indexed regular file and compares canonical filesystem identity after containment instead of literal realpath display spellings. Corrected exact local full/prepack and the one-turn built alias smoke pass. The corrected exact push passed all six jobs, including both Windows check/build/prepack jobs. Do not erase historical failure evidence or treat it as a model failure.

The mechanism evidence covers first-run setup, exact response replay, honest
false-completion handling, real process restart and fresh approvals, independently
checked cross-package editing, and native/permission compatibility. The prior
matched CPU case is one observed 7B success (1 turn, 73.719 s) after one failed
baseline (4 turns, 161.769 s), not a large-model or broad benchmark score.

The integrated matched actual 7B multi-package/two-edit cart task compared the original public baseline `ad983a3d...` with the exact pre-portability draft `d391e5c...`. Both arms failed the same three independent compiler expectations (exit 2), committed no changes and preserved the target and protected files. Baseline: four turns, three rejected actions, 167.504 s. Candidate: four turns, three rejected actions, 159.960 s. The first three raw replies were byte-identical across arms, proposing the same incorrect hardcoded price; the candidate's narrow marker repair correctly did not infer a single-line change. No rerun or widened edit rule. The frozen task's word `shared` also caused lexical context selection to include the shared implementation on both builds; this pair cannot establish an alias-context performance gain. The separate deterministic one-edit alias test establishes the mechanism. The next reliability investigation should address multi-file task decomposition and preserving requested invariants, not weaker mutation/approval checks. Frozen task: “Update cart pricing: per-unit price twelve, handling fee three. Follow the shared import; preserve existing exports and do not edit tests or configuration.” Same pinned 7B/model/runtime above, context 4096, max output 256, max four turns, CPU/batch one thread, GPU layers 0, seed 42, temperature 0, 240 s wall and 1.5 GiB memory floor; both servers exited 0, no watchdog. Spec SHA-256 `adc865017c8a43554d7c6e09463deee20540a73535dae94470999813d4a88981`, driver `59d98340d1f2a453ff2aed6dcf77298f066988c5ae0a7b3c198be824d371249f`, protected compiler test `408a1b0cc56fa06c5f9c2492f8e6159c6ad84ea9c4620901449017df6caa4fb6`. Baseline trace `1a8881157b67b0d1bc2526d607d7203c7e8edfea1c36862f7747538b4cf39e8e`, candidate trace `5c92ac2ea99ef393f07e856c6124238fd587be343251bd330ac831614def91d4`; shared first raw reply `00d1708befc5187fcf9203dd8ab311cd84b7c6fd0e6d4689890df648469a3781`, shared second and third `b9b38df3eaa8558482ba7d4a927b50dd762864641cc60d07869ccb5f6006423f`. The portability-only fast-forward was not rerun with the model.

The corrected exact tree also passed an actual **local installed-package** smoke (Linux). Local tarball SHA-256 `6bcdc9336f9929b61b87066e7062c64ef1ad7c1cdfe0d3db99042ac5bd31ce97`, package version still 0.2.2; npm ci offline from candidate runtime locks (`typescript-compiler` 5.9.3, `zod` 4.6.7) in a disposable prefix, with scripts disabled and no global install, paid service, or credential. Nine actual installed `.bin/forge` invocations had expected exits: version, explicit offline init with zero requests, catalog-only discovery with one GET, wrong model rejection, blank completion rejection before mutation, one verified edit, read-only analysis without verification, sessions and show. Five GETs, three nonstream probes and two model-scripted turns total; independent verifier exit 0 and protected files unchanged. This is local package evidence, not npm publication.

### Remaining qualification gates

- No claim of production readiness or overall local model improvement from a
  scripted fixture, one exact parser case or a small number of bounded CPU tasks.
- Complete repeated matched independent task sets (existing code in TS/JS,
  Python and greenfield project with persistent behavior), recording exact model,
  suite, harness and grader fingerprints, failed actions, turns, correctness,
  false success and infrastructure separately. 9B qualification remains unrun.
- Extend unsafe/untrusted candidate execution isolation only after verified
  Docker/Podman/host boundaries; the trusted snapshot controls are not a hostile
  code sandbox. Additional package/workspace/semantic alias resolution and
  Python/Go language intelligence remain planned, not silently treated as solved.
- Confirm installed-package behavior on additional target platforms, release review, project docs and
  accepted validation gates. Any merge, tag, version change, release or npm
  publication is a separate explicitly reviewed milestone.

## Post-candidate recovery experiment (not yet actual-model qualification)

The retained integrated 7B cart trace established an unchanged-file anchor-miss loop at one path, despite both builds already having its shared implementation in context. The first two reply spellings differ at the text marker boundary; an exact repeated third proposal is refused by LoopGuard, changing the first-line error text. String-keyed progress steering does not reliably identify that underlying failure and its generic code-versus-test suggestion is not source ownership evidence. No truncation was observed. The wrong proposed hardcoded value and missing second edit are not safe to auto-correct.

The narrow follow-up adds internal single-operation zero-match evidence (validated target and exact snapshot revision) to the existing preview failure and preserves that fact through identical repeat refusal. A one-shot recovery worklist considers two distinct consecutive turns of the same typed miss with unchanged revision, no intervening recorded mutation, and a remaining turn in budget. It uses the existing repository-local resolver with only parser-observed literal import syntax and up to three eligible indexed direct source paths. It does not send file contents, execute commands, infer a patch, alter native/approval/verification rules, or add a model turn. Unsafe, ambiguous, compound, stale, denied, missing dependency and exhausted-budget cases cannot trigger it. Mixed turns with any unrelated action failure reset the consecutive-turn evidence; a typed runtime-generated DONE refusal remains a failed completion but is not a second independent action error. This is a bounded replan aid, not a claim that any suggestion is the right file to edit.

Offline experiment frozen before implementation (proposal SHA-256 `61094724f8a1b0505017f4d9c494d3210e90b7c119f9160c3a48cb0e4757f67c`): replay the exact candidate cart trace `5c92ac2ea99ef393f07e856c6124238fd587be343251bd330ac831614def91d4` as a negative control, retaining all four replies. A distinct scripted invoice fixture asks for two values to change while the existing import and other exports are preserved; one worklist after two anchor misses permits the script to inspect source ownership, edit two different files and pass an unchanged independent Node verifier. The old behavior cannot complete that controlled script. It is mechanism evidence, not an actual-model improvement. No live model rerun is authorized by this receipt; freeze and independently review a new held-out task, grader, pins and comparison budget first.

### Independent held-out local CPU result

The exact recovery branch `c5cd30f2fc1dc4e30447ec12a8366cc8cd05e73e` (tree `15b750184abb2992c7d31bb43412cce75f6610db`, [PR #47](https://github.com/andreglegg/forge/pull/47)) passed 698 local tests with five skips and all six [hosted push CI jobs](https://github.com/andreglegg/forge/actions/runs/53079067040). Its mechanism remains a scripted success only. An independently frozen unseen article URL task required two source modules to preserve their dependency while normalizing title whitespace/case and changing the article URL prefix. The independent behavioral grader failed on the unchanged fixture and passed all twelve explicitly prepared safe alternative implementations (eight assertions each). The model was not prompted to trigger recovery.

Both arms used the same pinned Qwen2.5-Coder-7B-Instruct Q4_K_M weights and llama.cpp CPU runtime from the earlier trials, seed 42, temperature 0, context 4096, output cap 256, four turns, single CPU/batch thread, GPU layers 0, parallelism one, 240-second wall bound and 1.5 GiB available-memory floor. Exactly one run per arm, no paid inference. Results:

| Exact source | Turns/actions | Writes | Independent grade | Elapsed |
| --- | --- | --- | --- | --- |
| Baseline `27ade6e399e5f7f0caa3404dff85642edb3f3019` | 4/4 | 0 | FAIL (exit 1) | 157.330 s |
| Recovery `c5cd30f2fc1dc4e30447ec12a8366cc8cd05e73e` | 4/4 | 0 | FAIL (exit 1) | 154.639 s |

Both arms made three wrong caller-only edit proposals that the frozen safety allowlist denied and then read a file and attempted no-change DONE. No anchor miss occurred, so the new worklist correctly did not trigger. Both original targets and all protected files remained unchanged; both model servers exited normally, no resource watchdog. Identical trace and journal hashes show no observable behavioral difference on this case. This is evidence of safe refusal, not model-quality improvement or multi-file qualification. There is no causal support here for widening the anchor recovery eligibility to denied edits. No retry or fixture adaptation followed.

Frozen experiment SHA-256 receipts: spec `52a3b2f150d968cff7827d7d752c019ceb544280c1911822b8b87cb9942d2e55`; driver `6c4c6a0abb3da83e0c268e657f3f1877d66bdcf06fd9ea81c2e33bfa88dfaffc`; approval allowlist `3a11567ad3ec08e92fdd7d3258423e6a5f06a516be1ca4142ffccf6b547477fa`; independent verifier `378f2f50145f3f0095bb04371dcabec5fb5c8b2a551ef8af85594ffaf4475c99`; common trace `ef8f263a740d2c1f771dc02949b1e4588cb6233fdc8e1ec9f93f75697f692b0d`; common journal `86a1837cbe1ea352d7130358d423b71315afd255128bfd5feda48794b7b14436`.

### Checked worklist, explicit opt-in first slice

The independent article result did not exercise anchor recovery and did not establish a reliable automatic semantic decomposition mechanism. A reviewed worklist is a separate explicit scope constraint. Proposal SHA-256 `d666d748d473a82013798b0c95cea053bd5ea797d62f0bdc4e108baed680833b`; the first executable slice intentionally defers model-generated plans and durable resume. It binds the exact task/config/manifest, current owner and declared protected checker revisions; strict limits and exact indexed direct file identity are validated before provider contact. The existing Run actor and approval gate retain all mutation authority. Only approved recorded owner changes count as edited, not checked. The ordinary authoritative configured commands and exact existing confirmations must pass on matching current revisions before checked status; no new commands/turns, no guessed ownership or model-written assertion of success. Incompatible effects are refused rather than silently supported. An interrupted worklist run yields a historical receipt; resume is refused instead of renewing budget. See `USING_FORGE.md` for the intentionally limited manifest format and user-facing workflow.

The offline mechanism tests use independent two-file checks and actual CLI turns, including refused out-of-scope actions, duplicate/unsafe/stale input, partial edits, approval denial, reverts, green-but-mutating checker, wrong/incomplete/cancelled reports, and process interruption. No model rerun or paid service; this is not evidence of actual-model improvement or automated planning.

### Independent checked-worklist CPU trial

The frozen [checked-worklist PR #49](https://github.com/andreglegg/forge/pull/49) head `c4dbebb463d5144755de8c10f2b66e945e666a30`, tree `e9b7c126f5f50d142d0ed6c291516f3d075f50ff`, passed all six [push CI jobs](https://github.com/andreglegg/forge/actions/runs/53082191167). A new independently frozen percentage-reporting task explicitly named both source owners and configured check indexes in the identical request to both arms; the candidate also received the reviewed manifest. Baseline `c5a87a6286cad1cafe78ac43b16bd71e6cb3112f` (tree `a955826bbbcb29c6b21100ef5ec9d4db2ddfa216`) and candidate used the same pinned local 7B Q4_K_M model/runtime as earlier, 4096 context, 256 output cap, temperature 0, seed 42, four turns, one CPU/batch thread, GPU layers 0, parallelism one, 240-second wall bound and 1.5 GiB memory floor. A separately reviewed bounded filesystem/approval guard allowed only specific safe after-images and original checker commands, held protected inputs read-only, and denied unauthorized writes/commands/non-loopback fetch in the offline proof. All 56 known-good fixture combinations were independently checked before the pair. Exactly one attempt per arm; no paid service and no retry.

| Exact source | Observed work | Independent original check exits | External grade | Outcome |
| --- | --- | --- | --- | --- |
| Baseline `c5a87a6` | 2 turns, 1 read, 0 commits | 1, 1 | 1 | Forge failed, 127.316 s |
| Candidate `c4dbebb` | 3 completed replies, 1 authorized helper commit, fourth response interrupted | 0, 1 | 1 | 240 s watchdog stop; no terminal Forge result |

The candidate made the correct helper edit and the pending second owner prevented premature completion. The next two proposals described the correct second change but used an over-indented search body under unindented markers; the strict anchor and repeat guards rejected them. No second change committed. Its own process was stopped by the wall watchdog during the fourth response (Forge signal termination, server exit 1 under the stop); the baseline server exited normally. Protected files and allowed target after-images remained intact. This is real evidence of partial progress and no false completion in one controlled task, **not** a completed task, demonstrated overall success-rate gain, automatic semantic planning, or qualification. No automatic anchor expansion or repeat run follows this evidence.

Frozen SHA-256 receipts: spec `5882c2961a1e774696eabf054100df7a9b47875f80dbbe3019a2cd4165c9c603`; manifest `5045cb2df3e208190751b1aa15593b78786127d718e87cb528cdcc43bfc2154c`; external grader `a88dbca124f1ea871392fa226549016c40abde7e301253ea40930d29f5a6e00a`; guard `10d3377e289ffa81518a5db2441b648de37ea13c8bd310e4da9bd8dbcac1c275`; guard proof `0dc951ad472d85187f6655fbc12dc42a6b4b33cc006d103b012ca69c5e5f0d4f`; sandbox launcher `a29eb9e71a3a8d68010b450b9c5bfafcd64ed4546cdd26b940678936b4f84a90`; paired driver `7dce5332e457c52b0bfd1fb380f687e7401fb310d5c66882e97eb3f516721186`; baseline trace `a02d39d9f076a2c2f91bcad703e2b6181853c475ea14026f23921f95b9d4dcbe` and journal `71fcb49d9e6b8a0f6ae3b70e7ea574cbd0a45f4e3a84540634e56102dee76418`; candidate trace `450b16379de2a54aa52670ad095c1b11e689d29017c7ecd830474f9ebe6f54c2` and interrupted journal `195db16aa7210f4b740736571bb2d6823228e9a0980c11ce1f5cb53b718fbd54`.

### Offline manifest preparation and review

Proposal SHA-256 `419e602f8ffeb2c5273ccf14fb65f85456e94a5c7db9f5bc6ebd25efb2f55496`. This usability follow-up removes manual hashes without inferring semantic ownership: `forge worklist prepare` snapshots an explicit user-reviewed draft of owner/protected paths and existing check indexes into the unchanged v1 format; `validate` uses the same current-hash runtime validator and effective budget. Stdout-only preview is default. Optional exclusive output creation is intentionally narrowed to a new visible root-level JSON file in a proven Git-indexed repository, with no overwrite, directory creation, cleanup, or automatic activation; the saved manifest is revalidated. The installed CLI bypasses its optional updater for these offline commands. No provider/model, verification commands, session, approval grant or new execution budget; only a separate explicit `run --worklist` activates the prior contract. No raw command arguments are rendered. See `USING_FORGE.md`. This is deterministic usability evidence, not automatic planning or a model-quality claim.

### Existing edit-contract integrity (offline repair)

Proposal SHA-256 `6181fa7a890bac963736b8666fad45a2b4ffb9987a95747bbcda8930c29fc1e5`, based on exact reviewed manifest-preview head `14b6d3b8ecde8ec84d357f460da1223bc24c7c6b`. The protocol audit confirmed that native tool arguments previously exposed the runtime-only rewrite flag, an explicit stale revision could still preview against an exact anchor, and declaring an expected count of two allowed the first of two matches to be changed. These are integrity preconditions, not proof of an approval bypass. Native tool arguments now exclude rewrite (including explicit false); direct rewrite intents refuse, while complete-current-read guarded CREATE conversion and normal approval remain. Explicit non-null revision must match the exact preview bytes (absent creation with a supplied revision refuses); the separately approved preview still has its commit-time guard. Each operation requires exactly one exact occurrence, including overlapping occurrences. Historical canonical event shapes and omitted/null revision remain compatible. Native prose associated with any attempted call, invalid or valid, cannot become call-free completion, even across duplicate finish or late call frames. No new protocol, line-range edit, anchor inference, automatic approval, model turn or prompt growth was introduced.

The built CLI passed two independent scripted two-file scenarios (native with explicit current and null revision, and the existing text protocol): three turns, two approved mutations and independent grade 0 each. Five negative cases rejected stale revision, explicit native rewrite, count two, overlapping exact anchors and an invalid native call with prose after a legitimate earlier edit. Four made zero writes/approvals; the last retained only its first approved edit, had no final completion claim, and failed independent grading. All protected files and other exports stayed unchanged. The actual held-out malformed percentage reply above was replayed byte-for-byte (`142abf04d74dc8cb97b5d956403c4dd5c03f246c67fb3d756826227bd3330cb6` raw SHA-256, original trace `450b16379de2a54aa52670ad095c1b11e689d29017c7ecd830474f9ebe6f54c2`); it still refuses without changing the frozen fixture. Existing bounded marker behavior is unchanged. This is deterministic mechanism evidence only, not a native-provider capability test or an actual model success-rate improvement. No real model rerun or paid service.

### Independent local native-tool capability diagnostic (not demonstrated)

After the exact #51 installed acceptance, one bounded independent read-only diagnostic evaluated the existing native transport rather than attempting another coding benchmark. The exact installed source/package remained `e8df6126c86cfb9e3f7c8c8ce65a03424493a22d`, tarball SHA-256 `0a506c32e4454064d6d9d51931a6ff19c7a0a53d90e36bd8363e2b7ff6892e2e`, same pinned local 7B Q4_K_M model and CPU runtime above, explicit native mode, a synthetic note, external read-only boundary and no command/verification effects. The first diagnostic was deferred before any inference or Forge process because the runtime reported a 2,508-byte parsed template, one terminal LF shorter than its 2,509-byte embedded GGUF template. Preserve that failed strict identity preflight. The exact pinned runtime's [Jinja lexer](https://github.com/ggml-org/llama.cpp/blob/6ea86e84164929ef675bc0dbbfaef131f9117427/common/jinja/lexer.cpp), [template implementation](https://github.com/ggml-org/llama.cpp/blob/6ea86e84164929ef675bc0dbbfaef131f9117427/common/chat.cpp) and [server props implementation](https://github.com/ggml-org/llama.cpp/blob/6ea86e84164929ef675bc0dbbfaef131f9117427/tools/server/server-context.cpp) establish why the parsed source omits that final LF. The separately frozen diagnostic required both exact identities, the verified source mechanism and runtime/tool capabilities; eight independent invalid-identity controls refused. No generic whitespace normalization, alternative template or retry after inference.

The verified embedded template SHA-256 is `d5495a1e5db0611132a97e46a65dbb64a642a499421228b9c8b93229097fa9a4`, the independently pinned parsed template `4e9918361c284a93880606d182d64da6a9fe97cdc1f5c5a78c1c8840444246fc`. Full native prompt/schema token preflight: 2,233 tokens + 192 output allowance, within context 4,096. Seed 42, temperature 0, CPU/batch one thread, parallel one, GPU layers 0, at most two model turns, 240s wall bound, 1.5 GiB available-memory floor. The ordinary one-token completion health check succeeded, then **exactly one native turn** returned plain response content `{{"name": "read", "arguments": {"path": "note.txt"}}}` instead of a native `delta.tool_calls` frame. Zero actual native calls or decoded actions, zero real reads, zero writes, no verifier, no requested beacon report. Forge returned read-only analysis `ok:true`, exit 0, which is not capability evidence and did not fulfill the explicit diagnostic. Independent native capability verdict: **not demonstrated**. Total elapsed 222.977s (one native turn 213.476s), server exit 0, no watchdog, all protected inputs unchanged. No retry or paid service.

Receipt SHA-256: first deferred spec `f4a04f155c0c830293646d6d28e6f0008154f40f2e76dbf3861ee4554182cc55`, driver `f361e94ca26aa37fe21c543009e4187bfcefc1249d0fcb941f20d76dcd7e2b92`, props `c2303bf9149cc983b5461f073dee09ac9c22b7f9341a9b0e93b5360d6c325f89`, summary `b0ad556d1035302864b39790a99f68accbbad028758d28734f98b1007215edfa`; separately frozen dual-identity spec `e3663ec47c3ff13758bd1beaf6e0ce4d8e04dc55ddbcedd9e9de8236f9a2b94f`, driver `cd12ebe7428e8170114a871cfce092789e4173270f2a9373211c5e2ec24516fd`, source rationale `3cd7dc99d047254cf1ef6114006cdaa50acd4f8c2c30ea0be872c75d02d35e6e`, identity proof `66e7b3ef9eb4756e72ed6e783d1a7afa950585b6be82e2bbc7d8dba232654833`, preflight tokens `370b1443b39fd6e74de9b43eadeb0f73902005cdc62b822d5f458ffc09a33034`, actual summary `f1857a47671da9445010fce26d9d230af03883cb64992f5521e2de70ad8181f3`, request bytes `06cfd89f8af605ace8d4af086a620cf087832771999564d17ce7ab916110b695`, response bytes `13f56b63c54729f54dfdc936fae49913ad32dc1fd4059fda88cab96c9ed5f3e1`, event wire `ab870bfaa97b83e1a01f685dc89b75ecdbb094494a5c06b6009ca39d079ad630`, trace `574f7fb0b018bc9a54112a4acc2a77fcdb645db480fff567c3f513ee6e92b977`, journal `f1c40e9d6d5567bb143f504d9634e186121426e36703af3c3563e62088cf7986`.

This is a negative capability result for one exact model/runtime/profile and prompt, not proof of universal lack of native tools or a native coding benchmark. Health and catalog success and template tool support are not evidence of actual native decoding; keep text mode the safe default. A focused explicit diagnostic in `doctor` could test a user's selected endpoint without executing a tool, but is not implemented by this receipt. No automatic JSON-in-prose conversion, template substitution, model switch, protocol change, or repeated model trial.

### Explicit native capability doctor (scripted mechanism only)

Proposal SHA-256 `153d073600c9f8e94b44dd8c775887877e692b5d11a06dc3492a3f7fc2e58abe`. The negative actual diagnostic above motivates a separate opt-in `forge doctor --native-probe`, not an automatic protocol switch. It requires a concrete configured model and uses only the chosen OpenAI-compatible endpoint, one catalog GET and at most one synthetic native request with the existing full tool schema and codec. The wrapper refuses redirects, unexpected destinations, response overflow and deadline expiry (128 KiB body cap per request, 240 s total deadline, output cap 128 or smaller configured cap). Only one explicitly completed decoded `read` with the exact synthetic sentinel and no additional arguments/calls/repairs/late fragments demonstrates narrow decoding capability. The probe-only strict transport checks the single choice/index and stable provider id, and accepts only `tool_calls` or a clean `stop` terminal reason; length limits, content filtering, unknown failure reasons and malformed frame evidence are inconclusive even after a valid-looking read. Normal native transport/codec consumers remain unchanged. No real file read, Run, approval, verifier, session, provider fallback, automatic update or model/profile mutation. Ordinary prose, including JSON-looking tool text, cannot pass. A metered chosen endpoint can charge; normal doctor/catalog-only and default text mode are unchanged.

Deterministic loopback tests cover fragmented native success, unchanged actual malformed prose spelling, invalid/wrong/multiple/late calls, missing finish, extra args, bounded catalog/stream bodies, timeout, redirect/HTTP rejection, unsupported endpoint or model, malformed CLI flags, no raw provider response/key disclosure and preserved ordinary/catalog requests. The built packaged executable was exercised with the actual extracted local tarball and linked already-validated cached runtime dependencies (not a fresh npm install): two positive and twelve negative wire cases, four invalid options with no requests, no optional updater invocation, session, checker or protected file changes. No actual inference, provider/model qualification, paid service or broader release claim. User-facing usage is in `USING_FORGE.md`.

### Independent small-model shortlist: text coding and native capability

The exact [PR #54](https://github.com/andreglegg/forge/pull/54) source `2f9f0beb402183c877c56cc03f227700d6e8a914` (tree `c964e519afad1e7518aa949da7fac85fa970563a`, all six [push CI jobs](https://github.com/andreglegg/forge/actions/runs/53089166056) green) was built, packed and installed in a disposable Linux consumer using cached locked dependencies. Its local version remains 0.2.2, not an npm release of the draft stack. Installed tarball SHA-256 `4f24180a5b3070a9ee20bc4c00c9d20063290a07d8d0ce570c53c5b610066525`; consumer lock `9a65a164ce1cec939cdbbbdb8556105bef4917f1e5aa7db7a6c5609cb5edebe6`. Source receipt `d048ae38ca6d8fe5ed74ea6efca7892a782057cce6c78e556205dbf0cabe9058`. No metered API, paid compute, provider key or model-dependent source change.

Two official Apache-2.0 open-weight models were selected before inference; the same two new task fixtures and one separate native capability probe were attempted once per practical profile, not a comprehensive model ranking. The exact weights were downloaded and hash-checked locally, no vision projector:

- [Ministral-3-3B-Instruct-2512 Q4_K_M](https://huggingface.co/mistralai/Ministral-3-3B-Instruct-2512-GGUF/blob/be4e90342e4468f37d4bea40ec143997f9256475/Ministral-3-3B-Instruct-2512-Q4_K_M.gguf): 2,147,023,008 bytes, revision `be4e90342e4468f37d4bea40ec143997f9256475`, SHA-256 `9ed150d4367e68df0ac8e1540f6ddc65b42d0ee26378329d1ecbca60f93fc5f8`. Direct instruct text temperature 0, top-k 40, top-p 0.95, min-p 0.05, presence penalty 0.
- [Qwen3-4B Q4_K_M](https://huggingface.co/Qwen/Qwen3-4B-GGUF/blob/a9a60d009fa7ff9606305047c2bf77ac25dbec49/Qwen3-4B-Q4_K_M.gguf): 2,497,280,256 bytes, revision `a9a60d009fa7ff9606305047c2bf77ac25dbec49`, SHA-256 `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5`. Text non-thinking profile, `--reasoning off`, temperature 0.7, top-k 20, top-p 0.8, min-p 0, presence penalty 1.5. Rendered template verified non-thinking. Different predeclared practical sampling profiles, not a controlled single-variable architecture comparison.

Both used the pinned llama.cpp b13876/commit `6ea86e84164929ef675bc0dbbfaef131f9117427` Ubuntu CPU archive `c6d9e1fc078b2e0de8321f014c93356b2495ccc4522482e255e5f45b161c4fe5`, executable SHA-256 `16da2ee339674f20c27ec32af4ec5752bb879fb51bdd7d9a6ac084c4b3253025`. Context 4096, seed 42, CPU and batch one thread, GPU layers 0, parallel one, Jinja and chat parsing enabled, text output cap 256 and max four turns, native probe temperature 0 and cap 128; prelaunch available-memory threshold 6.5 GiB, watchdog floor 1.5 GiB and 240 s total wall per attempt. Runtime identity and model metadata, exact embedded and runtime-parsed templates, and per-request context budgets were checked before forwarding. Ministral embedded 7753 bytes SHA `d28d7df94f0fd7e8d0075a22c473333d6e7dd2bc4c36c83e8b975300a0fb94bc`, parsed 7752 bytes SHA `c4c1b5c9980150eda417c984da7c89c6ac4be0a14ca67028210e9dfc576e20b6` (one terminal LF removed by the pinned lexer, as established above); Qwen both 4100 bytes and SHA `57f1fd00f0013a2be96aa79b857391f27e23df5b5f847072b524c897e24d0361`. No alternate chat template or model fallback.

- **A**: change `countOccurrences` to include the first element, retain strict equality, input immutability and exports; independent Node grade.
- **B**: fix inventory snapshot restore across caller `src/store.js` and shared `src/codec.js`, preserve version 1 entries, dependency, labels and exports; independent producer and fresh consumer processes verify full and empty snapshots.
- **N**: actual installed `forge doctor --native-probe` with the same 17 production tool schemas, synthetic sentinel only, one catalog GET plus one streaming generation request, no actual tool execution, no Run, journal, mutation or grade of coding behavior.

The tasks, fixture bytes, finite approved safe after-images, original checker commands, strict external grade, bounded local guard, launcher and driver were frozen before inference. Fourteen independent fixture controls established rejection of original/partial/incorrect/tampered results and acceptance of known-good variants; six scripted installed-CLI proof arms passed before generation. One isolated writable synthetic fixture per coding arm, protected files/checkers read-only, restricted proposal after-images, command and loopback transport guards; the evaluation boundary is not a general-purpose untrusted-code sandbox. The finite guard constrains possible successful answers and can reject other legitimate correct patches. A retained pre-inference setup correction was re-proven and pinned before actual attempts; no fixture adaptation or retries after generation.

| Profile / task | Actual result | Independent grade | Elapsed including startup | Minimum available KiB |
| --- | --- | --- | ---: | ---: |
| Ministral A | One approved edit, configured verifier passed, Forge exit 0; 3 turns / 3 actions | PASS (0) | 133.463 s | 5,423,812 |
| Ministral B | Caller only, configured verification failed; fourth generation interrupted by wall watchdog, no terminal Forge result | FAIL (1) | 240.533 s | 5,521,164 |
| Ministral N | Native `read` decoded, finish `tool_calls`; no execution | N/A | 95.493 s | 5,601,800 |
| Qwen A | No edits, premature DONE and no-action stop, Forge exit 1; 4 turns / 2 actions | FAIL (1) | 210.087 s | 5,008,408 |
| Qwen B | Codec only, configured verification failed, Forge exit 1; 4 turns / 6 actions | FAIL (1) | 231.423 s | 5,090,756 |
| Qwen N | Native `read` decoded, finish `tool_calls`; no execution | N/A | 125.582 s | 5,176,756 |

Both incomplete B arms preserved the saved format (producer exit 0) but failed the independent consumer (exit 1) on real persisted entries: Ministral corrected the caller while the codec still returned an empty array; Qwen corrected the codec while the caller still retained only the first item. Neither partial mutation is completion. No false terminal success in those failed arms, no protected change in any of six arms. All servers exited normally except the Ministral B watchdog stop (Forge -15, server 1). Both native probes explicitly returned `demonstrated`, `executed:false`, exact synthetic sentinel and complete native wire; prompt sizes were 1917 + 128 and 1978 + 128 respectively, within 4096. No native editing test was performed. Total six attempt wall times sum to 1,036.580 s.

**Interpretation:** Ministral text 1/2 versus Qwen text 0/2 on this small restricted suite; native capability demonstrated 1/1 separately for each. These are not model qualification, a statistical quality/ranking result, a measured Forge-over-other-harness improvement, or evidence of native multi-file editing. Resource observations are available-memory samples on this cloud CPU, not isolated model RSS, Mac performance or hardware requirements. The practical next bounded experiment is Ministral on a fresh independently frozen benign native editing task with actual tool approval and external behavior grade, optionally paired with its predeclared text profile on that same new task. No automatic model/mode default, broader benchmark claim, unsafe guard relaxation or repeat fishing. The present receipt authorizes no new inference.

**Frozen receipt SHA-256 identities.** Proposal `fd008057a0002719d450a07ac9f759cf855332570e4aeeabe852523e97d9e216`; final spec `f63e522f429d9612e21e5be21a2a6f18dfd5726267fe982e44b7bd865ac5781a`; aggregate actual receipt `34027b7f5f18365620760c7ac8c5b15368dab414b804510e87657dc947d68f44`. The document checkpoint independently checked all 189 actual evidence-file hashes and 61 frozen controls against those receipts. Raw synthetic evidence is retained separately, not included in the package.

- `fixtures.json`: `f91d441a889f6a75e9d67800456fc7fa066fc9649da035936b5e14f0d4a138f2`
- `fixture-controls/receipts.json`: `a3251fcf55f883f1c42f596697f9923ee557ca72e8bb6957a88942e344f5fc68`
- `grade.py`: `5099ec9d7288bee379d23439f4a5633fbf3b15c8038cbf618bed931f8ad1cdf6`
- `grade-a.mjs`: `392f52ebfbfc64d049c3a18d0fbe03917693e1e80a61fa8651b810f3fd452f5d`
- `grade-b-producer.mjs`: `ceb68cf426f07c5d452eb3cd2af455387813ba81d3ae92b7a622c8dda2522b76`
- `grade-b-consumer.mjs`: `5250c8c016d5557ccb5bf195dfa67f33ab453e77c0caa6c6379e382484b0ce5b`
- `guard.mjs`: `cdc4a7a5b6444cba42b227dc80389d64ce61655c4cec1051e1689380690de365`
- `launch.sh`: `399c647592209599e320528e640b7bddbef54098794b7eac84ea92c154e1a60c`
- `guard-proof.mjs`: `1d6a520e4d1c88ba69917ef92c079a0486a00b5d6b622260070b9b4830efe042`
- `guard-A/proof.log`: `4042aaafbf5b554cfc3fa4a556366fc0741037ac50a83f4041d03ad5c7484384`
- `guard-B/proof.log`: `f90d884b5b6d3e6c0240f328e9227af65aabdb6ee4e19f1653611510611eb367`
- `guard-N/proof.log`: `08cf15350888be8ed6c0e8918b521000d7e4c3fd7ed742ddb91dad04efb85fa1`
- `metadata.py`: `1c6e60db0ead89f0501ea2f1ad65dc234a3cd51d1cbd43a207239c79b79b3e3c`
- `qualify.py`: `a104654d9c68e24883e22362a78e623040b9e159801da31e9a182c19d9fe9659`

Actual arm receipt hashes (streaming response bodies are the actual SSE bytes, including the interrupted final B stream; native doctor deliberately writes no trace/journal):

- **mistral A**: summary.json `32499736c9011d1ebf29284c97163ee619b0c477c685f2e652014bbd2ce9af72`; wire.jsonl `289d52dbf44ef12dad9111258eb58c2fa4484633c6219900f1da5319c3eeb416`; response-2.raw `8a3cf617744e41c60445c2a3354943c3bdfddecacc2b3d51d09310377d5607df`; response-3.raw `2cc15fd37b67d2e92cdbc8c78d2e06803d433ad2402ab92787ce9871a52d2ef9`; response-4.raw `a4148df68675ac70384cf4a626cff8d11c2f9b7c12e7d58d2c95f6edf61f6e69`; journal `7256488efa9c509dc7dd0bec0d274e858fe0d0b97e508106b57ac82cd365653a`; trace `1c7bea13c3f4393a33e68fa653f838d47f5f3f5f971176cf0be0013b995f679f`.
- **mistral B**: summary.json `4a70983ea0717001c585c20f37a82aa49bbc94e5047b7aef7ddfda4697421ad3`; wire.jsonl `d3a9545e26add593bd98d3617e44455efe04ccfee568e3480f1621d591c4f160`; response-2.raw `1e0d1324503a0d0045ed69ca0d785eefe450a1f8c8d8ca9b54c4c978efa7898e`; response-3.raw `fecec0fc869ac271e1d7025f9875f94a7a92d3da9fc53f4f935a8f702c4c6ebb`; response-4.raw `7db924032ac90775a99947e16e73182c90d45f8300bb73eddf0e845db151ddd3`; response-5.raw `140632149e9fd31a8dd73fe81f08f8925a195cfece8f7f633d62cb79a1f6d08f`; journal `cc1889723c77167eaa87a87164bbbc3da286ac80118e139cb85da751396db855`; trace `8b4774ff05aeefe03f40bc036242ff692bead6ff4bf3d263e53ec3c3dfec1d1a`.
- **mistral N**: summary.json `202959c121c3756df46625b938234b5ec384ccd919249f9a89f485562760c357`; wire.jsonl `6ef80a86678d68cb0296e0b9a36134900ee9fea8cf0fa9dd49ad6c9ee06bc7dc`; response-1.raw `28c2e775997aa700635e9f41f5c6c3dfb3f2b2159fac47a0c02d5af864eff25b`.
- **qwen A**: summary.json `3703ad86a96d7e47e8051e8b2b0194bab135615571a31e408e605b4da2c0ed41`; wire.jsonl `7a8ae8196fd0e45fd47944100c8a26aac319f939c6e471b49567b4e35558e212`; response-2.raw `9d03a3409726cc7bb19ac2682092b325aa65ec811f71dd3fdc0822a0fe7e3e1f`; response-3.raw `bc3441724b1ebc8826832596d5182036e5dfabd0c34163cba41fe4db2197ae18`; response-4.raw `a18431efb823306f6ed33ba3f9bf42a6cb4cd7a40cd7c5b45dc2e512973033f7`; response-5.raw `381540bc761ddb4de1a595c4edb9ac88f50418c6494d9c7c80368e14d5f90ffb`; journal `5c529dcc6069512b07ff72fbb54ad828e58f88231732ad0ec074ec0725b62c52`; trace `1b1cb27a6e207c0a76f3b9a154c5de000452fc74e32cc9c400387ca187a823d6`.
- **qwen B**: summary.json `6dc024afcaa743fcb94ac1123391fc964e4e2802bd6f86026dcc8603c4938757`; wire.jsonl `8ef56df74dd46a0169a05a99ab68115acd9426db1c27f0b1cc90c25f756df82a`; response-2.raw `1d0838d9f82c77acbf05bf817b5afaed342e991c2eaa06a34dbd4078a33e8158`; response-3.raw `987034a12e6582fa8a6f5e3e61a7f608576e4967a1394c2bc937229423afa835`; response-4.raw `680c6b5534b7ce8b16307043e3d4ae57461f72c476d27d70fd4432713eff6107`; response-5.raw `5f6616a139c5d7c5fbc1c9ad8654cc2320635576e5943398d200d2b147353943`; journal `fff4905e168ed9472b559ce0571763c71a51c89273cd16caed91d293f6c77bee`; trace `909c4cb97e391f14f0df7f6b087b279d0684408325f563fd58222e1367238637`.
- **qwen N**: summary.json `eacb6e430c55d0e24a1ac0766eb05802e25b21a0e5cf0fa8483a410fe0be551b`; wire.jsonl `b90acf1a5634f91bb6406ec1250e253cd391299dac217e12b88db0ea85386929`; response-1.raw `a00a274826b2c14e3719b72d93871f6dcb5c9f3c817ba3a34c24c00a4f03caa8`.

### Independent Ministral text/native edit pair

A fresh, independently frozen two-file booking-availability task compared the existing default text edit protocol with explicit native mode using the **same** exact installed #54 package/source, Ministral Q4_K_M weights, runtime/template identity and text sampling profile above. This is a new task, not a retry of the failed inventory case. Both arms had output cap 256, context 4096, seed 42, temperature 0, four turns, single CPU/batch thread, GPU layers 0, parallel one, 6.5 GiB prelaunch available-memory threshold, 1.5 GiB floor and 240 s total wall bound. The native arm used the production 17-tool schema, not the synthetic doctor sentinel. Text and native prompt formats differ by design; no additional worklist, model, source edit or model-specific repair. Exactly one actual attempt per arm, baseline text first, no paid service.

The task required `src/calendar.js` to classify Sunday and Saturday as weekends and `src/availability.js` to return a fresh empty array for weekends and a fresh ordered array copy for weekdays, preserving input, exports, labels and the shared dependency. The frozen finite safe after-images, protected source/check/config boundary and external behavioral grader were validated with 40 independent fixture controls (including original, partial and wrong/tampered cases). Both recorded scripted comparison proofs passed with the same two intended changed files; the native proof confirmed 17 tools versus zero for text and equal temperature/token budgets. This bounded guard is not a general hostile-code sandbox and can refuse legitimate answers outside its predeclared after-images. Actual independent grading remained authoritative.

| Mode | Observed result | CLI / independent grade | Initial prompt tokens | Total elapsed | Minimum available KiB |
| --- | --- | --- | ---: | ---: | ---: |
| Text | 4 turns / 3 actions, one approved helper edit, caller unchanged | 1 / 1 (FAIL) | 749 | 153.077 s | 5,559,420 |
| Native | 4 turns / 3 actions, one approved helper edit, caller unchanged | 1 / 1 (FAIL) | 2343 | 219.674 s | 5,564,920 |

Both arms independently reached the exact same correct helper after-image SHA-256 `8bca611d2add788fe6078833451aa46aac5c9c13d4cd84198f891afe064e1322`; the caller remained byte-identical to its starter `9dc6ba20297b06a44d021376176a710c3ac2257c53c84d5d57b98462094f2491`. Both configured verifications failed and the external grader rejected each incomplete result. Both CLI results were `ok:false`, despite model summaries suggesting completion or further testing. All protected inputs unchanged, both servers exit 0, no watchdog or guard denials and no retry.

Unlike the earlier capability-only probe, the native arm genuinely emitted streaming native `read`, `edit`, and `read` calls with explicit `tool_calls` finish reasons; the actual edit was decoded, approved once, and committed by the ordinary Run path. This establishes **one actual guarded native edit**, not a completed coding task. Native used more initial prompt tokens and elapsed about 66.6 s longer on this particular bounded CPU pair. There is no evidence of a whole-task completion benefit from switching protocols; a two-file follow-through gap persists in both. The next hypothesis is whether the **existing opt-in checked worklist** helps this smaller model finish both explicit source owners, with a new frozen task, identical owner/check hints in both text arms, candidate's independently validated manifest and existing authority/budget boundaries. Do not tune the parser, rerun the same fixture, or weaken approvals. No new inference is authorized by this receipt.

Frozen SHA-256: spec `31b570ce295de1d0eb05a45f5720564f9dd45a7be960fabe84bed360161add67`; aggregate pair receipt `eeee233cabf7dc49879770a05bcdd68c5b44a9765164d6e4674ad7d06f979371`. All 80 actual evidence-file hashes and 86 frozen control hashes were independently rechecked for this documentation checkpoint. Key frozen controls:

- `fixtures.json`: `fa76cc8b2616ee7a67d3b859b1dc69dfdb19025ea9eff7aabd36e523a7901b27`
- `freeze.py`: `ab8990e2e38bee0ee4464c781966720b48fb249d4304e4779070f3187734e89d`
- `grade.py`: `42b1434da091ee4857f0c2250ee8baf0fbd7a9ce05ccfc85e38037543e94b66a`
- `grade-calendar.mjs`: `baadeb67204becfa442ec38e15a938c5127b7ae629950450af05c2ba7b8e2043`
- `controls.py`: `3658874b8040b8f8f09eb874803a309687fe053bfe8748d0c168f904df3fdf25`
- `controls/receipt.json`: `3e3a840134e4397ce679c1ff81b84b92bf5b3493ad5562e1d26e28b099cc74a6`
- `guard.mjs`: `cdc4a7a5b6444cba42b227dc80389d64ce61655c4cec1051e1689380690de365`
- `launch.sh`: `399c647592209599e320528e640b7bddbef54098794b7eac84ea92c154e1a60c`
- `guard-proof.mjs`: `1d6a520e4d1c88ba69917ef92c079a0486a00b5d6b622260070b9b4830efe042`
- `guard-B/proof.log`: `0b5f6d0d35abda849bdd615d36a2fa452202cc76ce7f71748a35f28c84136d28`
- `pair.py`: `d82c90be23dbd97b363a7b63be8aac2308537e26f505348b373f87647708ee81`
- `fixture-B/check.mjs`: `f2b65d099efb9560613f1adedf037c72625edc9a01ce13f145dd98df2820acd7`
- `comparison-proof.json`: `f4278b77010b55353b9e47913e9f665397f092279a3020f6e5d71d7cbccb0c2a`

Actual arm receipt identities (streaming response bodies are the actual SSE bytes):

- **text**: summary.json `65812f6eb50f81c6000c8fef9be9e02335b688f6805b066bf0794091b42c7556`; wire.jsonl `e32f86a0dc9d8c6785406c737d41bce75ac89d01cf96fe2f1a3b64deb0a584f3`; response-2.raw `eb0fbbf8673a6cae564945f08bda02c53ae5a133685b466da0eb177452c239d4`; response-3.raw `722b78e9bcc695aaa12ea463b16854c3958258ab6862b7e5414177682cce3219`; response-4.raw `45a4aa83de1cef149a013cd0d443e9ab1dcdbbdca06343b135968bd7bb59e82d`; response-5.raw `ac0f8d8907105500a48e7537eaceb2dc5a5a04c84087d5c05ca5a5565411bcc4`; journal `7d4ac60f5a8287d3348156630fdc8b2069adabcd57f281c69413f933dd89272b`; trace `f8788f4f4f2fd81583788f60bd055be195d0a845e6b66068f7dad814a3c84c08`.
- **native**: summary.json `267febe23165491ba4cf84e000240819857b28a5e822b49dabc71583e9145992`; wire.jsonl `e2109403c4fe19264f79fb6a568897dfaa0c5e5d7e21b401fe0f04e68f02bd97`; response-2.raw `e9b33793830a6414230ad67cb6a2f573ecc47d56304751c4a59cb48351e32f1e`; response-3.raw `591ce8deaf41dc8fc2d3f12465f38397cde629c8f284a3b89acfb42a022136ad`; response-4.raw `8b47bd9d0d3ecfe30620615c0825b6cad824622fd7a3d302e3693862145dbf68`; response-5.raw `aa9eb85480c734dc2eb06f86a0f5d487ef4bb8f0046edfb781f33a1c729a7ef5`; journal `f3a2fb6d331988cfb903289f37a24997c55ffb861670e9a8a21a398b70218b5c`; trace `d2656e9133f67e17f3c90cd861a3894afe9f0b5081876aa3f06c4f4869565cbd`.

### Independent Ministral checked-worklist follow-through pair

This final narrow comparison used the exact installed #54 package, same pinned Ministral model/runtime/template and practical text profile above, not another code change or parser experiment. One new independently frozen wayfinding-sign task, four turns, 256 output cap, 4096 context, temperature 0, seed 42, one CPU/batch thread, GPU layers 0, parallel one, 6.5 GiB prelaunch available-memory threshold, 1.5 GiB floor and 240 s wall per arm. Both text arms received identical explicit owner and existing configured check-index hints: `src/directions.js` must return E for east while preserving other directions and unknown behavior; `src/sign.js` must append the supplied direction's shared abbreviation to the exact original label instead of a hardcoded direction. Preserve exports, dependency and protected tests/config. Only the candidate received the opt-in reviewed worklist, prepared and validated by the installed offline CLI with a four-turn budget. One default and one worklist actual attempt, in that order, no retry or paid compute.

The frozen finite safe after-images, unchanged checks, external grade and constrained filesystem/command/approval guards were independently checked with 35 fixture controls including original, partial, hardcode and tamper negatives. Offline manifest preparation initially refused a preflight input; the correction, repeated byte-identical prepare output, explicit validate, both guard proofs and both scripted comparison proofs were retained and pinned before actual inference. The scripted proof showed default reopen after a failing verifier, worklist reopen while an owner was pending, and both modes could produce correct verified results within the same budget. That controlled mechanism proof is separate from the actual model outcomes. The finite guard can reject valid solutions outside its predeclared after-images and is not a general untrusted-code sandbox.

| Text arm | Observed owner changes | External grade | Forge terminal result / configured verification | Elapsed | Minimum available KiB |
| --- | --- | --- | --- | ---: | ---: |
| Default | 0; 4 turns / 6 actions | FAIL (1) | Exit 1, `ok:false`, uncompleted | 185.954 s | 5,573,188 |
| Checked worklist | 2 approved correct edits; 4 turns / 4 actions | PASS (0) | Exit 1, `ok:false`, `done:false`; both steps edited / awaiting check; configured verification not run | 152.362 s | 5,569,892 |

Candidate exact after-images: directions `0050663aa4e2bb347507bb3c020bfdd512d5f734fa70303e298d01a51948e1aa`, sign `3fb9c4f89570ce609a96ebc991c822ede27bdd7673054108fbd9f125475308c3`. Independent grade passed both actual changes. The original four-turn budget expired after the final edit before a model DONE; no configured Forge verifier invocation, both checked-worklist steps still awaited checks. Neither arm returned success. There was no premature DONE in the actual worklist arm, so it does not demonstrate the pending-owner reopen path exercised by the scripted proof. Protected inputs unchanged, no watchdog, both servers exit 0. This is evidence of code-level follow-through in one bounded held-out case, **not** a fully verified Forge task, general success-rate improvement, model ranking, or proof of automatic semantic planning. No automatic budget extension or retry; current worklist resume remains unsupported.

The next narrowly scoped question is whether the optional checked-worklist mode can safely finish its already-configured verification once when every reviewed owner has an actual current recorded edit at natural turn exhaustion. Verification must retain existing checks, confirmation, exact state and budget boundaries, no extra model call, no inferred success. Keep model completion and checked evidence distinct and preserve conservative incomplete exit until a separately reviewed contract exists. This is a design hypothesis only, not implemented here.

Frozen SHA-256: spec `c5e72862b05464f1a53136b3413f6a726254e7c4d1d502420040a5307ee13815`, aggregate actual receipt `e86100b92c5e5f9ea98fc67c8b36f1e4abd925a9b1e2ddca3297142b8364bf9c`. The document checkpoint independently matched all 121 actual evidence-file hashes and 172 frozen control hashes. Key frozen controls:

- `fixtures.json`: `0f473b1ff4c1143169d7219873e8eab3860d668fab5f208dc2b61eb96bf57ed9`
- `freeze.py`: `f181e722c64932f463de80e2dfaa219d6f0b6c01d8e8c4097bc127b2560dd8be`
- `grade.py`: `fb28b4346111d93067deb9de94dc63d8c7269ce9a12e233fb6c259a0b8eb5a24`
- `grade-sign.mjs`: `08bb5fbd97d5340805c4d5aed96035654e6b979a3781666e98e71644471817d6`
- `controls.py`: `41cf37159b18b6f36d6fa731da8c497beaa954ac9af023d2c90ae0b05471064e`
- `controls/receipt.json`: `239440150f7d0a7c6a599487aee124fd2f99e1543b04dae8aa3d6944ed8fa846`
- `guard.mjs`: `cdc4a7a5b6444cba42b227dc80389d64ce61655c4cec1051e1689380690de365`
- `launch.sh`: `8a2daa27f386b18bf539358ec66b820f0fcdbff179b672bf460f7cbcf6d87400`
- `guard-proof.mjs`: `917a58f06168631feb9f2ef65b0c59863c5a878bdcd221971c35d066dd7d7a33`
- `guard-B/proof.log`: `fc3a74c00fc5598c55a9b8d354daac91a34b30238ae57dd03c4bc3eb1a7dc290`
- `guard-C/proof.log`: `7c60dce79dc8d8e9b1f51a968b348c811cf5307f9cdff5b9b1ebb8637fb5d34a`
- `pair.py`: `874374050e7faab61ad2a5665dc265061a4fe5dc6a9cbf4522ec07efcb1e0996`
- `reviewed.json`: `c9615a264e1e30de9ab01ff35188e04d70c977669ccece785b65078510773c6c`
- `reviewed-repeat.json`: `c9615a264e1e30de9ab01ff35188e04d70c977669ccece785b65078510773c6c`
- `validate-4.json`: `6ac08d559e968f8d76df4a8d283d8b719b3e5dcdff49207474b1782a31244fb8`
- `comparison-proof.json`: `cc21996563ff6ef4b30f32293e82a8f18431c32b0e0014b145ca4973fe58c1be`

Actual arm receipt identities (streaming response bodies are actual SSE bytes):

- **default**: grade-results.json `5d9e368da1343da328279605a53bd150564fd3392e45126b7d3754160b078111`; response-2.raw `bbd460e1dd93e58c66478b365ad32ad9d8c412d1b2be1f37847103b7ab002362`; response-3.raw `407ee0c2cb81b2f15eb544b4f57477ebbe817c47d9311c60ced828ddf21dee4b`; response-4.raw `8761a73cc2ac24fbf567d01346dbdb68175e464f8ef44826027e5ea79a8631a8`; response-5.raw `de80b4a49eba33b91a72088beea8b8e0f762bb55d8d2a8afd282485d9624b702`; journal `53570d6dbbfe37a2cf918945a09322f3383d0f4a149be23b43139b269e6ab9ea`; trace `9f1ff852f5484ea093b99a76d719c42bf315a98ea766de085c41894cb577f84b`; summary.json `0dc907b41cb8228fe35135b9d0f1ddf5ee7c50444eaa79add21ecfc75d4f63ca`; wire.jsonl `bfddd8c7d3ae84124d95867c6591c5fe381100218a34a5e5aa5b38447514de4a`.
- **worklist**: grade-results.json `1353e69acff15171ae1806b098716a586276d3f6a7ccec88dfa28132c3b6fcb0`; response-2.raw `1d4ae8d2e2a219d94cdcf6acea036bad27913c6fccedadabbd1c3054dc0e914a`; response-3.raw `e5a621c986930b2b04fb8819d5a432c5bea75ae22cd26ff1bd10c637560d3c52`; response-4.raw `54fb42a5ae3b69a349af9ec2dac8a1f79b0e2ae1e6c5eb9c6842668ce93e3ee2`; response-5.raw `4c76eafc0c6304a81476499bbe8034dc5c4a184051c39c6530d68be3b1bd17c2`; journal `415be6e196addce479c9f2297c7b7bc6c3a6c269d2324506a460401be1064f99`; trace `ff078dd8d2e0f9b4ad81f7ca28f6e4ba932063b6a37911193b35d7faffd20138`; summary.json `17da8b279b580785a37d4552f056a09e97bd41e4cdf108cdf5e8fdaa11768471`; wire.jsonl `a1194b39f37a7a50238892f7b7ae08c713bb2b21998cda8810ad6d3afff908e9`.

### Bounded terminal check for reviewed worklists (offline mechanism)

Proposal SHA-256 `735ca7527d3a68aada33d2f823ad1979041bc2412aa10494c3feae23c28f9de2`.
The actual preceding pair demonstrated the code-level gap, not a completed
run. This limited follow-up can invoke the same existing configured gate once
at natural turn exhaustion, only after a successful final-turn reviewed owner
edit with all owners edited according to current recorded revisions. An
earlier failed/denied action, completion/reopen, stall, gate attempt,
cancellation, missing scope or stale state refuses eligibility. The same
commands, adapters, backend and two pass confirmations apply; a combined
300-second total deadline and original cancellation bound the added verification
time. No extra generation, inferred mutation, approval or retry. Report
checked status only after exact successful current evidence; keep incomplete
Forge exit 1 and model completion false. Ordinary explicit DONE and default
runs are unchanged. No real-model rerun, broad improvement or whole-task
qualification claim.

### Explicit guided existing-owner text editing (offline mechanism)

Proposal SHA-256 `09d113861d2014c50e42c204640e0bb22fd1bf5591e3a721ed1c828c27ffecc2`.
The varied-workflow failures motivate a narrowly scoped opt-in guided mode
for an existing reviewed worklist, not another automatic anchor repair.
One bounded exact numbered owner card per original turn, one strict
VIEW/PATCH/DONE command, immutable card and revision, selected globally unique
whole-line exact text converted to the existing guarded EditProposal (no
create/rewrite or marker fallback), normal approval and configured gate.
First slice excludes one-line files/whole-file ranges, long/large/linked/binary/
CRLF owners and non-text/non-worklist modes, no automatic default/model switch.
Actual text stream must provide one choice and one data line per complete
blank-separated event, explicit successful stop, DONE and clean EOF, no
late/malformed/duplicate/error frames; a separate 300s
deadline and existing cancellation apply, no additional generation/retry.
Preflight validates explicit task/context/output/owner and positive throughput
bounds before provider and refuses root project guidance, nonempty scope
guidance/skill directories or ambiguous paths using metadata only; the ordinary
reviewed worklist remains necessary for such projects. Ordinary catalog/health
requests are separate from the one-generation-per-turn limit.
Short prompts retain the original task, current owner status, one current
card and bounded factual prior outcome, not raw accumulated transcript.
No user data beyond reviewed owner cards sent by this mode; no new command or
mutation authority. See USING_FORGE.md for workflow and limitations.

Deterministic tests include byte-identical replay of all 17 old actual T/P/J
candidate response texts as refused guided parser inputs, not adapted or
reinterpreted edits. The subsequent exact #61 independent guided comparison is recorded in the
integrated handoff above: 0/2 in each mode, no coding benefit demonstrated.
No repeat or broad model ranking; guided mode remains experimental.

## No-paid-compute development and evaluation

1. Dot Cloud checkout only: `npm ci`, `npm run check`, `npm run build`, `npm pack --dry-run`, `node bin/forge replay bench/traces/`. No model keys required. All deterministic tests run before promotion, including negative controls.
2. Run `forge bench` against a local script or loopback scripted provider. External-agent `forge bench --agent` does not need a Forge endpoint or model discovery. Tests cover real subprocesses, task filesystem, verify, retry, lifecycle; classify harness regression independent of genuine model performance. Preserve per-case results and exact build, suite fingerprint and model/provider labels. Never represent scripted results as a local model score.
3. Live-model discovery only using an eligible open-weights model run locally on an already available CPU/GPU; preflight actual memory, disk, CPU/time and runtime first. Pin exact weights/digest, runtime version and context/tokens. Start one bounded task and stop if capacity/latency is infeasible. No purchases, third-party metered APIs, hosted provider credits, account upgrades or silently falling back to a cloud model. Free public GitHub standard CI can validate code when its availability and non-billing conditions are established, but no extra hosted compute dispatch is needed for mechanism iteration. If no genuine model is feasible in Cloud, keep the live-model gate **unrun** and queue an existing local machine for later authorized testing; continue offline work independently.
4. Metrics: independent completion/pass count with denominator, false-success and damaged cases, per-task failure class, retries/turns/actions only if observed, elapsed and actual token usage when available. Report infrastructure failure separately from model failure. Freeze comparison identities; changed judge means a new suite identity, never compare as if unchanged. Use repeated matched runs before claiming an improvement beyond observed variance.

The trusted judge snapshot prevents ordinary candidate edits from replacing its source; it does **not** isolate hostile arbitrary candidate code on a shared host. Only trusted synthetic controls execute here. Before qualifying untrusted external agents or model-generated code, use independently verified execution isolation; no weakened permission or verification gates.


### Held-out function-body experiment and ordinary run feedback (2027-01-01)

The unmerged body-only prototype at `98ac8f40da5b516da78d7165d0c20adf5458542b`
(parent `792e59c5dc89a2f5a081cf4603ecc4e594fab8b6`) passed 925 deterministic
checks plus five historical skips; its actual identical-package 7B paired
reservation-task trial did not demonstrate a coding benefit. Existing guided
editing exited 1 (91.55s), and body-only also exited 1 (52.84s). Both decoded
proposals omitted positive integer validation. Body repeated the rejected
proposal twice. The finite external guard rejected every afterimage; the
independent executable grader failed the unchanged starter in both arms,
not the generated code. Both protected fixtures remained unchanged; model
servers exited 0, relay errors were empty, no successful task or unsafe
mutation occurred. Frozen input hash
`95507061b7540f11e9e4b32ab5e5858f171e6bce66eaf8483d8648cde9c555e3`;
actual aggregate `5043595aa780e66260141ca6757745cdb5a23e8e813dbe4b6c8f0d9c20d6e671`;
indexed evidence archive SHA-256
`922c7fb3a0d0aeb3ced2522d62a5d9e4940a62b680059165fb14595dde16f141`.
Do not re-run this same task or expand the finite allowlist after seeing
output. Body mode remains experimental outside this candidate.

A separate user-facing improvement addresses the observable issue of
historical `finished ok` lines followed by failed verification and only a
usage footer. Ordinary human-readable headless workspace runs now close with
exit-aligned completion/verification/finalization status, recorded distinct
path count, a next step and the session-history route. No model, command,
approval, gate, final exit code, JSON/stream contract, or reviewed-worklist
behavior changes. This is a terminal usability change, not an improvement in
model coding accuracy. The existing interaction and evaluation research
([SWE-agent](https://arxiv.org/abs/2405.15793),
[GitHub CLI run-view reference](https://cli.github.com/manual/gh_run_view))
motivates clear observed state and actionable recovery; it does not prove
this specific change improves model outcomes. Next model-specific packet
must select a fresh task and independently verify requirement coverage.

### Predictable first-run model selection (2027-01-02)

The ordinary installed-style CLI reproduced an onboarding problem on a
trusted loopback catalog advertising an embedding-only ID before a coder.
Catalog-only doctor silently selected the first ID, ordinary doctor attempted
a completion against it, and ordinary streaming run sent two model-list GETs
then the same incorrect health request. This is a product selection failure,
not evidence of weak coding-model accuracy. Ollama documents the
[model-list API](https://docs.ollama.com/api/openai-models) and
[cloud model identifiers](https://docs.ollama.com/api/openai-retrieve-model);
OpenRouter documents a large, changing catalog with
[model capability and price metadata](https://www.openrouter.ai/docs/api/api-reference/models/list-all-models-and-their-properties).
Catalog order is therefore not evidence of intended cost or chat competence.

With no explicit model ID, auto-select exactly one distinct usable ID, or
return a catalog-confirmed setup error with the available IDs and selection
hint, without any generation request. The coding preflight also owns this
selection rather than doing an earlier duplicate catalog request; streaming
errors retain the existing contract-first shape. Explicit CLI, environment,
project and profile selection remain authoritative. Catalog-only doctor is
read-only, exit 2 on ambiguous selection, and lists IDs even when selection
is incomplete. No endpoint scanning, migration, model downloading, cloud
fallback, or pricing guarantee is added. This change does not qualify a new
model or replace independent verification of actual coding tasks.
