# Forge v0.3: trustworthy local coding

Status: development plan, not a published version. Baseline: `ad983a3d6281f7cca21c123fb5e98926ad7ee206` (0.2.2 public alpha). Keep the current CLI, local-first/provider-neutral architecture, permission model, journals and explicit promotion. No default paid service or cloud fallback.

## Product outcome

A developer with a small local model can install Forge, choose a working local endpoint, give a bounded real-project task, see the plan and justified edits, recover from failures or restart, and receive either independently verified changes or an honest explanation of why the work is incomplete. Prior work already ships indexing, static relationships, symbol/caller lookup for TypeScript/JS, focused tests, bounded verification retries, isolated worktrees, Docker/Podman, MCP and stdio client support. Do not reinvent those mechanisms.

## Evidence, not feature volume

- Historical 30B project trials succeeded on 14 existing-repo tasks but hit false-green generated tests and missed a flaky root cause. The previous greenfield judge accepted an in-memory-only store because all calls were made inside one process. Fix the measurement before optimizing the model.
- Historical Qwen3.5 9B Polyglot baseline: 74/225; earlier paired hosted runs scored 81/225 and 66/225. These aren't fresh results; score spread means a single improvement is not evidence. Reuse matched tasks, model identity, seed/config, harness fingerprint and actual independent verifier results. Keep historical receipts unchanged.
- `bench/traces/` and scripted loopback HTTP providers let us regress the harness at zero inference cost. Replay conversion is not model coding capability. Missing tool telemetry is unknown, never zero.
- A bounded CPU smoke on the baseline used local llama.cpp with Qwen2.5-Coder-0.5B Q4 and achieved about 27–29 tokens/s. A tiny edit task took 6.8s/two model turns; the model attempted DONE twice without an edit, Forge correctly returned `ok=false`, and independent grading failed. This is evidence of a working free loopback path and honest refusal, not qualification of 7–9B models or aggregate model quality.

## Ordered delivery slices

| Slice | Acceptance evidence |
| --- | --- |
| 0. Trusted measurement (first implementation) | Benchmark greenfield store judged beyond candidate workspace: fresh-process reopen, distinct stable ids, persisted task text and completion, failed/deleted state rejection, repeated real tests, missing judge error, score identity includes trusted judge bytes. Existing legacy suite tasks retain their old contracts. |
| 1. Local model setup (implemented; mechanism verification) | `doctor`/profiles reports endpoint, advertised model/context, timeout and actionable correction without paid fallback. Add local offline rehearsal of first project using scripted providers; test genuine first-run, connection failure, wrong model, rejected tool output and successful verified edit. |
| 2. Real-project reliability | Select existing small TypeScript/JS monorepo, Python project and greenfield fixture cases; add independent invariant/guard and adversarial controls. Fix biggest reproducible failure classes via typed mechanisms (bounded reads, exact edit/revision, safe retry and focused verification). One coherent change per tested PR; no indiscriminate prompt/turn expansion. |
| 3. Resume and UX | Drive clean CLI subprocess across interruptions and restarts; preserve task state, approvals, recovery evidence, explicit pending action, and verify no duplicated writes. Shorter task/verification summary, actionable failure hints and lightweight onboarding with documented local examples. |
| 4. Project intelligence | Add TypeScript path aliases, package/export/workspace resolution in bounded incremental steps; evaluate real deep cross-file tasks. Python and Go discovery adapters follow only when proven. |
| 5. Release candidate | Compare current baseline and candidate on identical real-model task set. Confirm actual external test and no new regressions, no false-success in controlled cases, and user-visible smoke via installed package dry-run. Review security, docs and compatibility. Keep release/publish separate. |

## No-paid-compute development and evaluation

1. Dot Cloud checkout only: `npm ci`, `npm run check`, `npm run build`, `npm pack --dry-run`, `node bin/forge replay bench/traces/`. No model keys required. All deterministic tests run before promotion, including negative controls.
2. Run `forge bench` against a local script or loopback scripted provider. External-agent `forge bench --agent` does not need a Forge endpoint or model discovery. Tests cover real subprocesses, task filesystem, verify, retry, lifecycle; classify harness regression independent of genuine model performance. Preserve per-case results and exact build, suite fingerprint and model/provider labels. Never represent scripted results as a local model score.
3. Live-model discovery only using an eligible open-weights model run locally on an already available CPU/GPU; preflight actual memory, disk, CPU/time and runtime first. Pin exact weights/digest, runtime version and context/tokens. Start one bounded task and stop if capacity/latency is infeasible. No purchases, third-party metered APIs, hosted provider credits, account upgrades or silently falling back to a cloud model. Free public GitHub standard CI can validate code when its availability and non-billing conditions are established, but no extra hosted compute dispatch is needed for mechanism iteration. If no genuine model is feasible in Cloud, keep the live-model gate **unrun** and queue an existing local machine for later authorized testing; continue offline work independently.
4. Metrics: independent completion/pass count with denominator, false-success and damaged cases, per-task failure class, retries/turns/actions only if observed, elapsed and actual token usage when available. Report infrastructure failure separately from model failure. Freeze comparison identities; changed judge means a new suite identity, never compare as if unchanged. Use repeated matched runs before claiming an improvement beyond observed variance.

The trusted judge snapshot prevents ordinary candidate edits from replacing its source; it does **not** isolate hostile arbitrary candidate code on a shared host. Only trusted synthetic controls execute here. Before qualifying untrusted external agents or model-generated code, use independently verified execution isolation; no weakened permission or verification gates.
