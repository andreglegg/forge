import { type ChildProcessWithoutNullStreams, execFileSync, spawn } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { SessionStore } from "../src/session.js";

// Compile once into a disposable package, so the first CI `check` does not
// rely on an already-built dist. Each scenario runs the actual bin in another
// Node process, including package bootstrap, readline, provider and journal I/O.
let built = "";
beforeAll(() => {
  built = mkdtempSync(path.resolve("node_modules/.forge-session-cli-"));
  mkdirSync(path.join(built, "bin"));
  copyFileSync("bin/forge", path.join(built, "bin/forge"));
  copyFileSync("package.json", path.join(built, "package.json"));
  execFileSync(
    process.execPath,
    [
      path.resolve("node_modules/typescript/bin/tsc"),
      "-p",
      "tsconfig.build.json",
      "--outDir",
      path.join(built, "dist"),
    ],
    { timeout: 25_000 },
  );
});
afterAll(async () => {
  if (built) await rm(built, { recursive: true, force: true });
});

type Request = { messages: { role: string; content: string }[]; stream?: boolean };
async function fixture<T>(
  replies: string[],
  run: (root: string, url: string, requests: Request[]) => Promise<T>,
) {
  const root = await mkdtemp(path.join(tmpdir(), "forge-session-real-"));
  writeFileSync(path.join(root, "counter.txt"), "old\n");
  writeFileSync(
    path.join(root, "forge.json"),
    JSON.stringify({ verify: [[process.execPath, "verify.mjs"]] }),
  );
  writeFileSync(
    path.join(root, "verify.mjs"),
    "import {readFileSync,appendFileSync} from 'node:fs'; appendFileSync('verified','once\\n'); if(readFileSync('counter.txt','utf8')!=='new\\n') process.exit(1);",
  );
  const requests: Request[] = [];
  const server = createServer((req, res) => {
    if (req.url === "/v1/models") {
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ data: [{ id: "local-stub" }] }));
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Request;
      if (!body.stream) {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
        return;
      }
      requests.push(body);
      const content = replies.shift() ?? "DONE no change";
      res
        .writeHead(200, { "content-type": "text/event-stream" })
        .end(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("port");
    return await run(root, `http://127.0.0.1:${address.port}/v1`, requests);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(root, { recursive: true, force: true });
  }
}

class Cli {
  child: ChildProcessWithoutNullStreams;
  output = "";
  error = "";
  closed = false;
  readonly done: Promise<number | null>;
  constructor(root: string, url: string, args: string[]) {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([k]) => !k.startsWith("FORGE_")),
    );
    this.child = spawn(
      process.execPath,
      [
        path.join(built, "bin", "forge"),
        ...args,
        "--repo",
        root,
        "--url",
        url,
        "--model",
        "local-stub",
      ],
      { cwd: root, env: { ...env, FORGE_AUTO_UPDATE: "0" }, stdio: ["pipe", "pipe", "pipe"] },
    );
    this.child.stdout.setEncoding("utf8");
    this.child.stderr.setEncoding("utf8");
    this.child.stdout.on("data", (x) => {
      this.output += x;
    });
    this.child.stderr.on("data", (x) => {
      this.error += x;
    });
    this.done = new Promise((resolve, reject) => {
      this.child.on("error", reject);
      this.child.on("close", (code) => {
        this.closed = true;
        resolve(code);
      });
    });
  }
  send(text: string): number {
    const offset = this.output.length;
    this.child.stdin.write(`${text}\n`);
    return offset;
  }
  async wait(predicate: (output: string) => boolean, since = 0) {
    const limit = Date.now() + 8_000;
    while (!predicate(this.output.slice(since))) {
      if (this.closed || Date.now() > limit)
        throw new Error(`CLI stopped or timed out: ${this.output}\n${this.error}`);
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
  }
  async stop() {
    if (!this.closed) this.child.kill("SIGKILL");
    await this.done;
  }
}
const prompt = (out: string) => out.endsWith("› ");
const complete = (out: string) => out.includes("analysis complete") && prompt(out);
const approvalPrompt = (out: string) => out.endsWith("    > ");
const edit =
  "EDIT counter.txt\n<<<<<<< SEARCH\nold\n=======\nnew\n>>>>>>> REPLACE\nDONE changed counter";
