import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { main } from "../src/cli.js";

const original = "export function add(a, b) {\n  return a + b;\n}\n";
const subtract = "export function subtract(a, b) {\n  return a - b;\n}\n";
const recorded = readFileSync(
  path.resolve("tests/fixtures/qwen25-05b-premature-done.jsonl"),
  "utf8",
)
  .trim()
  .split("\n")
  .map((line) => (JSON.parse(line) as { raw: string }).raw);

async function run(
  args: string[],
  replies: readonly string[],
  verifyExpected = false,
  plain = false,
) {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-mode-completion-")));
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src/math.js"), original);
  writeFileSync(path.join(root, "package.json"), JSON.stringify({ type: "module" }));
  writeFileSync(
    path.join(root, "forge.json"),
    JSON.stringify({ verify: [[process.execPath, "verify.mjs"]] }),
  );
  writeFileSync(
    path.join(root, "verify.mjs"),
    `import {writeFileSync} from 'node:fs';writeFileSync('verifier-ran','yes');${verifyExpected ? "import {subtract} from './src/math.js'; if(subtract(8,3)!==5) process.exit(1);" : "process.exit(1);"}`,
  );
  let turns = 0;
  const server = createServer((req, res) => {
    if (req.method === "GET" && req.url === "/v1/models") {
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ data: [{ id: "scripted-local" }] }));
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (body.stream !== true) {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
        return;
      }
      const content = replies[turns++] ?? "DONE repeated";
      res
        .writeHead(200, { "content-type": "text/event-stream" })
        .end(`data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (typeof address !== "object" || address === null) throw new Error("no port");
  const out: string[] = [];
  const err: string[] = [];
  try {
    const code = await main(
      [
        ...args,
        "--repo",
        root,
        "--url",
        `http://127.0.0.1:${address.port}/v1`,
        "--model",
        "scripted-local",
        "--yes",
        "--max-turns",
        "4",
        ...(plain ? [] : ["--json"]),
      ],
      { out: (t) => out.push(t), err: (t) => err.push(t) },
    );
    return {
      code,
      turns,
      output: out.join("\n"),
      error: err.join("\n"),
      result: plain ? null : JSON.parse(out.join("\n")),
      math: readFileSync(path.join(root, "src/math.js"), "utf8"),
      verifierRan: existsSync(path.join(root, "verifier-ran")),
      unexpectedRun: existsSync(path.join(root, "unexpected-run")),
    };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await rm(root, { recursive: true, force: true });
  }
}

