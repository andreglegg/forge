import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { CheckedWorklist } from "../src/checked-worklist.js";
import { main } from "../src/cli.js";
import { GuidedEditing, guidedCompletion, parseGuidedCommand } from "../src/guided-edit.js";
import { readProjectConfig } from "../src/product.js";
import { DEFAULT_PROVIDER } from "../src/provider.js";
import { revisionOfContent, Workspace } from "../src/workspace.js";

const helper = "src/rate.js",
  caller = "src/price.js";
const before = "export const rate = 2;\nexport const unit = 'NOK';\n";
const oldCaller =
  "import { rate } from './rate.js';\nexport function price(n) { return rate+n+1; }\nexport const tag = 'item';";
const task = "Set rate to four and price to rate plus input, preserving import and other exports.";
const c1 =
  "import assert from 'node:assert/strict'; import { rate,unit } from './src/rate.js'; assert.equal(rate,4); assert.equal(unit,'NOK');\n";
const c2 =
  "import assert from 'node:assert/strict'; import { price,tag } from './src/price.js'; assert.equal(price(-2),2); assert.equal(price(5),9); assert.equal(tag,'item');\n";
const config = JSON.stringify({
  verify: [
    [process.execPath, "check1.mjs"],
    [process.execPath, "check2.mjs"],
  ],
});
const manifest = (a = before, b = oldCaller) => ({
  version: 1,
  taskSha256: revisionOfContent(task),
  configSha256: revisionOfContent(config),
  protected: [
    { path: "check1.mjs", revision: revisionOfContent(c1) },
    { path: "check2.mjs", revision: revisionOfContent(c2) },
  ],
  steps: [
    {
      id: "rate",
      goal: "Set rate four",
      owners: [{ path: helper, revision: revisionOfContent(a) }],
      checks: [0],
    },
    {
      id: "price",
      goal: "Correct price",
      owners: [{ path: caller, revision: revisionOfContent(b) }],
      checks: [1],
    },
  ],
});
function put(root: string, file: string, value: string | Buffer) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, value);
}
function get(root: string, file: string) {
  return readFileSync(path.join(root, file), "utf8");
}
async function fixture<T>(body: (root: string) => Promise<T> | T) {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-guided-")));
  try {
    for (const [file, value] of Object.entries({
      [helper]: before,
      [caller]: oldCaller,
      "check1.mjs": c1,
      "check2.mjs": c2,
      "forge.json": config,
      "reviewed.json": JSON.stringify(manifest()),
      "package.json": '{"type":"module"}',
    }))
      put(root, file, value);
    return await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
const profile = { ...DEFAULT_PROVIDER, model: "scripted", contextWindow: 4096, maxTokens: 256 };
function guide(root: string) {
  const w = CheckedWorklist.load(
    new Workspace(root),
    "reviewed.json",
    task,
    readProjectConfig(root).config,
    6,
  );
  return new GuidedEditing(w, task, profile);
}
function frame(delta: Record<string, unknown>, finish: unknown = null, index = 0) {
  return "data: " + JSON.stringify({ choices: [{ index, delta, finish_reason: finish }] }) + "\n\n";
}
function wire(raw: string) {
  return frame({ content: raw }) + frame({}, "stop") + "data: [DONE]\n\n";
}
const patch = (card: string, start: number, end: number, body: string) =>
  "PATCH " + card + " " + start + " " + end + " " + JSON.stringify(body) + " END";
const first = patch("v1", 1, 1, "export const rate = 4;\n"),
  second = patch("v2", 2, 2, "export function price(n) { return rate+n; }\n");

describe("strict guided command and SSE", () => {
  test("old actual T/P/J traces stay refused byte-for-byte", () => {
    const rows = JSON.parse(
      readFileSync(new URL("./fixtures/guided-old-negative.json", import.meta.url), "utf8"),
    );
    expect(rows).toHaveLength(17);
    for (const row of rows) {
      expect(revisionOfContent(row.raw)).toBe(row.sha256);
      expect(parseGuidedCommand(row.raw)).toBeNull();
    }
  });
  test.each([
    "READ src/rate.js",
    "DONE",
    "DONE END\nDONE END",
    " DONE END",
    "DONE END ",
    "VIEW o1 0 END",
    "VIEW o1 01 END",
    'PATCH v1 1 1 "missing END',
    'PATCH v1 1 1 "x" END\nVIEW o1 1 END',
    "PATCH v1 1 1 {} END",
    'PATCH v1 1 1 "x" END trailing',
    "CREATE file END",
    "RUN npm test END",
  ])("refuses malformed %s", (raw) => expect(parseGuidedCommand(raw)).toBeNull());
  test("accepts exact commands and escaped literal source", () => {
    expect(parseGuidedCommand(first)).toMatchObject({
      kind: "patch",
      card: "v1",
      first: 1,
      last: 1,
      replacement: "export const rate = 4;\n",
    });
    expect(parseGuidedCommand("VIEW o1 2 END\n")).toEqual({ kind: "view", owner: "o1", start: 2 });
    expect(parseGuidedCommand("DONE END")).toEqual({ kind: "done" });
  });
  const fetcher = (body: string) => async () =>
    new Response(body, { headers: { "content-type": "text/event-stream" } });
  test("explicit stop then DONE and closed stream", async () => {
    expect(
      await guidedCompletion(
        profile,
        [],
        new AbortController().signal,
        fetcher(wire(first)) as typeof fetch,
      ),
    ).toBe(first);
  });
  test("complete CRLF events and standalone llama keepalive", async () => {
    const body = (":\n\n" + wire(first)).replaceAll("\n", "\r\n");
    expect(
      await guidedCompletion(
        profile,
        [],
        new AbortController().signal,
        fetcher(body) as typeof fetch,
      ),
    ).toBe(first);
  });
  test.each([
    wire(first).slice(0, -1),
    frame({ content: first }, "stop").slice(0, -1) + "data: [DONE]\n\n",
    frame({ content: first }).slice(0, -1) + frame({}, "stop") + "data: [DONE]\n\n",
    frame({ content: first }, "stop") + "data: [DONE]\r\n",
    wire(first) + "data: late\n",
    frame({ content: first }, "stop") + ":\n\ndata: [DONE]\n\n",
  ])("incomplete, multiline or late event refuses %#", async (body) => {
    await expect(
      guidedCompletion(profile, [], new AbortController().signal, fetcher(body) as typeof fetch),
    ).rejects.toThrow();
  });
  test("abort after stop before DONE/EOF refuses", async () => {
    const controller = new AbortController();
    const enc = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc.encode(frame({ content: first }) + frame({}, "stop")));
        controller.abort();
        c.enqueue(enc.encode("data: [DONE]\n\n"));
        c.close();
      },
    });
    await expect(
      guidedCompletion(
        profile,
        [],
        controller.signal,
        async () => new Response(stream, { headers: { "content-type": "text/event-stream" } }),
      ),
    ).rejects.toThrow();
  });
  test("changed optional provider identity and choice error refuse", async () => {
    const one = {
      id: "one",
      choices: [{ index: 0, delta: { content: first }, finish_reason: null }],
    };
    const two = { id: "two", choices: [{ index: 0, delta: {}, finish_reason: "stop" }] };
    const body =
      "data: " + JSON.stringify(one) + "\n\ndata: " + JSON.stringify(two) + "\n\ndata: [DONE]\n\n";
    await expect(
      guidedCompletion(profile, [], new AbortController().signal, fetcher(body) as typeof fetch),
    ).rejects.toThrow();
    const bad =
      "data: " +
      JSON.stringify({
        choices: [{ index: 0, delta: { content: first }, error: "failed", finish_reason: "stop" }],
      }) +
      "\n\ndata: [DONE]\n\n";
    await expect(
      guidedCompletion(profile, [], new AbortController().signal, fetcher(bad) as typeof fetch),
    ).rejects.toThrow();
  });
  test("duplicate choice key, oversized body and abort never pass", async () => {
    const duplicate =
      'data: {"choices":[{"index":1,"delta":{}}],"choices":[{"index":0,"delta":{"content":"DONE END"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n';
    await expect(
      guidedCompletion(
        profile,
        [],
        new AbortController().signal,
        fetcher(duplicate) as typeof fetch,
      ),
    ).rejects.toThrow();
    await expect(
      guidedCompletion(
        profile,
        [],
        new AbortController().signal,
        fetcher("x".repeat(65537)) as typeof fetch,
      ),
    ).rejects.toThrow();
    await expect(
      guidedCompletion(profile, [], AbortSignal.abort(), fetcher(wire(first)) as typeof fetch),
    ).rejects.toThrow();
  });
  test.each([
    frame({ content: first }) + "data: [DONE]\n\n",
    frame({ content: first }, "length") + "data: [DONE]\n\n",
    frame({ content: first }, "content_filter") + "data: [DONE]\n\n",
    frame({ content: first }, "unknown") + "data: [DONE]\n\n",
    frame({ content: first }, "stop"),
    wire(first) + frame({ content: "later" }),
    frame({ content: first }, "stop") + frame({ content: "later" }) + "data: [DONE]\n\n",
    frame({ content: first }, "stop", 1) + "data: [DONE]\n\n",
    "data: " +
      JSON.stringify({
        choices: [
          { index: 0, delta: { content: first } },
          { index: 1, delta: { content: "x" } },
        ],
      }) +
      "\n\ndata: [DONE]\n\n",
    wire(first) + 'data: {"error":"late"}\n\n',
    frame({ tool_calls: [] }) + frame({}, "stop") + "data: [DONE]\n\n",
    "data: broken\n\n" + wire(first),
    "data: " +
      JSON.stringify({
        choices: [{ index: 0, delta: { content: first }, finish_reason: "stop" }],
      }) +
      "\n\ndata: [DONE]",
  ])("wire failure refuses without text accepted: %#", async (body) => {
    await expect(
      guidedCompletion(profile, [], new AbortController().signal, fetcher(body) as typeof fetch),
    ).rejects.toThrow();
  });
});

