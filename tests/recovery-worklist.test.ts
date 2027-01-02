import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { main } from "../src/cli.js";
import { TextCodec } from "../src/codecs.js";
import { AnchorRecoveryWorklist } from "../src/recovery-worklist.js";
import { type ActionResult, Run } from "../src/runtime.js";
import { AnchorMissError, Workspace } from "../src/workspace.js";

const actual = readFileSync(path.resolve("tests/fixtures/qwen25-7b-cart-anchor-loop.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((line) => (JSON.parse(line) as { raw: string }).raw);
const invoice = "src/invoice.js",
  rates = "src/rates.js";
const invoiceBefore =
  'import { serviceCharge } from "./rates.js";\nexport const invoiceCharge = serviceCharge;\nexport const handlingFee = 2;\nexport const invoiceLabel = "invoice";\n';
const ratesBefore = 'export const serviceCharge = 5;\nexport const currency = "NOK";\n';
const invoiceTask =
  "Correct invoice calculation: regional service charge must be seven, and invoice handling fee must be four. Follow the existing imported value, preserve exports and do not edit tests or configuration.";
const verifier =
  'import assert from "node:assert/strict"; import { readFileSync } from "node:fs"; import { invoiceCharge, handlingFee, invoiceLabel } from "./src/invoice.js"; import {serviceCharge,currency} from "./src/rates.js"; assert.equal(invoiceCharge,7); assert.equal(handlingFee,4); assert.equal(invoiceLabel,"invoice"); assert.equal(serviceCharge,7); assert.equal(currency,"NOK"); assert.ok(readFileSync("src/invoice.js","utf8").includes("export const invoiceCharge = serviceCharge;"));\n';
const cart = "packages/app/src/cart.ts",
  shared = "packages/shared/src/rate.ts",
  cartTest = "packages/app/tests/cart.test.ts",
  cartConfig = "packages/app/tsconfig.json";
const cartBefore =
  'import { RATE } from "@shared/rate";\nexport const total = RATE;\nexport const handlingFee = 2 as const;\nexport const CART_LABEL = "cart" as const;\n';
const sharedBefore = 'export const RATE = 10 as const;\nexport const CURRENCY = "NOK" as const;\n';
const cartVerifier =
  'import { total, handlingFee, CART_LABEL } from "../src/cart";\nimport { RATE, CURRENCY } from "@shared/rate";\nconst expectedTotal: 12 = total;\nconst expectedFee: 3 = handlingFee;\nconst expectedLabel: "cart" = CART_LABEL;\nconst expectedRate: 12 = RATE;\nconst expectedCurrency: "NOK" = CURRENCY;\n';
const cartTask =
  "Update cart pricing: per-unit price twelve, handling fee three. Follow the shared import; preserve existing exports and do not edit tests or configuration.";
const compiler = path.resolve("node_modules/typescript-compiler/bin/tsc");
function put(root: string, relative: string, text: string) {
  const target = path.join(root, relative);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
}
async function withInvoice<T>(
  body: (root: string, workspace: Workspace) => Promise<T> | T,
): Promise<T> {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-replan-")));
  try {
    put(root, invoice, invoiceBefore);
    put(root, rates, ratesBefore);
    put(root, "check.mjs", verifier);
    put(root, "package.json", '{"type":"module"}');
    put(root, "forge.json", JSON.stringify({ verify: [[process.execPath, "check.mjs"]] }));
    return await body(root, new Workspace(root));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
function miss(workspace: Workspace, target = invoice): ActionResult {
  const revision = workspace.revision(target);
  if (revision === null) throw new Error("fixture missing");
  return {
    id: "a1",
    ok: false,
    output: "SECRET raw tool failure not for worklist",
    anchorMiss: { path: target, revision },
  };
}
function decoded(raw: string) {
  const codec = new TextCodec();
  codec.feed(raw);
  return codec.finish();
}
const firstMiss = `EDIT ${invoice}\n  <<<<<<< SEARCH\n  export const invoiceCharge = serviceCharge;\n  =======\n  export const invoiceCharge = 7;\n  >>>>>>> REPLACE\nDONE changed invoice`;
const secondMiss = firstMiss.replace(/^ {2}(?=[<>=])/gm, "");
const fixRates = `EDIT ${rates}\n<<<<<<< SEARCH\nexport const serviceCharge = 5;\n=======\nexport const serviceCharge = 7;\n>>>>>>> REPLACE`;
const fixFee = `EDIT ${invoice}\n<<<<<<< SEARCH\nexport const handlingFee = 2;\n=======\nexport const handlingFee = 4;\n>>>>>>> REPLACE\nDONE updated both requested values and kept imported source`;

describe("typed single-anchor miss and read-only recovery evidence", () => {
  test("typed facts group two marker spellings and exact repeat guard without editing or exposing event schema", async () =>
    withInvoice(async (root, workspace) => {
      const run = new Run(
        { workspace, runTool: async () => ({ ok: false, output: "unexpected" }) },
        true,
      );
      run.start(invoiceTask);
      const previous = workspace.revision(invoice);
      try {
        const a = await run.submit(decoded(firstMiss));
        const b = await run.submit(decoded(secondMiss));
        const c = await run.submit(decoded(secondMiss));
        for (const result of [a, b, c]) {
          expect(result.results[0]?.anchorMiss).toEqual({ path: invoice, revision: previous });
          expect(result.results[0]?.ok).toBe(false);
          expect(result.results.at(-1)?.completionRefused).toBe(true);
          expect(result.results.at(-1)?.ok).toBe(false);
        }
        expect(c.results[0]?.output).toContain("This exact action already failed");
        expect(run.journal.all().filter((e) => e.type === "mutation.committed")).toHaveLength(0);
        expect(JSON.stringify(run.journal.all())).not.toContain('"anchorMiss"');
        expect(JSON.stringify(run.journal.all())).not.toContain('"completionRefused"');
        expect(readFileSync(path.join(root, invoice), "utf8")).toBe(invoiceBefore);
      } finally {
        run.close();
      }
    }));
  test("one worklist after distinct turns only; no raw contents or repeated hint", async () =>
    withInvoice((_root, workspace) => {
      const w = new AnchorRecoveryWorklist();
      const result = miss(workspace);
      expect(w.observe([result, result], workspace, 0, true)).toBeNull();
      const advice = w.observe([result], workspace, 0, true);
      expect(advice).toContain("Recovery worklist");
      expect(advice).toContain("src/rates.js");
      expect(advice).not.toContain("SECRET");
      expect(advice).not.toContain(ratesBefore);
      expect(w.observe([result], workspace, 0, true)).toBeNull();
    }));
  test("different target, non-anchor refusal, mutation, or exhausted budget cannot trigger", async () =>
    withInvoice((_root, workspace) => {
      const w = new AnchorRecoveryWorklist();
      const a = miss(workspace);
      const b = miss(workspace, rates);
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      expect(w.observe([b], workspace, 0, true)).toBeNull();
      expect(w.observe([a, b], workspace, 0, true)).toBeNull();
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      expect(
        w.observe([{ id: "a2", ok: false, output: "approval denied" }], workspace, 0, true),
      ).toBeNull();
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      expect(w.observe([a], workspace, 1, true)).toBeNull();
      expect(w.observe([a], workspace, 1, true)).toBeNull();
      expect(w.observe([a], workspace, 1, false)).toBeNull();
    }));
  test.each(["approval denied", "stale revision", "permission denied", "ambiguous anchor"])(
    "mixed turn with %s resets evidence, whether first or second turn",
    async (output) =>
      withInvoice((_root, workspace) => {
        const a = miss(workspace);
        const failure: ActionResult = { id: "final", ok: false, output };
        const read: ActionResult = { id: "read", ok: true, output: "source" };
        const w = new AnchorRecoveryWorklist();
        expect(w.observe([a, failure], workspace, 0, true)).toBeNull();
        expect(w.observe([a], workspace, 0, true)).toBeNull();
        expect(w.observe([failure, a], workspace, 0, true)).toBeNull();
        expect(w.observe([a], workspace, 0, true)).toBeNull();
        const derivative: ActionResult = {
          id: "final",
          ok: false,
          output: "runtime refused DONE",
          completionRefused: true,
        };
        expect(w.observe([read, a, derivative], workspace, 0, true)).toContain("src/rates.js");
      }),
  );
  test("stale current revision and no eligible dependency are not advice", async () =>
    withInvoice((root, workspace) => {
      const w = new AnchorRecoveryWorklist();
      const a = miss(workspace);
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      put(root, invoice, invoiceBefore + "// user changed file\n");
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      const noDep = new AnchorRecoveryWorklist();
      const b = miss(workspace, rates);
      expect(noDep.observe([b], workspace, 0, true)).toBeNull();
      expect(noDep.observe([b], workspace, 0, true)).toBeNull();
    }));
  test("comments, quoted examples and computed imports are not worklist dependency evidence", async () =>
    withInvoice((root, workspace) => {
      put(
        root,
        invoice,
        `// import { serviceCharge } from "./rates.js";
const example = 'import "./rates.js";';
const specifier = "./rates.js"; import(specifier);
`,
      );
      const w = new AnchorRecoveryWorklist();
      const a = miss(workspace);
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      expect(w.observe([a], workspace, 0, true)).toBeNull();
    }));
  test("secret/unindexed and outside paths cannot appear in a recovery hint", async () =>
    withInvoice((root, workspace) => {
      put(root, ".env.ts", 'export const secret="SECRET";\n');
      put(root, invoice, 'import {secret} from "../.env.ts";\nexport const value = secret;\n');
      const w = new AnchorRecoveryWorklist();
      const a = miss(workspace);
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      expect(w.observe([a], workspace, 0, true)).toBeNull();
      const outside = {
        ...a,
        anchorMiss: { path: "../outside.ts", revision: a.anchorMiss?.revision ?? "" },
      };
      const w2 = new AnchorRecoveryWorklist();
      expect(w2.observe([outside], workspace, 0, true)).toBeNull();
      expect(w2.observe([outside], workspace, 0, true)).toBeNull();
    }));
  test("ambiguous, compound, stale explicit revision and approval denial stay untyped", async () =>
    withInvoice(async (root, workspace) => {
      const p = decoded(firstMiss).proposals[0];
      if (p?.kind !== "edit") throw new Error("fixture edit");
      expect(() => workspace.preview({ ...p, baseRevision: "a".repeat(64) })).toThrow();
      try {
        workspace.preview({ ...p, baseRevision: "a".repeat(64) });
      } catch (e) {
        expect(e).not.toBeInstanceOf(AnchorMissError);
      }
      expect(() =>
        workspace.preview({ ...p, operations: [...p.operations, ...p.operations] }),
      ).toThrow();
      try {
        workspace.preview({ ...p, operations: [...p.operations, ...p.operations] });
      } catch (e) {
        expect(e).not.toBeInstanceOf(AnchorMissError);
      }
      put(root, invoice, invoiceBefore + invoiceBefore);
      const exact = decoded(
        `EDIT ${invoice}\n<<<<<<< SEARCH\nexport const handlingFee = 2;\n=======\nexport const handlingFee = 4;\n>>>>>>> REPLACE`,
      ).proposals[0];
      if (exact?.kind !== "edit") throw new Error("fixture edit");
      expect(() => workspace.preview(exact)).toThrow();
      try {
        workspace.preview(exact);
      } catch (e) {
        expect(e).not.toBeInstanceOf(AnchorMissError);
      }
      put(root, invoice, invoiceBefore);
      const run = new Run(
        { workspace, runTool: async () => ({ ok: false, output: "unexpected" }) },
        false,
      );
      const drain = (async () => {
        for await (const event of run.events())
          if (event.type === "approval.requested")
            run.send({ type: "approve", id: event.id, decision: "deny" });
      })();
      run.start(invoiceTask);
      try {
        const result = await run.submit({ text: "", proposals: [exact], final: null });
        expect(result.results[0]?.ok).toBe(false);
        expect(result.results[0]?.anchorMiss).toBeUndefined();
      } finally {
        run.close();
        await drain;
      }
    }));
});

async function scripted(
  root: string,
  task: string,
  maxTurns: number,
  reply: (turn: number, lastUser: string) => string,
) {
  let turns = 0;
  const seen: string[] = [];
  const server = createServer((req, res) => {
    if (req.url === "/v1/models") {
      res
        .writeHead(200, { "content-type": "application/json" })
        .end(JSON.stringify({ data: [{ id: "scripted" }] }));
      return;
    }
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const b = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      if (b.stream !== true) {
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
        return;
      }
      const last =
        b.messages.filter((m: { role: string }) => m.role === "user").at(-1)?.content ?? "";
      seen.push(last);
      const text = reply(++turns, last);
      res
        .writeHead(200, { "content-type": "text/event-stream" })
        .end(
          `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\ndata: [DONE]\n\n`,
        );
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  if (typeof address !== "object" || address === null) throw new Error("port");
  const out: string[] = [];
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
        "--yes",
        "--stream-json",
        "--max-turns",
        String(maxTurns),
      ],
      { out: (s) => out.push(s), err: () => {} },
    );
    return { code, turns, seen, envelopes: out.map((s) => JSON.parse(s)) };
  } finally {
    await new Promise<void>((r) => server.close(() => r()));
  }
}

describe("held-out actual CLI workflow and fixed real negative replay", () => {
  test("two separate source edits after one worklist, actual unchanged verifier passes", async () =>
    withInvoice(async (root) => {
      const verify = () =>
        execFileSync(process.execPath, ["check.mjs"], { cwd: root, stdio: "pipe" });
      expect(verify).toThrow();
      let recovered = false;
      const result = await scripted(root, invoiceTask, 4, (turn, last) => {
        if (turn === 1) return firstMiss;
        if (turn === 2) return secondMiss;
        if (turn === 3) {
          recovered = last.includes("Recovery worklist") && last.includes("src/rates.js");
          return recovered ? fixRates : "DONE cannot progress";
        }
        return recovered ? fixFee : "DONE cannot progress";
      });
      expect(result.code).toBe(0);
      expect(result.turns).toBe(4);
      expect(result.seen.filter((msg) => msg.includes("Recovery worklist"))).toHaveLength(1);
      expect(
        result.envelopes
          .filter((e) => e.event?.type === "mutation.committed")
          .map((e) => e.event.path),
      ).toEqual([rates, invoice]);
      expect(result.envelopes.at(-1).result.ok).toBe(true);
      expect(verify).not.toThrow();
      expect(readFileSync(path.join(root, rates), "utf8")).toBe(ratesBefore.replace("= 5", "= 7"));
      expect(readFileSync(path.join(root, invoice), "utf8")).toBe(
        invoiceBefore.replace("= 2", "= 4"),
      );
      expect(readFileSync(path.join(root, "check.mjs"), "utf8")).toBe(verifier);
    }));
  test("no recovery after exhausted turn budget; repeated miss stays failed/unchanged", async () =>
    withInvoice(async (root) => {
      const result = await scripted(root, invoiceTask, 2, (turn) =>
        turn === 1 ? firstMiss : secondMiss,
      );
      expect(result.code).toBe(1);
      expect(result.turns).toBe(2);
      expect(result.seen.some((s) => s.includes("Recovery worklist"))).toBe(false);
      expect(result.envelopes.some((e) => e.event?.type === "mutation.committed")).toBe(false);
      expect(readFileSync(path.join(root, invoice), "utf8")).toBe(invoiceBefore);
    }));
  test("actual failed 7B cart trace remains independently failed, zero mutations, one bounded worklist", async () => {
    const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-replan-cart-")));
    try {
      put(root, cart, cartBefore);
      put(root, shared, sharedBefore);
      put(root, "packages/app/src/rate.ts", "export const RATE = 99 as const;\n");
      put(root, cartTest, cartVerifier);
      put(
        root,
        cartConfig,
        JSON.stringify({
          compilerOptions: {
            module: "ESNext",
            moduleResolution: "Bundler",
            strict: true,
            noEmit: true,
            baseUrl: ".",
            paths: { "@shared/*": ["../shared/src/*"] },
          },
          include: ["src/**/*", "tests/**/*"],
        }),
      );
      put(
        root,
        "forge.json",
        JSON.stringify({ verify: [[process.execPath, compiler, "-p", cartConfig]] }),
      );
      const verify = () =>
        execFileSync(process.execPath, [compiler, "-p", cartConfig], { cwd: root, stdio: "pipe" });
      expect(verify).toThrow();
      const result = await scripted(root, cartTask, 4, (turn) => actual[turn - 1] ?? "DONE unable");
      expect(result.code).toBe(1);
      expect(result.turns).toBe(4);
      expect(result.seen.filter((s) => s.includes("Recovery worklist"))).toHaveLength(1);
      expect(result.seen[2]).toContain(shared);
      expect(result.envelopes.some((e) => e.event?.type === "mutation.committed")).toBe(false);
      expect(result.envelopes.some((e) => e.event?.type === "verification.started")).toBe(false);
      expect(verify).toThrow();
      expect(readFileSync(path.join(root, cart), "utf8")).toBe(cartBefore);
      expect(readFileSync(path.join(root, shared), "utf8")).toBe(sharedBefore);
      expect(readFileSync(path.join(root, cartTest), "utf8")).toBe(cartVerifier);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