describe("completion matches the selected permission mode", () => {
  test.each([
    ["plan", "Plan how to add subtract in src/math.js"],
    ["run", "Explain src/math.js", "--read-only"],
  ])("%s completes a read-backed analysis despite a failing verifier", async (...args) => {
    const outcome = await run(args, [
      "READ src/math.js\n",
      "DONE add exports the sum; use a separate subtract function and test it\n",
    ]);
    expect(outcome.code, outcome.error + outcome.output).toBe(0);
    expect(outcome.result).toMatchObject({
      ok: true,
      mode: args[0] === "plan" ? "plan" : "read-only",
      verification: { status: "not-run", reason: "analysis-only mode" },
      state: { committed: [], ok: true },
      focusedVerification: [],
    });
    expect(outcome.turns).toBe(2);
    expect(outcome.math).toBe(original);
    expect(outcome.verifierRan).toBe(false);
  });
  test("human output identifies analysis completion, not code verification", async () => {
    const outcome = await run(
      ["plan", "Plan a change"],
      ["DONE inspect and add subtract with tests\n"],
      false,
      true,
    );
    expect(outcome.code).toBe(0);
    expect(outcome.output).toContain("plan mode: analysis complete; code verification not run");
    expect(outcome.verifierRan).toBe(false);
  });
  test("read-only mode still refuses attempted commands and edits even with --yes", async () => {
    const outcome = await run(
      ["run", "Explain math without changing it", "--read-only"],
      [
        "EDIT src/math.js\n<<<<<<< SEARCH\nreturn a + b;\n=======\nreturn a - b;\n>>>>>>> REPLACE\nRUN node -e require('node:fs').writeFileSync('unexpected-run','bad')\n",
        "DONE no changes made; add sums two numbers\n",
      ],
    );
    expect(outcome.code).toBe(0);
    expect(outcome.result).toMatchObject({ mode: "read-only", state: { committed: [] } });
    expect(outcome.math).toBe(original);
    expect(outcome.unexpectedRun).toBe(false);
    expect(outcome.verifierRan).toBe(false);
  });
  test("retained real 0.5B false-DONE trace still fails workspace with exactly two turns", async () => {
    const outcome = await run(
      ["run", "add a subtract function to src/math.js, exported like the existing one"],
      recorded,
    );
    expect(outcome.code).toBe(1);
    expect(outcome.result).toMatchObject({
      ok: false,
      mode: "workspace",
      state: { committed: [], ok: false, summary: expect.stringContaining("nothing committed") },
      usage: { actions: 0 },
    });
    expect(outcome.turns).toBe(2);
    expect(outcome.math).toBe(original);
    expect(outcome.verifierRan).toBe(false);
  });
  test("workspace with a real edit still invokes the independent verifier", async () => {
    const outcome = await run(
      ["run", "add a subtract function to src/math.js, exported like the existing one"],
      [
        `EDIT src/math.js\n<<<<<<< SEARCH\n${original.trimEnd()}\n=======\n${original}${subtract.trimEnd()}\n>>>>>>> REPLACE\n`,
        `DONE subtract added\n`,
      ],
      true,
    );
    expect(outcome.code, outcome.output).toBe(0);
    expect(outcome.result).toMatchObject({
      ok: true,
      mode: "workspace",
      state: { committed: [expect.objectContaining({ path: "src/math.js" })] },
    });
    expect(outcome.math).toContain(subtract.trim());
    expect(outcome.verifierRan).toBe(true);
  });
  test("human workspace output explains incomplete runs without suggesting a blind retry", async () => {
    const outcome = await run(
      ["run", "add a subtract function to src/math.js"],
      recorded,
      false,
      true,
    );
    expect(outcome.code).toBe(1);
    expect(outcome.output).toContain("Run outcome: incomplete (exit 1)");
    expect(outcome.output).toContain("Configured checks: no final verification evidence.");
    expect(outcome.output).toContain("Recorded committed paths: 0");
    expect(outcome.output).toContain("Review the recorded failure before starting a new task.");
    expect(outcome.output).toContain("History: forge show");
    expect(outcome.math).toBe(original);
    expect(outcome.verifierRan).toBe(false);
  });
  test("human workspace output distinguishes checks passing from a model's completion claim", async () => {
    const outcome = await run(
      ["run", "add a subtract function to src/math.js"],
      [
        `EDIT src/math.js\n<<<<<<< SEARCH\n${original.trimEnd()}\n=======\n${original}${subtract.trimEnd()}\n>>>>>>> REPLACE\n`,
        "DONE subtract added\n",
      ],
      true,
      true,
    );
    expect(outcome.code).toBe(0);
    expect(outcome.output).toContain("Run outcome: completed with configured checks (exit 0)");
    expect(outcome.output).toContain(
      "Configured checks: passed at run end (not a current-state guarantee).",
    );
    expect(outcome.output).toContain("Recorded committed paths: 1");
    expect(outcome.math).toContain(subtract.trim());
    expect(outcome.verifierRan).toBe(true);
  });
  test("human workspace output preserves failed checks after a model completion is reopened", async () => {
    const outcome = await run(
      ["run", "add a subtract function to src/math.js"],
      [
        `EDIT src/math.js\n<<<<<<< SEARCH\n${original.trimEnd()}\n=======\n${original}${subtract.trimEnd()}\n>>>>>>> REPLACE\n`,
        "DONE subtract added\n",
        "DONE subtract added\n",
        "DONE subtract added\n",
      ],
      false,
      true,
    );
    expect(outcome.code).toBe(1);
    expect(outcome.output).toContain("Run outcome: incomplete (exit 1)");
    expect(outcome.output).toContain(
      "Configured checks: last recorded check failed; no verified final state.",
    );
    expect(outcome.output).toContain("Recorded committed paths: 1");
    expect(outcome.math).toContain(subtract.trim());
    expect(outcome.verifierRan).toBe(true);
  });
  test("human workspace output does not advertise verification after a model-only read-back", async () => {
    const outcome = await run(
      ["run", "add a subtract function to src/math.js", "--no-verify"],
      [
        `EDIT src/math.js\n<<<<<<< SEARCH\n${original.trimEnd()}\n=======\n${original}${subtract.trimEnd()}\n>>>>>>> REPLACE\n`,
        "DONE subtract added\n",
        "DONE the actual source contains subtract\n",
      ],
      false,
      true,
    );
    expect(outcome.code).toBe(0);
    expect(outcome.output).toContain("completed without configured check evidence (exit 0)");
    expect(outcome.output).toContain("run independent checks");
    expect(outcome.output).not.toContain("passed at run end");
    expect(outcome.verifierRan).toBe(false);
  });
});