describe("exact source cards and closed scope", () => {
  test("source displayed before exact canonical patch, one-use card", () =>
    fixture((root) => {
      const g = guide(root);
      expect(g.messages()[1]?.content).toContain("Source card v1 src/rate.js");
      expect(g.messages()[1]?.content).toContain("Source card v2 src/rate.js");
      expect(g.decode(first).turn.proposals).toEqual([]);
      g.messages();
      const d = g.decode(patch("v3", 1, 1, "export const rate = 4;\n"));
      expect(d.turn.proposals[0]).toMatchObject({
        kind: "edit",
        path: helper,
        baseRevision: revisionOfContent(before),
        create: false,
        rewrite: false,
        operations: [
          {
            search: "export const rate = 2;\n",
            replace: "export const rate = 4;\n",
            expectedMatches: 1,
          },
        ],
      });
      expect(g.decode(patch("v3", 1, 1, "x\n")).turn.proposals).toEqual([]);
      expect(get(root, helper)).toBe(before);
    }));
  test.each([
    patch("v1", 0, 1, "x\n"),
    patch("v1", 1, 3, "x\n"),
    patch("v1", 2, 1, "x\n"),
    patch("v1", 1, 1, "x"),
    patch("v1", 1, 1, "x\r\n"),
    patch("v1", 1, 1, "export const rate = 2;\n"),
    patch("v1", 1, 1, "x".repeat(1025) + "\n"),
    "VIEW o2 1 END",
    "VIEW o1 100 END",
    patch("v1", 1, 1, "x\u0000\n"),
    patch("v1", 1, 1, "x\ud800\n"),
  ])("refuses invalid or out-of-scope selector %#", (raw) =>
    fixture((root) => {
      const g = guide(root);
      g.messages();
      expect(g.decode(raw).turn.proposals).toEqual([]);
      expect(get(root, helper)).toBe(before);
    }),
  );
  test("last non-LF line stays non-LF and full-file selection refuses", () =>
    fixture((root) => {
      const a = before.trimEnd();
      put(root, helper, a);
      put(root, "reviewed.json", JSON.stringify(manifest(a)));
      let g = guide(root);
      g.messages();
      expect(g.decode(patch("v1", 1, 2, "whole replacement")).turn.proposals).toEqual([]);
      g = guide(root);
      g.messages();
      expect(g.decode(patch("v1", 2, 2, "export const unit = 'SEK';\n")).turn.proposals).toEqual(
        [],
      );
      g = guide(root);
      g.messages();
      expect(
        g.decode(patch("v1", 2, 2, "export const unit = 'SEK';")).turn.proposals[0],
      ).toMatchObject({
        operations: [
          { search: "export const unit = 'NOK';", replace: "export const unit = 'SEK';" },
        ],
      });
    }));
  test("duplicate exact anchor refuses even with line selector", () =>
    fixture((root) => {
      const a = before + "export const rate = 2;\n";
      put(root, helper, a);
      put(root, "reviewed.json", JSON.stringify(manifest(a)));
      const g = guide(root);
      g.messages();
      expect(g.decode(first).turn.proposals).toEqual([]);
    }));
  test("after-image cannot exceed supported owner size or add leading BOM", () =>
    fixture((root) => {
      const a = before + ("x".repeat(500) + "\n").repeat(32) + "y".repeat(240) + "\n";
      expect(Buffer.byteLength(a)).toBeLessThanOrEqual(16384);
      put(root, helper, a);
      put(root, "reviewed.json", JSON.stringify(manifest(a)));
      let g = guide(root);
      g.messages();
      expect(g.decode(patch("v1", 1, 1, "x".repeat(500) + "\n")).turn.proposals).toEqual([]);
      g = guide(root);
      g.messages();
      expect(g.decode(patch("v1", 1, 1, "\uFEFFexport const rate = 4;\n")).turn.proposals).toEqual(
        [],
      );
    }));
  test("external owner revision mutation prevents canonical proposal", () =>
    fixture((root) => {
      const g = guide(root);
      g.messages();
      put(root, helper, before + "// changed\n");
      expect(g.decode(first).turn.proposals).toEqual([]);
    }));
  test.each([
    before.replaceAll("\n", "\r\n"),
    before + "x".repeat(513),
    before + "\u0000",
    before + "x".repeat(17000),
  ])("refuses unsupported owner bytes %#", (a) =>
    fixture((root) => {
      put(root, helper, a);
      put(root, "reviewed.json", JSON.stringify(manifest(a)));
      expect(() => guide(root)).toThrow();
    }),
  );
});

