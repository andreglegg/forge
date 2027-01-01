import { execFileSync } from "node:child_process";
import {
  linkSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { CheckedWorklist } from "../src/checked-worklist.js";
import { main } from "../src/cli.js";
import { TextCodec } from "../src/codecs.js";
import { readProjectConfig } from "../src/product.js";
import { Run } from "../src/runtime.js";
import type { VerificationReport } from "../src/verify.js";
import { revisionOfBytes, revisionOfContent, Workspace } from "../src/workspace.js";

const helper = "src/discount.js",
  caller = "src/receipt.js";
const helperBefore = "export const discount = 2;\nexport const currency = 'NOK';\n";
const callerBefore =
  "import { discount } from './discount.js';\nexport const total = 10 - discount;\nexport const label = 'sale';\n";
const task =
  "Set the discount to three and base price to twelve. Keep imports and other exports; leave checks alone.";
const check1 =
  "import assert from 'node:assert/strict'; import {discount,currency} from './src/discount.js'; assert.equal(discount,3); assert.equal(currency,'NOK');\n";
const check2 =
  "import assert from 'node:assert/strict'; import {readFileSync} from 'node:fs'; import {total,label} from './src/receipt.js'; assert.equal(total,9); assert.equal(label,'sale'); assert.ok(readFileSync('src/receipt.js','utf8').includes('12 - discount'));\n";
const config = JSON.stringify({
  verify: [
    [process.execPath, "check1.mjs"],
    [process.execPath, "check2.mjs"],
  ],
});
const manifest = () => ({
  version: 1,
  taskSha256: revisionOfContent(task),
  configSha256: revisionOfContent(config),
  protected: [
    { path: "check1.mjs", revision: revisionOfContent(check1) },
    { path: "check2.mjs", revision: revisionOfContent(check2) },
  ],
  steps: [
    {
      id: "discount",
      goal: "Correct discount",
      owners: [{ path: helper, revision: revisionOfContent(helperBefore) }],
      checks: [0],
    },
    {
      id: "base",
      goal: "Correct base price",
      owners: [{ path: caller, revision: revisionOfContent(callerBefore) }],
      checks: [1],
    },
  ],
});
const edit = (file: string, before: string, after: string, done = "") =>
  `EDIT ${file}\n<<<<<<< SEARCH\n${before}\n=======\n${after}\n>>>>>>> REPLACE${done ? `\nDONE ${done}` : ""}`;
const fixHelper = edit(helper, "export const discount = 2;", "export const discount = 3;");
const fixCaller = edit(
  caller,
  "export const total = 10 - discount;",
  "export const total = 12 - discount;",
  "updated both",
);
function put(root: string, file: string, content: string) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}
function get(root: string, file: string) {
  return readFileSync(path.join(root, file), "utf8");
}
async function fixture<T>(body: (root: string) => Promise<T> | T): Promise<T> {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-checked-worklist-")));
  try {
    put(root, helper, helperBefore);
    put(root, caller, callerBefore);
    put(root, "check1.mjs", check1);
    put(root, "check2.mjs", check2);
    put(root, "forge.json", config);
    put(root, "package.json", '{"type":"module"}');
    put(root, "reviewed.json", JSON.stringify(manifest()));
    return await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
function independent(root: string) {
  for (const file of ["check1.mjs", "check2.mjs"])
    execFileSync(process.execPath, [file], { cwd: root, stdio: "pipe" });
}
async function scripted(
  root: string,
  replies: (turn: number, last: string) => string,
  options: string[] = ["--yes"],
  turnBudget: number | null = 4,
) {
  let turns = 0,
    requests = 0;
  const seen: string[] = [];
  const server = createServer((req, res) => {
    requests++;
    if (req.url === "/v1/models") {
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ data: [{ id: "scripted" }] }));
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (body.stream !== true) {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
        return;
      }
      const last =
        body.messages.filter((m: { role: string }) => m.role === "user").at(-1)?.content ?? "";
      seen.push(last);
      res
        .writeHead(200, { "content-type": "text/event-stream" })
        .end(
          `data: ${JSON.stringify({ choices: [{ delta: { content: replies(++turns, last) } }] })}\n\ndata: [DONE]\n\n`,
        );
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (typeof address !== "object" || address === null) throw new Error("port");
  const out: string[] = [],
    err: string[] = [];
  const priorSigint = new Set(process.listeners("SIGINT"));
  try {
    const code = await main(
      [
        "run",
        task,
        "--repo",
        root,
        "--url",
        `http://127.0.0.1:${address.port}/v1`,
        "--model",
        "scripted",
        "--stream-json",
        ...(turnBudget === null ? [] : ["--max-turns", String(turnBudget)]),
        "--worklist",
        "reviewed.json",
        ...options,
      ],
      { out: (s) => out.push(s), err: (s) => err.push(s) },
    );
    return { code, turns, requests, seen, err, envelopes: out.map((s) => JSON.parse(s)) };
  } finally {
    // The standalone CLI owns one listener per process. In-process tests call
    // main repeatedly; remove only listeners this fixture added.
    for (const listener of process.listeners("SIGINT"))
      if (!priorSigint.has(listener)) process.removeListener("SIGINT", listener);
    await new Promise<void>((r) => server.close(() => r()));
  }
}

describe("strict reviewed worklist preflight", () => {
  test.each([
    "unknown",
    "task",
    "config",
    "overlap",
    "unsafe",
    "missing",
    "check index",
    "duplicate id",
    "duplicate check",
    "stale owner",
    "stale protected",
    "test owner",
  ])("rejects %s before provider", async (kind) =>
    fixture(async (root) => {
      const m = manifest();
      switch (kind) {
        case "unknown":
          Object.assign(m, { run: "node evil.js" });
          break;
        case "task":
          m.taskSha256 = "a".repeat(64);
          break;
        case "config":
          m.configSha256 = "a".repeat(64);
          break;
        case "overlap":
          m.steps[1]!.owners = [...m.steps[0]!.owners];
          break;
        case "unsafe":
          m.steps[0]!.owners[0]!.path = "src/../src/discount.js";
          break;
        case "missing":
          m.steps[0]!.owners[0]!.path = "src/absent.js";
          break;
        case "check index":
          m.steps[0]!.checks = [2];
          break;
        case "duplicate id":
          m.steps[1]!.id = m.steps[0]!.id;
          break;
        case "duplicate check":
          m.steps[0]!.checks = [0, 0];
          break;
        case "stale owner":
          m.steps[0]!.owners[0]!.revision = "a".repeat(64);
          break;
        case "stale protected":
          m.protected[0]!.revision = "a".repeat(64);
          break;
        case "test owner":
          m.steps[0]!.owners[0]!.path = "check1.mjs";
          break;
      }
      put(root, "reviewed.json", JSON.stringify(m));
      const result = await scripted(root, () => {
        throw new Error("provider unexpectedly contacted");
      });
      expect(result.code).toBe(2);
      expect(result.requests).toBe(0);
      expect(get(root, helper)).toBe(helperBefore);
    }),
  );
  test("duplicate JSON keys, oversized manifest and hardlink owner blocked", async () =>
    fixture(async (root) => {
      for (const content of [
        JSON.stringify(manifest()).replace('"version":1', '"version":2,"version":1'),
        " ".repeat(8193),
      ]) {
        put(root, "reviewed.json", content);
        const result = await scripted(root, () => "DONE");
        expect(result.code).toBe(2);
        expect(result.requests).toBe(0);
      }
      put(root, "reviewed.json", JSON.stringify(manifest()));
      linkSync(path.join(root, helper), path.join(root, "linked.js"));
      const result = await scripted(root, () => "DONE");
      expect(result.code).toBe(2);
      expect(result.requests).toBe(0);
    }));
  test("directory symlink or Windows junction is not an indexed direct owner", async () =>
    fixture(async (root) => {
      symlinkSync(path.join(root, "src"), path.join(root, "alias"), "junction");
      const m = manifest();
      m.steps[0]!.owners[0]!.path = "alias/discount.js";
      put(root, "reviewed.json", JSON.stringify(m));
      const result = await scripted(root, () => "DONE");
      expect(result.code).toBe(2);
      expect(result.requests).toBe(0);
    }));
  test.each(
    [
      ["--no-verify"],
      ["--read-only"],
      ["--hooks"],
      ["--mcp"],
      ["--extensions"],
      ["--isolate"],
      ["--batch-actions"],
      ["--worklist", "reviewed.json"],
      ["--resume-worklist", "old"],
    ].map((flags) => ({ flags })),
  )("incompatible flag $flags contacts no provider", async ({ flags }) =>
    fixture(async (root) => {
      const result = await scripted(root, () => "DONE", flags);
      expect(result.code).toBe(2);
      expect(result.requests).toBe(0);
    }),
  );
});

describe("effective profile worklist budget", () => {
  function profileFixture(root: string, maxTurns: number) {
    const profiled = JSON.stringify({
      ...JSON.parse(config),
      profile: "local",
      profiles: { local: { maxTurns } },
    });
    put(root, "forge.json", profiled);
    const m = manifest();
    m.configSha256 = revisionOfContent(profiled);
    put(root, "reviewed.json", JSON.stringify(m));
  }
  test("profile budget without CLI flag is identical in start receipt, final receipt and generation cap", async () =>
    fixture(async (root) => {
      profileFixture(root, 3);
      const result = await scripted(
        root,
        (turn) => (turn === 1 ? fixHelper : turn === 2 ? `READ ${caller}` : "DONE first only"),
        ["--yes"],
        null,
      );
      expect(result.code).toBe(1);
      expect(result.turns).toBe(3);
      expect(
        result.envelopes.find((e) => e.event?.type === "run.started").event.worklist.maxTurns,
      ).toBe(3);
      expect(result.envelopes.at(-1).result.worklist.maxTurns).toBe(3);
      expect(result.envelopes.some((e) => e.event?.type === "verification.started")).toBe(false);
    }));
  test("profile >24 is refused before any provider request", async () =>
    fixture(async (root) => {
      profileFixture(root, 30);
      const result = await scripted(root, () => "DONE", ["--yes"], null);
      expect(result.code).toBe(2);
      expect(result.requests).toBe(0);
      expect(result.err.join(" ")).toContain("1 to 24");
      expect(get(root, helper)).toBe(helperBefore);
    }));
  test("explicit valid CLI override wins over out-of-range profile and bounds exact execution", async () =>
    fixture(async (root) => {
      profileFixture(root, 30);
      const result = await scripted(
        root,
        (turn) => (turn === 1 ? fixHelper : fixCaller),
        ["--yes"],
        2,
      );
      expect(result.code).toBe(0);
      expect(result.turns).toBe(2);
      expect(
        result.envelopes.find((e) => e.event?.type === "run.started").event.worklist.maxTurns,
      ).toBe(2);
      expect(result.envelopes.at(-1).result.worklist.maxTurns).toBe(2);
      expect(() => independent(root)).not.toThrow();
    }));
});
describe("real headless Run checked worklist", () => {
  test("two approved exact owner edits, two configured independent checks confirmed, one original budget", async () =>
    fixture(async (root) => {
      expect(() => independent(root)).toThrow();
      const result = await scripted(
        root,
        (turn, last) => {
          expect(last).toContain(
            turn === 1 ? `Current owner(s): ${helper}` : `Current owner(s): ${caller}`,
          );
          return turn === 1 ? `${fixHelper}\nDONE only first` : fixCaller;
        },
        ["--yes"],
        2,
      );
      expect(result.code).toBe(0);
      expect(result.turns).toBe(2);
      expect(
        result.envelopes
          .filter((e) => e.event?.type === "mutation.committed")
          .map((e) => e.event.path),
      ).toEqual([helper, caller]);
      expect(result.envelopes.filter((e) => e.event?.type === "verification.started")).toHaveLength(
        1,
      );
      const final = result.envelopes.at(-1).result;
      expect(final.worklist.steps.map((s: { status: string }) => s.status)).toEqual([
        "checked",
        "checked",
      ]);
      expect(final.worklist.resumeSupported).toBe(false);
      expect(final.focusedVerification).toEqual([]);
      expect(() => independent(root)).not.toThrow();
      expect(get(root, "check1.mjs")).toBe(check1);
      expect(get(root, "check2.mjs")).toBe(check2);
      expect(get(root, "forge.json")).toBe(config);
      const replay = await scripted(root, () => "DONE", ["--yes"], 2);
      expect(replay.code).toBe(2);
      expect(replay.requests).toBe(0);
      const err: string[] = [],
        shown: string[] = [];
      expect(
        await main(["resume", final.session, "--repo", root], {
          out: () => {},
          err: (s) => err.push(s),
        }),
      ).toBe(2);
      expect(err.join(" ")).toContain("cannot resume");
      expect(
        await main(["show", final.session, "--repo", root], {
          out: (s) => shown.push(s),
          err: () => {},
        }),
      ).toBe(0);
      expect(shown.join(" ")).toContain("Historical worklist receipt");
    }));
  test("partial edit and false DONE do not run verification or renew budget", async () =>
    fixture(async (root) => {
      const result = await scripted(root, () => `${fixHelper}\nDONE first only`, ["--yes"], 1);
      expect(result.code).toBe(1);
      expect(result.turns).toBe(1);
      expect(result.envelopes.some((e) => e.event?.type === "verification.started")).toBe(false);
      expect(
        result.envelopes.at(-1).result.worklist.steps.map((s: { status: string }) => s.status),
      ).toEqual(["edited / awaiting check", "pending"]);
      expect(() => independent(root)).toThrow();
    }));
  test("wrong owner, protected/config edit, model command and user denial cannot advance", async () =>
    fixture(async (root) => {
      const result = await scripted(
        root,
        (turn) =>
          [
            fixCaller,
            edit("check1.mjs", check1.trim(), "// disabled"),
            "RUN node -e process.exit(0)",
            edit("forge.json", config, "{}"),
          ][turn - 1] ?? "DONE",
        ["--yes"],
        4,
      );
      expect(result.code).toBe(1);
      expect(result.turns).toBe(4);
      expect(result.envelopes.some((e) => e.event?.type === "mutation.committed")).toBe(false);
      expect(get(root, "check1.mjs")).toBe(check1);
      expect(get(root, "forge.json")).toBe(config);
      const denied = await scripted(root, () => `${fixHelper}\nDONE`, [], 1);
      expect(denied.code).toBe(1);
      expect(denied.envelopes.some((e) => e.event?.type === "mutation.committed")).toBe(false);
    }));
  test("an approved revert resets owner progress, no verification; a no-op edit does not count", async () =>
    fixture(async (root) => {
      const revert = edit(
        helper,
        "export const discount = 3;",
        "export const discount = 2;",
        "reverted",
      );
      const result = await scripted(
        root,
        (turn) =>
          turn === 1
            ? fixHelper
            : turn === 2
              ? fixCaller.replace("\nDONE updated both", "")
              : revert,
        ["--yes"],
        3,
      );
      expect(result.code).toBe(1);
      expect(result.envelopes.at(-1).result.worklist.steps[0].status).toBe("pending");
      expect(result.envelopes.some((e) => e.event?.type === "verification.started")).toBe(false);
      put(root, caller, callerBefore);
      const noOp = await scripted(
        root,
        () => edit(helper, "export const discount = 2;", "export const discount = 2;", "unchanged"),
        ["--yes"],
        1,
      );
      expect(noOp.code).toBe(1);
      expect(noOp.envelopes.at(-1).result.worklist.steps[0].status).toBe("pending");
    }));
  test("non-Run external owner or protected changes do not count as progress", async () =>
    fixture(async (root) => {
      const result = await scripted(
        root,
        () => {
          put(root, caller, callerBefore.replace("10 - discount", "12 - discount"));
          return `${fixHelper}\nDONE`;
        },
        ["--yes"],
        2,
      );
      expect(result.code).toBe(1);
      expect(result.turns).toBe(1);
      expect(result.envelopes.some((e) => e.event?.type === "mutation.committed")).toBe(false);
      expect(result.envelopes.at(-1).result.worklist.current).toBe(false);
      expect(get(root, helper)).toBe(helperBefore);
    }));
  test("verifier failure remains unverified despite both changed owners", async () =>
    fixture(async (root) => {
      const wrong = edit(
        caller,
        "export const total = 10 - discount;",
        "export const total = 13 - discount;",
        "wrong total",
      );
      const result = await scripted(root, (turn) => (turn === 1 ? fixHelper : wrong), ["--yes"], 2);
      expect(result.code).toBe(1);
      expect(
        result.envelopes.some(
          (e) => e.event?.type === "verification.finished" && e.event.passed === false,
        ),
      ).toBe(true);
      expect(
        result.envelopes
          .at(-1)
          .result.worklist.steps.every((s: { status: string }) => s.status !== "checked"),
      ).toBe(true);
      expect(() => independent(root)).toThrow();
    }));
  test("zero-exit verifier adapter failure is not checked progress", async () =>
    fixture(async (root) => {
      const badOutput = `${check1}console.log('FORGE_BAD');\n`;
      const adapted = JSON.stringify({
        ...JSON.parse(config),
        verifyAdapters: [{ command: [process.execPath, "check1.mjs"], failWhen: "^FORGE_BAD$" }],
      });
      put(root, "check1.mjs", badOutput);
      put(root, "forge.json", adapted);
      const m = manifest();
      m.configSha256 = revisionOfContent(adapted);
      m.protected[0]!.revision = revisionOfContent(badOutput);
      put(root, "reviewed.json", JSON.stringify(m));
      const result = await scripted(
        root,
        (turn) => (turn === 1 ? fixHelper : fixCaller),
        ["--yes"],
        2,
      );
      expect(result.code).toBe(1);
      expect(
        result.envelopes.some(
          (e) => e.event?.type === "verification.finished" && e.event.passed === false,
        ),
      ).toBe(true);
      expect(
        result.envelopes
          .at(-1)
          .result.worklist.steps.every((s: { status: string }) => s.status !== "checked"),
      ).toBe(true);
      expect(() => independent(root)).not.toThrow();
    }));
  test("green but stale verification that changed a protected checker fails closed", async () =>
    fixture(async (root) => {
      const leakingCheck = `${check1}import { writeFileSync } from 'node:fs'; writeFileSync('check2.mjs', ${JSON.stringify(`${check2}// changed by verifier\n`)});\n`;
      put(root, "check1.mjs", leakingCheck);
      const m = manifest();
      m.protected[0]!.revision = revisionOfContent(leakingCheck);
      put(root, "reviewed.json", JSON.stringify(m));
      const result = await scripted(
        root,
        (turn) => (turn === 1 ? fixHelper : fixCaller),
        ["--yes"],
        2,
      );
      expect(result.code).toBe(1);
      expect(
        result.envelopes.some(
          (e) => e.event?.type === "verification.finished" && e.event.passed === true,
        ),
      ).toBe(true);
      expect(result.envelopes.at(-1).result.worklist.current).toBe(false);
      expect(
        result.envelopes
          .at(-1)
          .result.worklist.steps.every((s: { status: string }) => s.status !== "checked"),
      ).toBe(true);
    }));
  test("actual Run owner evidence is not enough for absent, wrong, incomplete, failed or cancelled checks", async () =>
    fixture(async (root) => {
      const workspace = new Workspace(root);
      const w = CheckedWorklist.load(
        workspace,
        "reviewed.json",
        task,
        readProjectConfig(root).config,
        4,
      );
      const run = new Run(
        {
          workspace,
          retain: (content) =>
            revisionOfBytes(Buffer.isBuffer(content) ? content : Buffer.from(content)),
          authorize: (p) => w.authorize(p),
          runTool: async () => ({ ok: false, output: "unexpected" }),
        },
        true,
      );
      try {
        run.start(task, w.receipt);
        for (const text of [fixHelper, fixCaller]) {
          const codec = new TextCodec();
          codec.feed(text);
          await run.submit(codec.finish());
          expect(w.observe(run.journal.all())).toBe(true);
        }
        expect(w.ready()).toBe(true);
        const exact: VerificationReport = {
          configured: true,
          passed: true,
          flaky: false,
          ran: [...w.commands, ...w.commands].map((command) => ({
            command,
            code: 0,
            output: "",
            seconds: 0,
            timedOut: false,
          })),
        };
        for (const report of [
          null,
          { ...exact, configured: false },
          { ...exact, ran: [] },
          { ...exact, ran: exact.ran.slice(0, 3) },
          { ...exact, ran: [...exact.ran].reverse() },
          { ...exact, passed: false },
          {
            ...exact,
            ran: exact.ran.map((r, i) => (i === 0 ? { ...r, adapterFailure: "failed" } : r)),
          },
        ])
          expect(w.verifyReport(report, 2, false)).toBe(false);
        expect(w.verifyReport(exact, 2, true)).toBe(false);
        expect(w.verifyReport({ ...exact, ran: [] }, 0, false)).toBe(false);
        expect(w.verifyReport(exact, 2, false)).toBe(true);
        put(root, helper, helperBefore);
        expect(w.verifyReport(exact, 2, false)).toBe(false);
        expect(w.status().steps.every((s) => s.status !== "checked")).toBe(true);
      } finally {
        run.close();
      }
    }));
});
