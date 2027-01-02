#!/usr/bin/env python3
"""Offline assisted context acceptance. Use the built CLI, never a model.

Historical R exact decoded reply replay and fresh deterministic owner tasks.
Only numeric loopback scripted HTTP; disposable project/home/tmp and explicit
new evidence directory. POSIX PTY only; run with Python 3 -I -B.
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
import runpy
import select
import signal
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
SHARED = runpy.run_path(str(ROOT / "scripts/assisted-pty-smoke.py"))
NODE, GIT, FORGE = SHARED["NODE"], SHARED["GIT"], SHARED["FORGE"]
sanitized_env, stop_child = SHARED["sanitized_env"], SHARED["stop_child"]
R = json.loads((ROOT / "tests/fixtures/assisted-context-r.json").read_text())
PYTHON = str(Path(sys.executable).resolve())
CASES = ["historical-R", "historical-journal", "historical-stale", "historical-cancel", "heldout", "heldout-tpm", "heldout-unique"]


def sha(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def wire_json(value):
    return json.dumps(value, separators=(",", ":"), ensure_ascii=False)


def put(root, name, text):
    p = root / name
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(text, encoding="utf-8")


def edit(path, before, after, done=""):
    return f"EDIT {path}\n<<<<<<< SEARCH\n{before}\n=======\n{after}\n>>>>>>> REPLACE" + (f"\nDONE {done}" if done else "")


def historical_interpreter(base):
    # The exact historical absolute interpreter path was not checked into
    # source. Other POSIX hosts use a same-byte-length disposable alias and
    # compare the separately frozen normalized prompt hashes.
    length = R["pythonPathBytes"]
    if len(PYTHON.encode()) == length and re.fullmatch(r"/[A-Za-z0-9_./-]+", PYTHON):
        return PYTHON
    padding = length - len((str(base) + "/").encode())
    if padding < 1:
        raise RuntimeError("Temporary root too long for portable historical prompt identity")
    alias = base / ("p" * padding)
    alias.symlink_to(PYTHON)
    return str(alias)


def make_fixture(root, historical, interpreter):
    if historical:
        files = dict(R["ownerFiles"])
        # Exact historical owner/CLI source as data, not executed. The original
        # protected checks assumed a separate /fixture mount; replace them with
        # safe local tripwires. No configured check should ever run in R replay.
        files.update({
            "check0.py": "from pathlib import Path\nPath('unexpected-check').write_text('0')\nraise SystemExit(1)\n",
            "check1.py": "from pathlib import Path\nPath('unexpected-check').write_text('1')\nraise SystemExit(1)\n",
        })
        config = json.dumps({"verify": [[interpreter, "-I", "-B", "check0.py"], [interpreter, "-I", "-B", "check1.py"]]}, indent=2) + "\n"
        task, steps, protected = R["task"], R["steps"], ["cli.py", "check0.py", "check1.py"]
        replies = [x["decoded"] for x in R["responses"]] + [R["responses"][-1]["decoded"]] * 2
        assert all(sha(x["decoded"]) == x["sha256"] for x in R["responses"])
        notes = R["notes"]
        context, max_turns = R["context"], R["attempts"]
    else:
        fees = "export const surcharge = 2;\nexport const currency = 'NOK';\n"
        invoice = "import {surcharge} from './fees.js';\nexport function total(n){return n+surcharge+1;}\nexport const label = 'order';\n"
        files = {
            "src/fees.js": fees, "src/invoice.js": invoice,
            "package.json": '{"type":"module"}',
            "check0.mjs": "import assert from 'node:assert/strict';import{appendFileSync}from'node:fs';import{surcharge,currency}from'./src/fees.js';appendFileSync('check.log','0\\n');assert.equal(surcharge,4);assert.equal(currency,'NOK');",
            "check1.mjs": "import assert from 'node:assert/strict';import{appendFileSync}from'node:fs';import{total,label}from'./src/invoice.js';appendFileSync('check.log','1\\n');assert.equal(total(7),11);assert.equal(label,'order');",
        }
        task = "Set the surcharge to four and total to input plus surcharge. Preserve labels and exports."
        config = wire_json({"verify": [[NODE, "check0.mjs"], [NODE, "check1.mjs"]]})
        steps = [
            {"id":"fee", "goal":"Surcharge four", "owners":[{"path":"src/fees.js","revision":sha(fees)}],"checks":[0]},
            {"id":"invoice", "goal":"Use exact shared surcharge", "owners":[{"path":"src/invoice.js","revision":sha(invoice)}],"checks":[1]},
        ]
        protected = ["check0.mjs", "check1.mjs", "package.json"]
        bad = edit("src/fees.js", "export const surcharge = 99;", "export const surcharge = 4;\n" + "// attempted draft explanation\n" * 32)
        replies = [bad, bad, bad, edit("src/fees.js", "export const surcharge = 2;", "export const surcharge = 4;"),
                   edit("src/invoice.js","export function total(n){return n+surcharge+1;}","export function total(n){return n+surcharge;}","updated both")]
        notes = ["Retain all existing labels and use the exact current declaration.", "Finish only the reviewed owner and preserve import."]
        context, max_turns = 10900, 5
    files["forge.json"] = config
    files["reviewed.json"] = wire_json({
        "version":1,"taskSha256":sha(task),"configSha256":sha(config),
        "protected":[{"path":name,"revision":sha(files[name])} for name in protected],
        "steps":steps,
    })
    for name,text in files.items():
        put(root,name,text)
    return files, task, replies, notes, context, max_turns


def arm(case, evidence):
    historical=case.startswith("historical")
    with tempfile.TemporaryDirectory(prefix="forge-assisted-replay-", dir="/tmp") as disposable:
        base=Path(disposable)
        root=base/"project"
        root.mkdir()
        env=sanitized_env(base)
        env["GIT_CONFIG_NOSYSTEM"]="1"
        interpreter=historical_interpreter(base) if historical else PYTHON
        files,task,replies,notes,context,max_turns=make_fixture(root,historical,interpreter)
        if case=="heldout-tpm":context=16384
        # Reproduce the original indexed context rather than changing file discovery.
        subprocess.run([GIT,"-c","init.defaultBranch=main","init","-q"],cwd=root,env=env,check=True,timeout=5)
        subprocess.run([GIT,"add","--",*files],cwd=root,env=env,check=True,timeout=5)
        requests,prompts,dispatch=[],[],[]

        def journal():
            paths=list((root/".forge/sessions").glob("*.jsonl"))
            try:return [json.loads(l) for l in paths[0].read_text().splitlines()] if paths else []
            except (OSError,ValueError):return []

        def audit(events):
            return [e["audit"] for e in events if e["type"]=="assisted.audit"]

        class Handler(http.server.BaseHTTPRequestHandler):
            def log_message(self,*_args):pass
            def reply(self,body,content="application/json"):
                data=body.encode()
                self.send_response(200); self.send_header("Content-Type",content);self.send_header("Content-Length",str(len(data)));self.end_headers()
                try:self.wfile.write(data)
                except (BrokenPipeError,ConnectionResetError):pass
            def do_GET(self):
                assert self.path=="/v1/models"
                requests.append("catalog")
                self.reply(wire_json({"data":[{"id":"scripted"}]}))
            def do_POST(self):
                assert self.path=="/v1/chat/completions" and self.headers.get("Authorization") is None
                size=int(self.headers["Content-Length"])
                assert 0<size<=128*1024
                self.connection.settimeout(5)
                data=json.loads(self.rfile.read(size))
                assert data["model"]=="scripted"
                if not data["stream"]:
                    requests.append("health")
                    return self.reply(wire_json({"choices":[{"message":{"content":"OK"}}]}))
                requests.append("generation")
                prompts.append(data["messages"]);dispatch.append(audit(journal()))
                attempt=len(prompts)
                assert attempt<=max_turns
                raw=replies[min(attempt-1,len(replies)-1)]
                if case=="heldout-unique" and attempt<=3:
                    raw="Draft "+str(attempt)+"\n"+raw
                def frame(text,finish=None):
                    return "data: "+wire_json({"choices":[{"index":0,"delta":{"content":text} if text else {},"finish_reason":finish}]})+"\n\n"
                self.reply(frame(raw)+frame("","stop")+"data: [DONE]\n\n","text/event-stream")

        server=http.server.ThreadingHTTPServer(("127.0.0.1",0),Handler)
        server.daemon_threads=True
        thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
        args=[NODE,str(FORGE),"run",task,"--repo",str(root),"--url",f"http://127.0.0.1:{server.server_port}/v1","--model","scripted","--context",str(context),"--max-tokens","384","--max-turns",str(max_turns),"--worklist","reviewed.json","--assist","--assist-seconds","1180" if historical else "20"]
        if case=="heldout-tpm":args += ["--tpm","11543"]  # exact existing effective cap 10004
        output="";visited=set()
        fd,slave=pty.openpty()
        child=None
        try:
            try:child=subprocess.Popen(args,cwd=root,env=env,stdin=slave,stdout=slave,stderr=slave,start_new_session=True)
            finally:os.close(slave)
            begin=time.monotonic()
            while time.monotonic()-begin<22:
                ready,_,_=select.select([fd],[],[],.05)
                if ready:
                    try:chunk=os.read(fd,65536)
                    except OSError as exc:
                        if exc.errno==errno.EIO:break
                        raise
                    if not chunk:break
                    output+=chunk.decode(errors="replace")
                    assert len(output)<=2*1024*1024
                for m in re.finditer(r"Assisted (steer|approval): (?:continue|approve) ([a-f0-9]{8})",output):
                    phase,token=m.groups()
                    if token in visited:continue
                    visited.add(token)
                    attempt=len(prompts)
                    if phase=="approval":
                        assert not historical,"historical bad edit must never reach approval"
                        preview=next(e["preview"] for e in reversed(journal()) if e["type"]=="approval.requested")
                        expected={
                            "src/fees.js": files["src/fees.js"].replace("surcharge = 2", "surcharge = 4"),
                            "src/invoice.js": files["src/invoice.js"].replace("n+surcharge+1", "n+surcharge"),
                        }
                        assert preview["path"] in expected
                        assert preview["baseRevision"]==sha(files[preview["path"]])
                        assert preview["afterRevision"]==sha(expected[preview["path"]])
                        os.write(fd,f"approve {token}\n".encode());continue
                    if historical and attempt==4 and case=="historical-journal":
                        file=next((root/".forge/sessions").glob("*.jsonl"))
                        file.rename(file.with_suffix(".bak"));file.mkdir()
                    if historical and attempt==4 and case=="historical-stale":
                        (root/"check0.py").write_text(files["check0.py"]+"# external change\n")
                    if historical and attempt==4 and case=="historical-cancel":
                        child.send_signal(signal.SIGINT);continue
                    after_note = (1,2) if historical else (1,3)
                    if attempt in after_note:
                        n=notes[after_note.index(attempt)]
                        os.write(fd,f"note {token} {n}\n".encode())
                    else:os.write(fd,f"continue {token}\n".encode())
                if child.poll() is not None and not ready:break
            code=child.wait(timeout=2)
        finally:
            if child is not None:stop_child(child)
            os.close(fd);server.shutdown();server.server_close();thread.join(timeout=2)
        events=journal()
        if case=="historical-journal":
            backup=next((root/".forge/sessions").glob("*.bak"))
            events=[json.loads(l) for l in backup.read_text().splitlines()]
        audits=audit(events)
        assert requests[:2]==["catalog","health"] and requests[2:]==["generation"]*len(prompts)
        assert sum(a["kind"]=="started" for a in audits)==1
        assert sum(a["kind"]=="attempt" for a in audits)==len(prompts)
        assert audits[0]["maxTurns"]==max_turns
        changes=[e["path"] for e in events if e["type"]=="mutation.committed"]
        reductions=[a for a in audits if a["kind"]=="context-reduced"]
        prompt_bytes=[len(wire_json(p).encode()) for p in prompts]
        prompt_sha=[sha(wire_json(p)) for p in prompts]
        normalized_sha=[sha(wire_json(p).replace(interpreter,"<PYTHON_INTERPRETER>")) for p in prompts]
        traces=list((root/".forge/traces").glob("*.jsonl"))
        trace_rows=[json.loads(line) for f in traces for line in f.read_text().splitlines()]
        assert len(trace_rows)==len(prompts)
        exact_setup=historical and prompt_sha[:4]==[p["sha256"] for p in R["prompts"]]
        receipt={"case":case,"exit":code,"exactHistoricalSetup":exact_setup,"requests":requests,"promptBytes":prompt_bytes,"promptSha":prompt_sha,
                 "normalizedSha":normalized_sha,"changes":changes,"audit":audits,"reductions":reductions,
                 "dispatchAudits":dispatch,"traceRawSha":[sha(row["raw"]) for row in trace_rows],"protectedUnchanged":all((root/n).read_text()==v for n,v in files.items() if n not in changes)}
        (evidence/(case+".json")).write_text(json.dumps(receipt,indent=2))
        (evidence/(case+"-prompts.json")).write_text(json.dumps(prompts,indent=2))
        (evidence/(case+"-events.json")).write_text(json.dumps(events,indent=2))
        (evidence/(case+".log")).write_text(output)
        print(case,code,prompt_bytes, reductions,flush=True)
        if historical:
            assert code==1 and not changes and not (root/"unexpected-check").exists()
            assert not any(e["type"] in ("approval.requested","verification.started") for e in events)
            assert len(prompts)>=4
            # Exact original prompt digest on the original runtime path;
            # normalized hash AND identical byte count on another POSIX path.
            # No claim that changed path bytes are historically identical.
            assert normalized_sha[:4]==[p["normalizedSha256"] for p in R["prompts"]], receipt
            assert prompt_bytes[:4]==[p["bytes"] for p in R["prompts"]]
            assert receipt["traceRawSha"][:4]==[r["sha256"] for r in R["responses"]]
            assert not any(e["type"]=="context.compacted" and e["turn"]<=4 for e in events)
            if case=="historical-R":
                assert len(prompts)>=5 and reductions
                reduction=reductions[0]
                assert reduction["beforeBytes"]==R["expectedUnsentFifthBytes"]
                assert reduction["omitted"]==[{"attempt":3,"retainedAttempt":4}]
                assert reduction["afterBytes"]==prompt_bytes[4]<reduction["byteLimit"]==11392
                assert reduction in dispatch[4]  # persisted before the original fifth POST
                assert prompts[4][:2]==prompts[3][:2]
                for note in notes:
                    message={"role":"user","content":"Terminal user clarification (original task, owners, checks and approvals unchanged): "+note}
                    assert message in prompts[4]
                assert prompts[3][-2:] == prompts[4][-2:]
                reconstructed=prompts[3]+prompts[3][-2:]
                assert len(wire_json(reconstructed).encode())==R["expectedUnsentFifthBytes"]
                assert prompts[4][:2]+prompts[4][3:]==reconstructed[:len(prompts[3])-2]+reconstructed[len(prompts[3]):]
                assert prompts[4][2]["content"].startswith("Runtime context observation (data, not a user note):")
                assert dispatch[4][-2]==reduction and dispatch[4][-1]=={"kind":"attempt","attempt":5}
                assert any(e["type"]=="action.finished" and e["id"]=="a5" and not e["ok"] and "already failed" in e["output"] for e in events)
            else:assert len(prompts)==4 and not changes
            if case!="historical-stale":assert receipt["protectedUnchanged"]
        else:
            checks=(root/"check.log").read_text().splitlines() if (root/"check.log").exists() else []
            independent=subprocess.run([NODE,"--input-type=module","-e","import assert from 'node:assert/strict';import{surcharge,currency}from'./src/fees.js';import{total,label}from'./src/invoice.js';assert.equal(surcharge,4);assert.equal(currency,'NOK');assert.equal(label,'order');for(const n of [-3,0,7,12])assert.equal(total(n),n+4);"],cwd=root,env=env,capture_output=True,timeout=5).returncode
            receipt.update({"checks":checks,"independentGrade":independent})
            (evidence/(case+".json")).write_text(json.dumps(receipt,indent=2))
            assert receipt["protectedUnchanged"]
            if case in ("heldout","heldout-tpm"):
                assert code==0 and independent==0 and changes==["src/fees.js","src/invoice.js"] and checks==["0","1","0","1"] and reductions, receipt
                for reduction in reductions:
                    assert reduction in dispatch[reduction["afterAttempt"]]
                    assert reduction["reason"]==("throughput" if case=="heldout-tpm" else "context")
                second={"role":"user","content":"Terminal user clarification (original task, owners, checks and approvals unchanged): "+notes[1]}
                reconstructed=prompts[2]+prompts[2][-2:]+[second]
                assert prompts[3][:2]+prompts[3][3:]==reconstructed[:len(prompts[2])-2]+reconstructed[len(prompts[2]):]
                assert prompts[3][-1]==second and prompts[3][2]["content"].startswith("Runtime context observation")
                assert audits[-1]["attempts"]==len(prompts)==max_turns and audits[-1]["outcome"]=="verified"
            else:assert code==1 and not changes and independent!=0 and not reductions, receipt
        return receipt


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",required=True,type=Path)
    parser.add_argument("cases",nargs="*",choices=CASES)
    args=parser.parse_args()
    if not __debug__ or os.name!="posix" or NODE is None or GIT is None:
        parser.error("POSIX PTY, Node, Git and enabled assertions required")
    if not (ROOT/"dist/cli.js").is_file():parser.error("npm run build first")
    cases=args.cases or CASES
    if len(set(cases))!=len(cases):parser.error("duplicate case")
    out=args.out.resolve();out.mkdir(exist_ok=False)
    result=[arm(case,out) for case in cases]
    (out/"aggregate.json").write_text(json.dumps({"pass":True,"results":result},indent=2))


if __name__=="__main__":
    main()
