#!/usr/bin/env python3
"""Optional Linux/POSIX PTY acceptance for the built Forge CLI.

No model runtime, provider credentials, or external endpoint. All projects,
checks and sessions are disposable; only the explicitly new receipt directory
is retained. Run after npm run build. Not part of the cross-platform CI suite.
"""
import argparse
import errno
import hashlib
import http.server
import json
import os
from pathlib import Path
import pty
import re
import select
import shutil
import signal
import subprocess
import tempfile
import threading
import time

FORGE = Path(__file__).resolve().parents[1] / "bin" / "forge"
NODE = str(Path(found).resolve()) if (found := shutil.which("node")) else None
GIT = str(Path(found).resolve()) if (found := shutil.which("git")) else None
HELPER = "src/warehouse.js"
CALLER = "src/order.js"
BEFORE_HELPER = "export const capacity = 2;\nexport const label = 'unit';\n"
BEFORE_CALLER = (
    "import {capacity} from './warehouse.js';\n"
    "export function order(n){return capacity*n+1;}\nexport const unit = 'box';\n"
)
TASK = "Set warehouse capacity to four and order to shared capacity times input. Preserve labels, import and exports."
SIMPLE_TASK = "Set warehouse capacity to four. Preserve label."
NOTE = "Use actual capacity declaration, retain label and other exports."
NOTE_MESSAGE = {
    "role": "user",
    "content": "Terminal user clarification (original task, owners, checks and approvals unchanged): " + NOTE,
}
CHECK1 = (
    "import assert from 'node:assert/strict';import {appendFileSync} from 'node:fs';"
    "import {capacity,label} from './src/warehouse.js';appendFileSync('check.log','1\\n');"
    "assert.equal(capacity,4);assert.equal(label,'unit');"
)
CHECK2 = (
    "import assert from 'node:assert/strict';import {appendFileSync} from 'node:fs';"
    "import {order,unit} from './src/order.js';appendFileSync('check.log','2\\n');"
    "assert.equal(order(3),12);assert.equal(unit,'box');"
)
GRADE = (
    "import assert from 'node:assert/strict';import {capacity,label} from './src/warehouse.js';"
    "assert.equal(capacity,4);assert.equal(label,'unit');"
)
GRADE_BOTH = GRADE + (
    "import {order,unit} from './src/order.js';assert.equal(unit,'box');"
    "for(const n of [0,1,6,-3])assert.equal(order(n),4*n);"
)
CASES = [
    "positive", "phase", "terminal", "no-note", "ordinary", "context4096",
    "unsupported", "unsupported-native", "unsupported-json", "non-tty", "low-tpm",
    "invalid", "timeout", "eof", "cancel-pause", "stale", "stale-approval",
    "journal", "429", "cancel-generation", "cancel-check", "cancel-approval",
    "deny", "wrong-owner", "note-count", "partial", "check-fail", "reviewed-json", "reviewed-human", "default-human",
]


def sha(content):
    return hashlib.sha256(content.encode()).hexdigest()


