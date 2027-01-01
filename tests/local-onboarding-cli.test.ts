import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test, vi } from "vitest";
import { main } from "../src/cli.js";

async function cli(args: string[], root: string) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main([...args, "--repo", root, "--json"], {
    out: (s) => out.push(s),
    err: (s) => err.push(s),
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}
async function repo() {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-local-onboarding-")));
  writeFileSync(
    path.join(root, "package.json"),
    JSON.stringify({ scripts: { test: "node verify.cjs" } }),
  );
  writeFileSync(path.join(root, "note.txt"), "old\n");
  writeFileSync(
    path.join(root, "verify.cjs"),
    "require('node:assert/strict').equal(require('node:fs').readFileSync('note.txt','utf8'),'new\\n');\n",
  );
  return root;
}

describe("local model first-run onboarding", () => {
  test("init stays offline, catalog only never generates, wrong model and HTTP-200 proxy errors fail, valid run verifies", async () => {
    const root = await repo();
    let gets = 0,
      posts = 0,
      turns = 0;
    let completionBody: object = { error: { message: "offline runtime" } };
    const observedAuth: (string | undefined)[] = [];
    const server = createServer((req, res) => {
      observedAuth.push(req.headers.authorization);
      if (req.headers.authorization !== "Bearer synthetic-local-test-token") {
        res.writeHead(401).end();
        return;
      }
      if (req.method === "GET" && req.url === "/v1/models") {
        gets++;
        res
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify({ data: [{ id: "tiny-local", context_length: 8192 }] }));
        return;
      }
      if (req.method !== "POST" || req.url !== "/v1/chat/completions") {
        res.writeHead(404).end();
        return;
      }
      const chunks: Buffer[] = [];
      req.on("data", (chunk) => chunks.push(chunk));
      req.on("end", () => {
        posts++;
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (body.model !== "tiny-local") {
          res.writeHead(400).end();
          return;
        }
        if (body.stream !== true) {
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify(completionBody));
          return;
        }
        const content =
          ++turns === 1
            ? "EDIT note.txt\n<<<<<<< SEARCH\nold\n=======\nnew\n>>>>>>> REPLACE\n"
            : "DONE note updated\n";
        res
          .writeHead(200, { "content-type": "text/event-stream" })
          .end(
            `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\ndata: [DONE]\n\n`,
          );
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (typeof address !== "object" || address === null) throw Error("no port");
    const url = `http://127.0.0.1:${address.port}/v1`;
    vi.stubEnv("LOCAL_TEST_TOKEN", "synthetic-local-test-token");
    try {
      const first = await cli(
        ["init", "--url", `${url}/`, "--api-key-env", "LOCAL_TEST_TOKEN"],
        root,
      );
      expect(first.code, first.err).toBe(0);
      expect(gets + posts).toBe(0);
      const config = readFileSync(path.join(root, "forge.json"), "utf8");
      expect(JSON.parse(config)).toEqual({
        url,
        apiKeyEnv: "LOCAL_TEST_TOKEN",
        verify: [["npm", "test"]],
      });
      expect(config).not.toContain("synthetic-local-test-token");
      const catalog = await cli(["doctor", "--catalog-only"], root);
      expect(catalog.code).toBe(0);
      expect(JSON.parse(catalog.out)).toMatchObject({
        provider: { selectedModel: "tiny-local", contextWindow: 8192, completionChecked: false },
      });
      expect(gets).toBe(1);
      expect(posts).toBe(0);
      const wrong = await cli(["doctor", "--model", "wrong-model"], root);
      expect(wrong.code).toBe(2);
      expect(JSON.parse(wrong.out).nextSteps).toContainEqual(
        expect.stringContaining("--model <id>"),
      );
      expect(posts).toBe(0);
      const broken = await cli(["doctor"], root);
      expect(broken.code).toBe(2);
      expect(JSON.parse(broken.out)).toMatchObject({
        provider: {
          models: ["tiny-local"],
          contextWindow: 8192,
          completionChecked: true,
          error: expect.stringContaining("without a usable completion"),
        },
      });
      const stopped = await cli(["run", "Change note.txt from old to new.", "--yes"], root);
      expect(stopped.code).toBe(2);
      expect(turns).toBe(0);
      expect(readFileSync(path.join(root, "note.txt"), "utf8")).toBe("old\n");
      completionBody = { choices: [{ message: { content: "  \n", reasoning_content: "\t" } }] };
      const blank = await cli(["doctor"], root);
      expect(blank.code).toBe(2);
      expect(JSON.parse(blank.out).provider.error).toContain("without a usable completion");
      const blankRun = await cli(["run", "Change note.txt from old to new.", "--yes"], root);
      expect(blankRun.code).toBe(2);
      expect(turns).toBe(0);
      expect(readFileSync(path.join(root, "note.txt"), "utf8")).toBe("old\n");
      completionBody = { choices: [{ message: { content: null, reasoning_content: "thinking" } }] };
      const thinking = await cli(["doctor"], root);
      expect(thinking.code).toBe(0);
      expect(JSON.parse(thinking.out).provider.completionChecked).toBe(true);
      completionBody = { choices: [{ message: { content: "OK" } }] };
      const healthy = await cli(["doctor"], root);
      expect(healthy.code).toBe(0);
      const success = await cli(["run", "Change note.txt from old to new.", "--yes"], root);
      expect(success.code, success.err + success.out).toBe(0);
      expect(JSON.parse(success.out).ok).toBe(true);
      expect(readFileSync(path.join(root, "note.txt"), "utf8")).toBe("new\n");
      expect(turns).toBe(2);
      expect(observedAuth.every((value) => value === "Bearer synthetic-local-test-token")).toBe(
        true,
      );
      expect(readFileSync(path.join(root, "forge.json"), "utf8")).toBe(config);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      vi.unstubAllEnvs();
      await rm(root, { recursive: true, force: true });
    }
  }, 30000);
  test("rejects credential-bearing/invalid inputs and persists no inherited settings", async () => {
    const root = await repo();
    try {
      for (const args of [
        ["init", "--url", "http://alice:private@127.0.0.1:1234/v1"],
        ["init", "--url", "https://localhost/v1?key=secret"],
        ["init", "--url", "file:///tmp/api"],
        ["init", "--url"],
        ["init", "--model", ""],
        ["init", "--api-key-env", "not a variable"],
      ]) {
        const result = await cli(args, root);
        expect(result.code, args[0]).toBe(2);
        expect(existsSync(path.join(root, "forge.json"))).toBe(false);
        expect(result.err).not.toContain("private@");
        expect(result.err).not.toContain("key=secret");
      }
      vi.stubEnv("FORGE_URL", "http://127.0.0.1:7777/v1");
      vi.stubEnv("FORGE_MODEL", "env-model");
      const result = await cli(["init"], root);
      expect(result.code).toBe(0);
      expect(JSON.parse(readFileSync(path.join(root, "forge.json"), "utf8"))).toEqual({
        verify: [["npm", "test"]],
      });
    } finally {
      vi.unstubAllEnvs();
      await rm(root, { recursive: true, force: true });
    }
  });
  test("explicit repeat is idempotent; differing settings do not overwrite", async () => {
    const root = await repo();
    try {
      const params = ["init", "--url", "http://127.0.0.1:11434/v1", "--model", "qwen"];
      expect((await cli(params, root)).code).toBe(0);
      const old = readFileSync(path.join(root, "forge.json"));
      const same = await cli(params, root);
      expect(same.code).toBe(0);
      expect(JSON.parse(same.out).created).toBe(false);
      const conflict = await cli(["init", "--model", "other"], root);
      expect(conflict.code).toBe(2);
      expect(conflict.err).toContain("left unchanged");
      expect(readFileSync(path.join(root, "forge.json"))).toEqual(old);
      expect((await cli(["run", "test", "--catalog-only"], root)).code).toBe(2);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