const sessionPath = (root: string, id: string) =>
  path.join(root, ".forge", "sessions", `${id}.jsonl`);

async function withCli<T>(
  root: string,
  url: string,
  args: string[],
  body: (cli: Cli) => Promise<T>,
) {
  const cli = new Cli(root, url, args);
  try {
    return await body(cli);
  } finally {
    await cli.stop();
  }
}

describe("real CLI process restart", () => {
  test("legacy verification-interrupted journal is not reported as successful", async () =>
    fixture([], async (root, url, requests) => {
      const directory = path.join(root, ".forge", "sessions");
      mkdirSync(directory, { recursive: true });
      const records =
        [
          { type: "run.started", seq: 1, task: "legacy task" },
          { type: "turn.started", seq: 2, turn: 1 },
          { type: "run.finished", seq: 3, ok: true, summary: "done claimed" },
          { type: "verification.started", seq: 4, commands: ["legacy check"] },
        ]
          .map((record) => JSON.stringify(record))
          .join("\n") + "\n";
      writeFileSync(sessionPath(root, "legacy-pending"), records);
      await withCli(root, url, ["sessions"], async (cli) => {
        expect(await cli.done).toBe(0);
        expect(cli.output).toContain("verification interrupted");
      });
      await withCli(root, url, ["show", "legacy-pending"], async (cli) => {
        expect(await cli.done).toBe(1);
        expect(cli.output).toContain("verification interrupted");
      });
      await withCli(root, url, ["continue", "legacy-pending", "--read-only"], async (cli) => {
        await cli.wait(prompt);
        expect(cli.output).toContain("verification interrupted");
        cli.send("/exit");
        expect(await cli.done).toBe(0);
      });
      await withCli(root, url, ["--read-only"], async (cli) => {
        await cli.wait(prompt);
        await cli.wait(
          (out) => out.includes("verification interrupted") && prompt(out),
          cli.send("/resume legacy-pending"),
        );
        cli.send("/exit");
        expect(await cli.done).toBe(0);
      });
      expect(requests).toHaveLength(0);
      expect(readFileSync(sessionPath(root, "legacy-pending"), "utf8")).toBe(records);
    }));

  test("multiple interactive requests retain distinct journals; resume selects one without restoring raw traces", async () =>
    fixture(
      ["DONE first answer", "DONE second answer", "DONE review"],
      async (root, url, requests) => {
        let first = "";
        let prior = "";
        await withCli(root, url, ["--read-only"], async (cli) => {
          await cli.wait(prompt);
          await cli.wait(complete, cli.send("Explain first request"));
          const entries = new SessionStore(root).list();
          expect(entries).toHaveLength(1);
          first = entries[0]?.id ?? "";
          prior = readFileSync(sessionPath(root, first), "utf8");
          await cli.wait(complete, cli.send("Explain second request"));
          expect(new SessionStore(root).list().map((entry) => entry.task)).toEqual([
            "Explain second request",
            "Explain first request",
          ]);
          expect(readFileSync(sessionPath(root, first), "utf8")).toBe(prior);
          expect(readdirSync(path.join(root, ".forge", "traces"))).toHaveLength(2);
          cli.send("/exit");
          expect(await cli.done).toBe(0);
        });
        // Old builds could leave unrelated extra raw turns in this filename. They
        // are evidence, not instructions: the selected journal wins.
        writeFileSync(
          path.join(root, ".forge", "traces", `${first}.jsonl`),
          '{"raw":"TRACE_SECRET_SECOND_SESSION"}\n',
        );
        await withCli(root, url, ["continue", first, "--read-only"], async (cli) => {
          await cli.wait(prompt);
          expect(cli.output).toContain(`resumed ${first}: 1 recorded turns`);
          expect(new SessionStore(root).list()).toHaveLength(2);
          await cli.wait(complete, cli.send("Review recovered request"));
          cli.send("/exit");
          expect(await cli.done).toBe(0);
        });
        const sent =
          requests
            .at(-1)
            ?.messages.map((m) => m.content)
            .join("\n") ?? "";
        expect(sent).toContain('Prior request: "Explain first request"');
        expect(sent).not.toContain("Explain second request");
        expect(sent).not.toContain("TRACE_SECRET_SECOND_SESSION");
        expect(readFileSync(sessionPath(root, first), "utf8")).toBe(prior);
        expect(new SessionStore(root).list()).toHaveLength(3);
      },
    ));
  test("kill at approval, resume in fresh process, require new approval and commit exactly once", async () =>
    fixture([edit, edit, "DONE recovered review"], async (root, url, requests) => {
      let interrupted = "";
      let evidence = "";
      await withCli(root, url, [], async (cli) => {
        await cli.wait(prompt);
        await cli.wait(approvalPrompt, cli.send("Change the counter to new"));
        interrupted = new SessionStore(root).list()[0]?.id ?? "";
        evidence = readFileSync(sessionPath(root, interrupted), "utf8");
        expect(evidence).toContain('"type":"approval.requested"');
        expect(readFileSync(path.join(root, "counter.txt"), "utf8")).toBe("old\n");
        await cli.stop();
      });
      let committed = "";
      await withCli(root, url, ["resume", interrupted], async (cli) => {
        await cli.wait(prompt);
        expect(cli.output).toContain("pending approval not restored");
        await cli.wait(
          (out) => out.includes("nothing standing") && prompt(out),
          cli.send("/approvals"),
        );
        expect(readFileSync(path.join(root, "counter.txt"), "utf8")).toBe("old\n");
        await cli.wait(approvalPrompt, cli.send("Finish the previous request"));
        const sent =
          requests
            .at(-1)
            ?.messages.map((m) => m.content)
            .join("\n") ?? "";
        expect(sent).toContain('Prior request: "Change the counter to new"');
        expect(sent).toContain("approval pending; not reusable");
        expect(readFileSync(path.join(root, "counter.txt"), "utf8")).toBe("old\n");
        await cli.wait((out) => out.includes("turn ·") && prompt(out), cli.send("a"));
        const store = new SessionStore(root);
        committed = store.list()[0]?.id ?? "";
        expect(store.list()[0]?.committed).toBe(1);
        expect(store.list()[0]?.ok).toBe(true);
        expect(readFileSync(path.join(root, "counter.txt"), "utf8")).toBe("new\n");
        cli.send("/exit");
        expect(await cli.done).toBe(0);
      });
      const verified = readFileSync(path.join(root, "verified"), "utf8");
      expect(verified.length).toBeGreaterThan(0);
      const committedEvidence = readFileSync(sessionPath(root, committed), "utf8");
      await withCli(root, url, ["continue", committed, "--read-only"], async (cli) => {
        await cli.wait(prompt);
        expect(cli.output).toContain("historical verification passed");
        await cli.wait(complete, cli.send("Review completed work"));
        cli.send("/exit");
        expect(await cli.done).toBe(0);
      });
      expect(readFileSync(sessionPath(root, interrupted), "utf8")).toBe(evidence);
      expect(readFileSync(sessionPath(root, committed), "utf8")).toBe(committedEvidence);
      expect(readFileSync(path.join(root, "counter.txt"), "utf8")).toBe("new\n");
      expect(readFileSync(path.join(root, "verified"), "utf8")).toBe(verified);
      expect(new SessionStore(root).list().reduce((sum, s) => sum + s.committed, 0)).toBe(1);
    }));
});