async function scripted(
  root: string,
  reply: (n: number, prompt: string) => string,
  turns = 3,
  flags: string[] = ["--yes"],
  wireReply = wire,
) {
  let requests = 0,
    n = 0;
  const prompts: string[] = [];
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
      if (!body.stream) {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
        return;
      }
      prompts.push(body.messages.at(-1).content);
      const raw = reply(++n, prompts.at(-1)!);
      res.writeHead(200, { "content-type": "text/event-stream" }).end(wireReply(raw));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const addr = server.address();
  if (typeof addr !== "object" || addr === null) throw new Error("port");
  const out: string[] = [],
    err: string[] = [],
    priorSigint = new Set(process.listeners("SIGINT"));
  try {
    const code = await main(
      [
        "run",
        task,
        "--repo",
        root,
        "--url",
        "http://127.0.0.1:" + addr.port + "/v1",
        "--model",
        "scripted",
        "--context",
        "4096",
        "--max-tokens",
        "256",
        "--max-turns",
        String(turns),
        "--worklist",
        "reviewed.json",
        "--guided-edit",
        "--stream-json",
        ...flags,
      ],
      { out: (s) => out.push(s), err: (s) => err.push(s) },
    );
    return {
      code,
      requests,
      turns: n,
      prompts,
      events: out
        .map((s) => JSON.parse(s))
        .filter((e) => e.event)
        .map((e) => e.event),
      result: out.length ? JSON.parse(out.at(-1)!).result : undefined,
      err,
    };
  } finally {
    for (const l of process.listeners("SIGINT"))
      if (!priorSigint.has(l)) process.removeListener("SIGINT", l);
    await new Promise<void>((r) => server.close(() => r()));
  }
}
function grade(root: string) {
  for (const f of ["check1.mjs", "check2.mjs"])
    execFileSync(process.execPath, [f], { cwd: root, stdio: "pipe" });
}
describe("real headless guided mode", () => {
  test.each([
    "AGENTS.md",
    "CLAUDE.md",
    ".forge/instructions/guide.md",
    ".forge/skills/guide.md",
    ".forge/instructions",
    ".forge/skills/non-md",
    ".forge",
  ])("guidance or ambiguous path refuses before provider: %s", (file) =>
    fixture(async (root) => {
      put(root, file, "Unreviewed local guidance sentinel");
      const r = await scripted(root, () => first, 1);
      expect(r.code).toBe(2);
      expect(r.requests).toBe(0);
      expect(r.err.join(" ")).toContain("ordinary reviewed worklist");
      expect(get(root, helper)).toBe(before);
    }),
  );
  test.each([".forge", ".forge/instructions", ".forge/skills"])(
    "linked guidance path refuses before provider: %s",
    (relative) =>
      fixture(async (root) => {
        const dest = path.join(root, "elsewhere");
        mkdirSync(dest);
        const link = path.join(root, relative);
        mkdirSync(path.dirname(link), { recursive: true });
        symlinkSync(dest, link, "junction");
        const r = await scripted(root, () => first, 1);
        expect(r.code).toBe(2);
        expect(r.requests).toBe(0);
        expect(r.err.join(" ")).toContain("ordinary reviewed worklist");
      }),
  );
  test("empty direct guidance dirs accepted without leaking guidance content", () =>
    fixture(async (root) => {
      mkdirSync(path.join(root, ".forge", "instructions"), { recursive: true });
      mkdirSync(path.join(root, ".forge", "skills"), { recursive: true });
      const r = await scripted(root, (n) => [first, second, "DONE END"][n - 1]!, 3);
      expect(r.code).toBe(0);
      expect(r.requests).toBe(5);
    }));
  test("late root guidance refuses already shown card without mutation", () =>
    fixture(async (root) => {
      const r = await scripted(
        root,
        () => {
          put(root, "AGENTS.md", "New local guidance");
          return first;
        },
        1,
      );
      expect(r.code).toBe(1);
      expect(r.requests).toBe(3);
      expect(get(root, helper)).toBe(before);
      expect(r.events.some((e) => e.type === "mutation.committed")).toBe(false);
    }));
  test("positive low throughput cap refuses compact prompt before provider", () =>
    fixture(async (root) => {
      const r = await scripted(root, () => first, 1, ["--yes", "--tpm", "512"]);
      expect(r.code).toBe(2);
      expect(r.requests).toBe(0);
      expect(r.err.join(" ")).toContain("throughput budget");
      expect(get(root, helper)).toBe(before);
    }));

  test.each([true, false])("two approved existing-owner edits, DONE=%s", (done) =>
    fixture(async (root) => {
      expect(() => grade(root)).toThrow();
      const r = await scripted(root, (n) => [first, second, "DONE END"][n - 1]!, done ? 3 : 2);
      expect(r.code).toBe(done ? 0 : 1);
      expect(r.requests).toBe((done ? 3 : 2) + 2);
      expect(r.prompts[0]).toContain("Source card v1 src/rate.js");
      expect(r.prompts[1]).toContain("Source card v2 src/price.js");
      expect(r.events.filter((e) => e.type === "mutation.committed").map((e) => e.path)).toEqual([
        helper,
        caller,
      ]);
      expect(r.events.filter((e) => e.type === "verification.started")).toHaveLength(1);
      expect(r.result.worklist.steps.map((s: { status: string }) => s.status)).toEqual([
        "checked",
        "checked",
      ]);
      expect(r.result.state.done).toBe(done);
      if (!done)
        expect(r.result.worklist.terminalCheck).toMatchObject({
          confirmed: true,
          modelCompleted: false,
        });
      expect(() => grade(root)).not.toThrow();
      expect(get(root, "forge.json")).toBe(config);
      expect(get(root, "check1.mjs")).toBe(c1);
      expect(get(root, "check2.mjs")).toBe(c2);
    }),
  );
  test("one view consumes turn and exact visible card; no guessed path", () =>
    fixture(async (root) => {
      const r = await scripted(
        root,
        (n) =>
          [
            "VIEW o1 1 END",
            patch("v2", 1, 1, "export const rate = 4;\n"),
            patch("v3", 2, 2, "export function price(n) { return rate+n; }\n"),
            "DONE END",
          ][n - 1]!,
        4,
      );
      expect(r.code).toBe(0);
      expect(r.requests).toBe(6);
      expect(r.events.filter((e) => e.type === "mutation.committed")).toHaveLength(2);
      expect(() => grade(root)).not.toThrow();
    }));
  test.each(
    [
      ["--native"],
      ["--batch-actions"],
      ["--no-verify"],
      ["--mcp"],
      ["--guided-edit"],
      ["--isolate"],
      ["--hooks"],
      ["--unknown"],
    ].map((flags) => [flags]),
  )("incompatible flags preflight no requests %j", (flags) =>
    fixture(async (root) => {
      const r = await scripted(root, () => first, 1, flags);
      expect(r.code).toBe(2);
      expect(r.requests).toBe(0);
      expect(get(root, helper)).toBe(before);
    }),
  );
  test("denied approval never applies or verifies", () =>
    fixture(async (root) => {
      const r = await scripted(root, () => first, 1, []);
      expect(r.code).toBe(1);
      expect(get(root, helper)).toBe(before);
      expect(r.events.some((e) => e.type === "verification.started")).toBe(false);
    }));
  test("truncated native-looking text or length-finished full patch cannot mutate", () =>
    fixture(async (root) => {
      const r = await scripted(
        root,
        () => first,
        1,
        ["--yes"],
        (raw) => frame({ content: raw }, "length") + "data: [DONE]\n\n",
      );
      expect(r.code).toBe(1);
      expect(r.requests).toBe(3);
      expect(get(root, helper)).toBe(before);
      expect(r.events.some((e) => e.type === "mutation.committed")).toBe(false);
    }));
  test("earlier invalid reply plus correct last edit cannot add terminal verifier", () =>
    fixture(async (root) => {
      const r = await scripted(
        root,
        (n) =>
          [
            "READ src/rate.js",
            patch("v2", 1, 1, "export const rate = 4;\n"),
            patch("v3", 2, 2, "export function price(n) { return rate+n; }\n"),
          ][n - 1]!,
        3,
      );
      expect(r.code).toBe(1);
      expect(r.requests).toBe(5);
      expect(r.events.filter((e) => e.type === "mutation.committed")).toHaveLength(2);
      expect(r.events.some((e) => e.type === "verification.started")).toBe(false);
      expect(r.result.worklist.terminalCheck).toBeUndefined();
      expect(() => grade(root)).not.toThrow();
    }));
  test("external protected mutation after view prevents approval and write", () =>
    fixture(async (root) => {
      const r = await scripted(
        root,
        () => {
          put(root, "check1.mjs", c1 + "// external");
          return first;
        },
        1,
      );
      expect(r.code).toBe(1);
      expect(get(root, helper)).toBe(before);
      expect(r.events.some((e) => e.type === "mutation.committed")).toBe(false);
      expect(r.events.some((e) => e.type === "verification.started")).toBe(false);
    }));
  test("wrong but valid approved edits still fail configured terminal checks", () =>
    fixture(async (root) => {
      const r = await scripted(
        root,
        (n) =>
          n === 1 ? first : patch("v2", 2, 2, "export function price(n) { return rate+n+4; }\n"),
        2,
      );
      expect(r.code).toBe(1);
      expect(r.requests).toBe(4);
      expect(r.result.worklist.terminalCheck).toMatchObject({ status: "failed", confirmed: false });
      expect(() => grade(root)).toThrow();
    }));
  test("bare DONE without changes remains failed", () =>
    fixture(async (root) => {
      const r = await scripted(root, () => "DONE END", 2);
      expect(r.code).toBe(1);
      expect(r.events.some((e) => e.type === "verification.started")).toBe(false);
      expect(get(root, helper)).toBe(before);
    }));
});
