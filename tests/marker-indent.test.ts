import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { main } from "../src/cli.js";
import { NativeCodec, TextCodec } from "../src/codecs.js";
import { type EditProposal, nativeToolSchemas } from "../src/protocol.js";
import { Run, type RunEvent } from "../src/runtime.js";
import { Workspace } from "../src/workspace.js";

const actual = readFileSync(path.resolve("tests/fixtures/qwen25-7b-marker-indent.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((line) => (JSON.parse(line) as { raw: string }).raw);
const first = actual[0] ?? "";
const third = actual[2] ?? "";
const original = "export function add(a, b) {\n  return a + b;\n}\n";
const desired = original + "\nexport function subtract(a, b) {\n  return a - b;\n}\n";
const math = "src/math.js";
function decoded(raw: string): EditProposal {
  const codec = new TextCodec();
  codec.feed(raw);
  const p = codec.finish().proposals[0];
  if (p?.kind !== "edit") throw new Error("missing edit proposal");
  return p;
}
async function withFile<T>(
  text: string,
  fn: (root: string, workspace: Workspace) => Promise<T> | T,
) {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-marker-indent-")));
  try {
    mkdirSync(path.join(root, "src"));
    writeFileSync(path.join(root, math), text);
    return await fn(root, new Workspace(root));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

describe("only evidenced marker-wrapper indentation can be repaired", () => {
  test("actual 7B first reply maps to an exact unique complete-line anchor", async () =>
    withFile(original, (root, workspace) => {
      const proposal = decoded(first);
      const preview = workspace.preview(proposal);
      expect(preview.before).toBe(original);
      expect(preview.after).toBe(desired);
      expect(preview.repairNotice).toContain("marker indentation");
      expect(readFileSync(path.join(root, math), "utf8")).toBe(original);
      workspace.commit(preview);
      expect(readFileSync(path.join(root, math), "utf8")).toBe(desired);
    }));
  test("literal raw anchor takes precedence even inside genuinely indented code", async () => {
    const indented =
      original
        .trimEnd()
        .split("\n")
        .map((l) => `  ${l}`)
        .join("\n") + "\n";
    const both = original + indented;
    await withFile(both, (root, w) => {
      const preview = w.preview(decoded(first));
      expect(preview.repairNotice).toBeUndefined();
      expect(preview.after).toContain("  export function add");
      expect(preview.after).toContain("  export function subtract");
      expect(preview.after.startsWith(original)).toBe(true);
      expect(readFileSync(path.join(root, math), "utf8")).toBe(both);
    });
  });
  test.each([
    ["duplicate dedented anchor", original + original],
    ["partial-line dedented anchor", `//${original}`],
    ["trailing partial-line dedented anchor", `${original.trimEnd()} // still on same line\n`],
    ["CRLF target", original.replaceAll("\n", "\r\n")],
  ])("refuses %s", async (_label, source) =>
    withFile(source, (root, w) => {
      expect(() => w.preview(decoded(first))).toThrow(/not found/i);
      expect(readFileSync(path.join(root, math), "utf8")).toBe(source);
    }),
  );
  test.each([
    ["unindented real second reply", actual[1] ?? ""],
    ["unindented destructive third reply", third],
    ["mismatched closing marker", first.replace("  >>>>>>> REPLACE", ">>>>>>> REPLACE")],
    ["tabs are not an inferred wrapper", first.replaceAll(/^ {2}(?=[<>=])/gm, "\t")],
    ["mixed nonblank body prefix", first.replace("    return a - b;", " return a - b;")],
    [
      "single-line partial anchor",
      "EDIT src/math.js\n  <<<<<<< SEARCH\n    return a + b;\n  =======\n    return a - b;\n  >>>>>>> REPLACE",
    ],
    [
      "nested marker evidence",
      first.replace(
        "  =======",
        "  <<<<<<< SEARCH\n  example\n  =======\n  example\n  >>>>>>> REPLACE\n  =======",
      ),
    ],
  ])("refuses %s", async (_label, raw) =>
    withFile(original, (root, w) => {
      expect(() => w.preview(decoded(raw))).toThrow(/not found/i);
      expect(readFileSync(path.join(root, math), "utf8")).toBe(original);
    }),
  );
  test("native arguments cannot request text marker fallback and native raw search remains exact", async () =>
    withFile(original, (_root, w) => {
      const text = decoded(first);
      const args = {
        path: math,
        operations: text.operations.map((op) => ({ search: op.search, replace: op.replace })),
      };
      const native = new NativeCodec();
      native.feed({ call: { id: "1", name: "edit", argumentsDelta: JSON.stringify(args) } });
      native.feed({ finish: true });
      const p = native.finish().proposals[0];
      if (p?.kind !== "edit") throw new Error("missing native edit");
      expect(() => w.preview(p)).toThrow(/not found/i);
      const forged = new NativeCodec();
      forged.feed({
        call: {
          id: "2",
          name: "edit",
          argumentsDelta: JSON.stringify({
            ...args,
            operations: args.operations.map((op) => ({ ...op, textMarkerIndent: "  " })),
          }),
        },
      });
      forged.feed({ finish: true });
      expect(forged.finish().proposals).toHaveLength(0);
      expect(JSON.stringify(nativeToolSchemas())).not.toContain("textMarkerIndent");
    }));
  test("approved repaired preview still refuses stale repository revision", async () =>
    withFile(original, (root, w) => {
      const preview = w.preview(decoded(first));
      const changed = original + "// changed by user\n";
      writeFileSync(path.join(root, math), changed);
      expect(() => w.commit(preview)).toThrow(/changed after it was approved/);
      expect(readFileSync(path.join(root, math), "utf8")).toBe(changed);
    }));
  test("repair remains behind approval and audit, denial makes no edit", async () =>
    withFile(original, async (root, w) => {
      const run = new Run(
        { workspace: w, runTool: async () => ({ ok: false, output: "unexpected" }) },
        false,
      );
      const events: RunEvent[] = [];
      const drained = (async () => {
        for await (const e of run.events()) {
          events.push(e);
          if (e.type === "approval.requested")
            run.send({ type: "approve", id: e.id, decision: "deny" });
        }
      })();
      run.start("Add subtract");
      const codec = new TextCodec();
      codec.feed(first);
      await run.submit(codec.finish());
      run.close();
      await drained;
      const approval = events.find((e) => e.type === "approval.requested");
      expect(approval).toMatchObject({
        type: "approval.requested",
        summary: expect.stringContaining("marker indentation"),
        preview: { after: desired },
      });
      expect(readFileSync(path.join(root, math), "utf8")).toBe(original);
      expect(events.some((e) => e.type === "mutation.committed")).toBe(false);
    }));
});

describe("real-response scripted CLI regression", () => {
  async function check(raw: string, expected: boolean) {
    return withFile(original, async (root) => {
      writeFileSync(path.join(root, "package.json"), JSON.stringify({ type: "module" }));
      writeFileSync(
        path.join(root, "verify.mjs"),
        `import assert from 'node:assert/strict';import {add,subtract} from './src/math.js';assert.equal(add(7,4),11);assert.equal(subtract(7,4),3);`,
      );
      writeFileSync(
        path.join(root, "forge.json"),
        JSON.stringify({ verify: [[process.execPath, "verify.mjs"]] }),
      );
      let turns = 0;
      const server = createServer((req, res) => {
        if (req.url === "/v1/models") {
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ data: [{ id: "scripted" }] }));
          return;
        }
        const chunks: Buffer[] = [];
        req.on("data", (chunk) => chunks.push(chunk));
        req.on("end", () => {
          const b = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (!b.stream) {
            res
              .writeHead(200, { "content-type": "application/json" })
              .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
            return;
          }
          turns++;
          res
            .writeHead(200, { "content-type": "text/event-stream" })
            .end(
              `data: ${JSON.stringify({ choices: [{ delta: { content: raw } }] })}\n\ndata: [DONE]\n\n`,
            );
        });
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const address = server.address();
      if (typeof address !== "object" || address === null) throw new Error("port");
      const output: string[] = [];
      try {
        const code = await main(
          [
            "run",
            "add a subtract function to src/math.js, exported like the existing one",
            "--repo",
            root,
            "--url",
            `http://127.0.0.1:${address.port}/v1`,
            "--model",
            "scripted",
            "--yes",
            "--stream-json",
            "--max-turns",
            "2",
          ],
          { out: (s) => output.push(s), err: () => {} },
        );
        expect(code).toBe(expected ? 0 : 1);
        const envelopes = output.map((line) => JSON.parse(line));
        expect(envelopes.at(-1).result.ok).toBe(expected);
        expect(readFileSync(path.join(root, math), "utf8")).toBe(expected ? desired : original);
        if (expected) {
          expect(turns).toBe(1);
          expect(
            envelopes.some((e) => e.event?.type === "verification.finished" && e.event.passed),
          ).toBe(true);
          expect(
            envelopes.some(
              (e) =>
                e.event?.type === "action.started" &&
                e.event.summary.includes("marker indentation"),
            ),
          ).toBe(true);
        } else {
          expect(envelopes.some((e) => e.event?.type === "mutation.committed")).toBe(false);
        }
      } finally {
        await new Promise<void>((r) => server.close(() => r()));
      }
    });
  }
  test("first actual 7B reply completes through unchanged verification gate", () =>
    check(first, true));
  test("third actual destructive reply still refuses", () => check(third, false));
});
