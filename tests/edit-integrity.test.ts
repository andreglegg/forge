import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { NativeCodec, TextCodec } from "../src/codecs.js";
import { EditProposal, nativeToolSchemas } from "../src/protocol.js";
import { Run } from "../src/runtime.js";
import { AnchorMissError, revisionOfContent, Workspace } from "../src/workspace.js";

const original = "const a = 1;\nconst b = 1;\nconst repeated = 'aaa';\n";
const exact = { path: "a.js", operations: [{ search: "const a = 1;", replace: "const a = 2;" }] };
const revision = revisionOfContent(original);
const stale = "a".repeat(64);
function native(args: unknown) {
  const codec = new NativeCodec();
  codec.feed({ text: "Done" });
  codec.feed({ call: { id: "0", name: "edit", argumentsDelta: JSON.stringify(args) } });
  codec.feed({ finish: true });
  codec.feed({ finish: true });
  return codec.finish();
}
async function fixture(body: (workspace: Workspace, file: string) => void | Promise<void>) {
  const dir = mkdtempSync(path.join(tmpdir(), "edit-integrity-"));
  const file = path.join(dir, "a.js");
  writeFileSync(file, original);
  try {
    await body(new Workspace(dir), file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function proposal(args: unknown) {
  return EditProposal.parse({ kind: "edit", ...(args as object) });
}

describe("edit integrity", () => {
  test("model schema omits rewrite, and explicit true and false are rejected", () => {
    const schema = JSON.stringify(
      nativeToolSchemas().find(
        (tool) => (tool as { function?: { name?: string } }).function?.name === "edit",
      ),
    );
    expect(schema).not.toContain('"rewrite"');
    expect(schema).not.toContain('"textMarkerIndent"');
    for (const rewrite of [true, false]) {
      const turn = native({ ...exact, rewrite });
      expect(turn.proposals).toHaveLength(0);
      expect(turn.repairs).toContain("invalid_native_edit");
      expect(turn.final).toBeNull();
    }
    expect(native(exact).proposals).toEqual([proposal(exact)]);
  });
  test("mixed, invalid, valid and late calls do not turn prose into completion", () => {
    for (const args of ["{", '{"path":"a.js"}', JSON.stringify(exact)]) {
      const codec = new NativeCodec();
      codec.feed({ text: "Done", finish: true });
      codec.feed({ call: { id: "0", name: "edit", argumentsDelta: args } });
      codec.feed({ finish: true });
      codec.feed({ finish: true });
      expect(codec.finish().final).toBeNull();
    }
    const codec = new NativeCodec();
    codec.feed({ text: "Genuine final", finish: true });
    expect(codec.finish().final).toBe("Genuine final");
  });
  test("current, omitted and null revisions work; stale exact and missing anchors refuse without typed misses", async () =>
    fixture((workspace, file) => {
      for (const baseRevision of [undefined, null, revision]) {
        const p = native({ ...exact, baseRevision }).proposals[0];
        expect(p?.kind).toBe("edit");
        expect(workspace.preview(EditProposal.parse(p)).after).toContain("const a = 2;");
      }
      const text = new TextCodec();
      text.feed(
        "EDIT a.js\n<<<<<<< SEARCH\nconst a = 1;\n=======\nconst a = 2;\n>>>>>>> REPLACE\n",
      );
      expect(workspace.preview(EditProposal.parse(text.finish().proposals[0])).after).toContain(
        "const a = 2;",
      );
      for (const search of ["const a = 1;", "missing"]) {
        const p = proposal({
          ...exact,
          baseRevision: stale,
          operations: [{ search, replace: "changed" }],
        });
        expect(() => workspace.preview(p)).toThrow(/base revision is stale/);
        try {
          workspace.preview(p);
        } catch (error) {
          expect(error).not.toBeInstanceOf(AnchorMissError);
        }
      }
      expect(() =>
        workspace.preview(
          proposal({
            path: "new.js",
            create: true,
            baseRevision: stale,
            operations: [{ search: "", replace: "new" }],
          }),
        ),
      ).toThrow(/base revision is stale/);
      expect(readFileSync(file, "utf8")).toBe(original);
    }));
  test("non-one, duplicate and overlapping anchors refuse; historical shape remains parseable", async () =>
    fixture((workspace, file) => {
      for (const [search, expectedMatches] of [
        ["= 1;", 2],
        ["aa", 1],
        ["= 1;", 1],
      ] as const) {
        const p = { ...exact, operations: [{ search, replace: "changed", expectedMatches }] };
        expect(() => workspace.preview(proposal(p))).toThrow(/exactly one|appears 2 times/);
        if (expectedMatches === 2) expect(native(p).proposals).toHaveLength(0);
      }
      for (const flag of ["create", "rewrite"]) {
        expect(() =>
          workspace.preview(
            proposal({
              path: flag === "create" ? "new.js" : "a.js",
              [flag]: true,
              operations: [{ search: "", replace: "changed", expectedMatches: 2 }],
            }),
          ),
        ).toThrow(/exactly one/);
      }
      const sequential = proposal({
        ...exact,
        operations: [...exact.operations, { search: "const a = 2;", replace: "const a = 3;" }],
      });
      expect(workspace.preview(sequential).after).toContain("const a = 3;");
      expect(readFileSync(file, "utf8")).toBe(original);
    }));
  test("pre-set rewrite cannot request approval; guarded internal rewrite still uses normal approval", async () =>
    fixture(async (workspace, file) => {
      const run = new Run({ workspace, runTool: async () => ({ ok: true, output: "" }) });
      const approvals: string[] = [];
      const drain = (async () => {
        for await (const event of run.events())
          if (event.type === "approval.requested") {
            approvals.push(event.id);
            run.send({ type: "approve", id: event.id, decision: "always" });
          }
      })();
      run.start("change harmless fixture");
      const result = await run.submit({
        text: "",
        proposals: [proposal({ ...exact, rewrite: true })],
        final: null,
      });
      expect(result.results[0]?.ok).toBe(false);
      expect(approvals).toEqual([]);
      expect(readFileSync(file, "utf8")).toBe(original);
      await run.submit({
        text: "",
        proposals: [{ kind: "call", tool: "read", arguments: { path: "a.js" } }],
        final: null,
      });
      const create = proposal({
        path: "a.js",
        create: true,
        baseRevision: revision,
        operations: [{ search: "", replace: "replacement\n" }],
      });
      await run.submit({ text: "", proposals: [create], final: null });
      run.close();
      await drain;
      expect(approvals).toHaveLength(1);
      expect(readFileSync(file, "utf8")).toBe("replacement\n");
    }));
});