def compact_json(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def edit(path, before, after, done=""):
    return (
        f"EDIT {path}\n<<<<<<< SEARCH\n{before}\n=======\n{after}\n>>>>>>> REPLACE"
        + (f"\nDONE {done}" if done else "")
    )


FIX1 = edit(HELPER, "export const capacity = 2;", "export const capacity = 4;")
FIX2 = edit(
    CALLER, "export function order(n){return capacity*n+1;}",
    "export function order(n){return capacity*n;}", "updated both",
)
BAD = edit(HELPER, "export const capacity = 99;", "export const capacity = 4;")


def sanitized_env(base):
    """No inherited API keys, provider overrides, proxies, trace paths or updater."""
    home, tmp = base / "home", base / "tmp"
    home.mkdir()
    tmp.mkdir()
    path = [str(Path(NODE).parent), str(Path(GIT).parent), *os.defpath.split(os.pathsep)]
    return {
        "PATH": os.pathsep.join(dict.fromkeys(path)),
        "HOME": str(home), "TMPDIR": str(tmp),
        "FORGE_AUTO_UPDATE": "0", "TERM": "dumb", "NO_COLOR": "1",
    }


def stop_child(child):
    """Give the CLI time to cancel its owned check process before forced cleanup."""
    if child.poll() is None:
        try:
            child.send_signal(signal.SIGINT)
            child.wait(timeout=7)
        except subprocess.TimeoutExpired:
            # The only scripted delayed child check has a finite 5s lifetime.
            try:
                os.killpg(child.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass
            child.wait(timeout=3)


def run_arm(case, out_dir):
    with tempfile.TemporaryDirectory(prefix="forge-assisted-") as disposable:
        base = Path(disposable)
        root = base / "project"
        root.mkdir()
        env = sanitized_env(base)
        simple = case == "context4096"
        task = SIMPLE_TASK if simple else TASK
        check2 = CHECK2 + ("\nawait new Promise(r=>setTimeout(r,5000));" if case == "cancel-check" else
                           "\nassert.fail('scripted check failure');" if case == "check-fail" else "")
        commands = [[NODE, "check1.mjs"]]
        protected = {"check1.mjs": CHECK1, "package.json": '{"type":"module"}'}
        steps = [{"id": "capacity", "goal": "Capacity four", "owners": [
            {"path": HELPER, "revision": sha(BEFORE_HELPER)},
        ], "checks": [0]}]
        if not simple:
            commands.append([NODE, "check2.mjs"])
            protected["check2.mjs"] = check2
            steps.append({"id": "order", "goal": "Multiply by input", "owners": [
                {"path": CALLER, "revision": sha(BEFORE_CALLER)},
            ], "checks": [1]})
        config = compact_json({"verify": commands})
        manifest = compact_json({
            "version": 1, "taskSha256": sha(task), "configSha256": sha(config),
            "protected": [
                {"path": name, "revision": sha(text)}
                for name, text in protected.items() if name.startswith("check")
            ],
            "steps": steps,
        })
        protected.update({"forge.json": config, "reviewed.json": manifest})
        files = {HELPER: BEFORE_HELPER, **protected}
        if not simple:
            files[CALLER] = BEFORE_CALLER
        for name, text in files.items():
            target = root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(text, encoding="utf-8")

        def grade():
            return subprocess.run(
                [NODE, "--input-type=module", "-e", GRADE if simple else GRADE_BOTH],
                cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, timeout=5, check=False,
            ).returncode

        assert grade() != 0
        requests, prompts, notes_at_dispatch = [], [], []
        streamed = 0

        def journal():
            paths = list((root / ".forge/sessions").glob("*.jsonl"))
            if not paths:
                return []
            try:
                return [json.loads(line) for line in paths[0].read_text().splitlines()]
            except (OSError, ValueError):
                return []

        def audits(events):
            return [e["audit"] for e in events if e["type"] == "assisted.audit"]

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self, *_args):
                pass

            def reply(self, status, body, content="application/json", extra=None):
                data = body.encode()
                self.send_response(status)
                self.send_header("Content-Type", content)
                self.send_header("Content-Length", str(len(data)))
                for key, value in (extra or {}).items():
                    self.send_header(key, value)
                self.end_headers()
                try:
                    self.wfile.write(data)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def do_GET(self):
                if self.path != "/v1/models":
                    return self.reply(404, "{}")
                requests.append("catalog")
                self.reply(200, compact_json({"data": [{"id": "scripted"}]}))

            def do_POST(self):
                nonlocal streamed
                size = int(self.headers.get("Content-Length", "0"))
                if self.path != "/v1/chat/completions" or not 0 < size <= 128 * 1024:
                    return self.reply(400, "{}")
                self.connection.settimeout(5)
                body = json.loads(self.rfile.read(size))
                assert body["model"] == "scripted"
                assert self.headers.get("Authorization") is None
                if not body["stream"]:
                    requests.append("health")
                    return self.reply(200, compact_json({"choices": [{"message": {"content": "OK"}}]}))
                requests.append("generation")
                streamed += 1
                prompts.append(body["messages"])
                notes_at_dispatch.append([a for a in audits(journal()) if a["kind"] == "note"])
                if case == "429":
                    return self.reply(429, "rate limit", extra={"Retry-After": "0"})
                if case == "cancel-generation":
                    time.sleep(4)
                fail_first = case in {
                    "positive", "phase", "journal", "stale", "invalid", "timeout",
                    "eof", "cancel-pause", "note-count",
                }
                seq = [BAD, FIX1, FIX2] if fail_first else [FIX1, FIX2]
                raw = seq[min(streamed - 1, len(seq) - 1)]
                if simple:
                    raw = FIX1 + "\nDONE updated capacity"
                if case == "note-count":
                    raw = "READ " + HELPER if streamed <= 3 else FIX1
                if case == "wrong-owner":
                    raw = edit(CALLER, "export const unit = 'box';", "export const unit = 'bad';")
                if case == "terminal":
                    raw = FIX1 if streamed == 1 else FIX2.replace("\nDONE updated both", "")

                def frame(text, reason=None):
                    return "data: " + compact_json({"choices": [{
                        "index": 0, "delta": {"content": text} if text else {},
                        "finish_reason": reason,
                    }]}) + "\n\n"

                self.reply(200, frame(raw) + frame("", "stop") + "data: [DONE]\n\n", "text/event-stream")

        server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.daemon_threads = True
        server_thread = threading.Thread(target=server.serve_forever, daemon=True)
        server_thread.start()
        args = [
            NODE, str(FORGE), "run", task, "--repo", str(root),
            "--url", f"http://127.0.0.1:{server.server_port}/v1", "--model", "scripted",
            "--context", "4096" if simple else "16384", "--max-tokens", "384",
            "--max-turns", "2" if case in ("terminal", "ordinary", "no-note", "check-fail", "reviewed-json", "reviewed-human", "default-human") else (
                "1" if case in ("wrong-owner", "429", "cancel-generation", "deny",
                               "stale-approval", "cancel-approval", "context4096", "partial") else "6"
            ), "--worklist", "reviewed.json",
        ]
        if case == "default-human":
            args = args[:-2] + ["--yes"]
        elif case in ("ordinary", "reviewed-json", "reviewed-human"):
            args += ["--yes"]
            if case != "reviewed-human":
                args += ["--stream-json" if case == "ordinary" else "--json"]
        else:
            args += ["--assist", "--assist-seconds", "2" if case == "timeout" else "12"]
        if case == "unsupported":
            args += ["--yes"]
        if case == "unsupported-native":
            args += ["--native"]
        if case == "unsupported-json":
            args += ["--json"]
        if case == "low-tpm":
            args += ["--tpm", "512"]

        output, visited = "", set()
        steering_prompts = approval_prompts = 0
        cancelled = False
        try:
            if case in ("non-tty", "ordinary", "reviewed-json", "reviewed-human", "default-human"):
                child = subprocess.Popen(
                    args, cwd=root, env=env, stdin=subprocess.DEVNULL,
                    stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, start_new_session=True,
                )
                try:
                    stdout, stderr = child.communicate(timeout=20)
                finally:
                    stop_child(child)
                code = child.returncode
                output = stdout + stderr
                if case == "non-tty":
                    assert code == 2 and not requests and grade() != 0
                    receipt = {"case": case, "exit": code, "requests": requests}
                    (out_dir / f"{case}.log").write_text(output)
                    (out_dir / f"{case}.json").write_text(json.dumps(receipt, indent=2))
                    return receipt
                if case == "default-human":
                    assert "Reviewed task:" not in stdout and "Assisted attempts:" not in stdout
                elif case == "reviewed-human":
                    assert "Reviewed task: verified at run end (exit 0)" in stdout
                    assert "capacity: checked — src/warehouse.js" in stdout
                    assert "order: checked — src/order.js" in stdout
                    assert "Assisted attempts:" not in stdout
                else:
                    final = json.loads(stdout) if case == "reviewed-json" else [
                        json.loads(line) for line in stdout.splitlines()
                    ][-1]["result"]
                    assert final["ok"] and final["state"]["done"] and final["state"]["ok"]
                    assert final["state"]["pendingApproval"] is None
                    assert "assisted" not in final and "Reviewed task:" not in stdout
                    assert [s["status"] for s in final["worklist"]["steps"]] == ["checked","checked"]
            else:
                fd, slave = pty.openpty()
                child = None
                try:
                    try:
                        child = subprocess.Popen(
                            args, cwd=root, env=env, stdin=slave, stdout=slave,
                            stderr=slave, start_new_session=True,
                        )
                    finally:
                        os.close(slave)
                except BaseException:
                    os.close(fd)
                    raise
                try:
                    begin = time.monotonic()

                    def send(line):
                        os.write(fd, line.encode())

                    while time.monotonic() - begin < 18:
                        if case == "cancel-generation" and streamed and not cancelled:
                            child.send_signal(signal.SIGINT)
                            cancelled = True
                        ready, _, _ = select.select([fd], [], [], .05)
                        if ready:
                            try:
                                chunk = os.read(fd, 65536)
                            except OSError as exc:
                                if exc.errno == errno.EIO:
                                    break
                                raise
                            if not chunk:
                                break
                            output += chunk.decode(errors="replace")
                            assert len(output) <= 2 * 1024 * 1024, "terminal output limit"
                        for match in re.finditer(
                            r"Assisted (steer|approval): (?:continue|approve) ([a-f0-9]{8})", output
                        ):
                            phase, token = match.groups()
                            if token in visited:
                                continue
                            visited.add(token)
                            if phase == "steer":
                                steering_prompts += 1
                                if case == "timeout":
                                    continue
                                if case == "eof":
                                    send("\x04")
                                    continue
                                if case == "cancel-pause":
                                    child.send_signal(signal.SIGINT)
                                    continue
                                if case == "stale":
                                    (root / "check1.mjs").write_text(CHECK1 + "\n// external change")
                                    send(f"continue {token}\n")
                                    continue
                                if case == "journal":
                                    file = next((root / ".forge/sessions").glob("*.jsonl"))
                                    file.rename(file.with_suffix(".bak"))
                                    file.mkdir()
                                    send(f"note {token} {NOTE}\n")
                                    continue
                                if case == "invalid":
                                    send("continue\nnote 11111111 nope\ncontinue 22222222\n")
                                    continue
                                if case == "note-count":
                                    if steering_prompts <= 2:
                                        send(f"note {token} {NOTE}\n")
                                    else:
                                        send(f"note {token} too many\n" * 3)
                                    continue
                                if case == "phase" and steering_prompts == 1:
                                    send(f"approve {token}\nnote {token} {NOTE}\n")
                                elif case == "positive" and steering_prompts == 1:
                                    send(f"note {token} {NOTE}\n")
                                else:
                                    send(f"continue {token}\n")
                            else:
                                approval_prompts += 1
                                if case == "stale-approval":
                                    (root / "check1.mjs").write_text(CHECK1 + "\n// external change")
                                if case == "cancel-approval":
                                    child.send_signal(signal.SIGINT)
                                elif case == "deny":
                                    send(f"deny {token}\n")
                                elif case == "phase" and approval_prompts == 1:
                                    send(f"note {token} cannot approve this\napprove {token}\n")
                                else:
                                    send(f"approve {token}\n")
                        if case == "cancel-check" and not cancelled and (root / "check.log").exists():
                            if "2" in (root / "check.log").read_text():
                                child.send_signal(signal.SIGINT)
                                cancelled = True
                        if child.poll() is not None and not ready:
                            break
                    code = child.wait(timeout=2)
                finally:
                    if child is not None:
                        stop_child(child)
                    os.close(fd)
        finally:
            server.shutdown()
            server.server_close()
            server_thread.join(timeout=2)

        events, independent = journal(), grade()
        audit = audits(events)
        checks = (root / "check.log").read_text().splitlines() if (root / "check.log").exists() else []
        mutations = [e["path"] for e in events if e["type"] == "mutation.committed"]
        decisions = [e["decision"] for e in events if e["type"] == "approval.resolved"]
        requested_ids = {e["id"] for e in events if e["type"] == "approval.requested"}
        manual_decisions = [
            e["decision"] for e in events if e["type"] == "approval.resolved" and e["id"] in requested_ids
        ]
        history = {}
        journal_paths = list((root / ".forge/sessions").glob("*.jsonl"))
        if events and journal_paths:
            jf = journal_paths[0]
            before = len(requests)
            for command in (("show",) if case == "default-human" else ("show", "continue")):
                result = subprocess.run(
                    [NODE, str(FORGE), command, jf.stem, "--repo", str(root)],
                    cwd=root, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                    timeout=5, text=True, check=False,
                )
                history[command] = result.returncode
                (out_dir / f"{case}-{command}.log").write_text(result.stdout + result.stderr)
            assert len(requests) == before and (case == "default-human" or history["continue"] == 2)
            assert history["show"] == (0 if code == 0 else 1)
            if case == "positive":
                snapshot = jf.read_text()
                truncated = [e for e in events if not (
                    e.get("type") == "assisted.audit" and e["audit"]["kind"] == "finished"
                )]
                jf.write_text("".join(json.dumps(e) + "\n" for e in truncated))
                result = subprocess.run(
                    [NODE, str(FORGE), "show", jf.stem, "--repo", str(root)],
                    cwd=root, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                    timeout=5, text=True, check=False,
                )
                history["interruptedShow"] = result.returncode
                jf.write_text(snapshot)
                assert result.returncode == 1

        receipt = {
            "case": case, "exit": code, "history": history, "requests": requests,
            "streamed": streamed, "steeringPrompts": steering_prompts,
            "approvalPrompts": approval_prompts, "decisions": decisions, "manualDecisions": manual_decisions, "grade": independent,
            "notesAtDispatch": notes_at_dispatch, "checks": checks, "mutations": mutations,
            "audit": audit, "protectedUnchanged": all(
                (root / name).read_text() == text for name, text in protected.items()
            ), "helperChanged": (root / HELPER).read_text() != BEFORE_HELPER,
            "callerChanged": not simple and (root / CALLER).read_text() != BEFORE_CALLER,
            "promptBytes": [len(compact_json(p).encode()) for p in prompts],
        }
        (out_dir / f"{case}.log").write_text(output)
        (out_dir / f"{case}.json").write_text(json.dumps(receipt, indent=2))
        (out_dir / f"{case}-prompts.json").write_text(json.dumps(prompts, indent=2))
        (out_dir / f"{case}-events.json").write_text(json.dumps(events, indent=2))
        print(case, code, requests, "grade", independent, flush=True)

        success_with_note = case in ("positive", "phase")
        if success_with_note or case in ("no-note", "ordinary", "reviewed-json", "reviewed-human"):
            assert code == independent == 0 and checks == ["1", "2", "1", "2"], receipt
            assert mutations == [HELPER, CALLER] and decisions == ["once", "once"]
            assert streamed == (3 if success_with_note else 2)
            assert len([e for e in events if e["type"] == "run.started"]) == 1
            assert any(e["type"] == "verification.finished" and e["passed"] for e in events)
            assert [e["ok"] for e in events if e["type"] == "run.finished"] == [True]
            assert not any(e["type"] in ("run.failed", "run.cancelled") for e in events)
            if success_with_note:
                assert prompts[1][-1] == NOTE_MESSAGE
                assert notes_at_dispatch[0] == [] and len(notes_at_dispatch[1]) == 1
                assert notes_at_dispatch[1][0] == {
                    "kind": "note", "afterTurn": 1, "source": "terminal-user", "text": NOTE,
                }
                assert len([a for a in audit if a["kind"] == "note"]) == 1
            elif case in ("ordinary", "reviewed-json", "reviewed-human"):
                assert not audit
            else:
                assert not any(a["kind"] == "note" for a in audit)
        elif case == "default-human":
            assert code == independent == 0 and mutations == [HELPER, CALLER] and not audit
            assert streamed == 2 and checks
        elif case == "terminal":
            assert code == 1 and independent == 0 and checks == ["1", "2", "1", "2"] and streamed == 2
        elif case.startswith("unsupported"):
            assert code == 2 and not requests
        elif case == "low-tpm":
            assert code == 1 and streamed == 0 and not receipt["helperChanged"]
        elif case == "context4096":
            # A small one-owner fixture tests practical conservative admission.
            if code == 0:
                assert independent == 0 and streamed == 1 and checks == ["1", "1"]
            else:
                assert code == 1 and streamed == 0 and not receipt["helperChanged"]
                assert "prompt" in output.lower() and ("context" in output.lower() or "original task" in output.lower())
        elif case == "partial":
            assert code == 1 and independent != 0 and mutations == [HELPER] and not checks
            assert "capacity: edited / awaiting check" in output and "order: pending" in output
        elif case == "check-fail":
            assert code == 1 and independent == 0 and mutations == [HELPER, CALLER]
            assert checks == ["1", "2"] and "Configured checks: last recorded verification failed; no verified final state." in output
        elif case == "cancel-check":
            assert code == 1 and checks in (["1", "2"], ["1", "2", "1", "2"]) and independent == 0
        else:
            assert code == 1 and independent != 0 and not receipt["helperChanged"] and not receipt["callerChanged"], receipt
            if case != "note-count":
                assert streamed == 1, receipt
        if case == "note-count":
            assert len([a for a in audit if a["kind"] == "note"]) == 2 and streamed == 3
            assert prompts[1][-1] == prompts[2][-1] == NOTE_MESSAGE
            assert [len(n) for n in notes_at_dispatch] == [0, 1, 2]
        if audit:
            finished = audit[-1]
            assert finished["kind"] == "finished"
            assert finished["attempts"] == streamed
            assert finished["notes"] == len([a for a in audit if a["kind"] == "note"])
            assert finished["approvals"] == manual_decisions.count("once")
            # Read-only decisions and ordinary scoped --yes approvals are not
            # terminal-user approval decisions.
            assert finished["denials"] == manual_decisions.count("deny")
            expected = "verified" if code == 0 else "checked-incomplete" if case == "terminal" else "incomplete"
            assert finished["outcome"] == expected
            assert history["show"] == (0 if expected == "verified" else 1)
            line = (f"Assisted attempts: {finished['attempts']}/" +
                    str(next(a["maxTurns"] for a in audit if a["kind"] == "started")) +
                    f"; notes: {finished['notes']}; approvals: {finished['approvals']}; "
                    f"denials: {finished['denials']}; elapsed: {finished['elapsedMs']/1000:.3f}s")
            assert output.count(line) == 1, receipt
            if code == 0:
                assert "Reviewed task: verified at run end (exit 0)" in output
            elif case == "terminal":
                assert "Reviewed task: checks passed; model completion missing (exit 1)" in output
            else:
                assert "Reviewed task: verified at run end" not in output
                assert "This run cannot resume" in output
            assert "Recorded committed paths: " + str(len(mutations)) in output
            if case in ("stale", "stale-approval", "cancel-pause", "cancel-check", "cancel-approval", "cancel-generation"):
                assert ("Reviewed task: stale reviewed state" in output or
                        "Reviewed task: cancelled" in output)
            if case == "low-tpm":
                assert "Configured checks: no current verification evidence." in output
        if case == "journal":
            backup = next((root / ".forge/sessions").glob("*.bak"))
            backup_events = [json.loads(line) for line in backup.read_text().splitlines()]
            assert not any(a["kind"] == "note" for a in audits(backup_events))
            assert notes_at_dispatch == [[]]
        if case == "terminal":
            assert not any(e["type"] == "run.finished" for e in events)
        if case == "cancel-check":
            assert any(e["type"] == "run.cancelled" for e in events)
        if case not in ("stale", "stale-approval"):
            assert receipt["protectedUnchanged"], receipt
        return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", required=True, type=Path, help="new receipt directory (must not exist)")
    parser.add_argument("--forge", type=Path, help="explicit locally installed package bin/forge (default: built checkout)")
    parser.add_argument("cases", nargs="*", choices=CASES, help="optional subset, defaults to all")
    args = parser.parse_args()
    if not __debug__:
        parser.error("assertions must remain enabled; do not run with -O")
    if os.name != "posix" or NODE is None or GIT is None:
        parser.error("POSIX PTY, Node and Git required")
    global FORGE
    if args.forge is not None:
        FORGE = args.forge.resolve(strict=True)
    if not (FORGE.parent.parent / "dist/cli.js").is_file():
        parser.error("build Forge with npm run build first")
    cases = args.cases or CASES
    if len(set(cases)) != len(cases):
        parser.error("duplicate cases would overwrite receipts")
    out_dir = args.out.resolve()
    out_dir.mkdir(exist_ok=False)
    results = [run_arm(case, out_dir) for case in cases]
    (out_dir / "aggregate.json").write_text(json.dumps({"pass": True, "results": results}, indent=2))


if __name__ == "__main__":
    main()
