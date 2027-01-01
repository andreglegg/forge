import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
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
import { main } from "../src/cli.js";
import { revisionOfContent } from "../src/workspace.js";

const task = "Set units to four and multiplier to five; preserve import.";
const a = "src/units.js",
  b = "src/order.js";
const at = "export const units = 2;\n";
const bt = "import { units } from './units.js';\nexport const order = units * 3;\n";
const check1 =
  "import {writeFileSync} from 'node:fs';import assert from 'node:assert/strict';import {units} from './src/units.js';writeFileSync('verifier-ran.txt','ran');assert.equal(units,4);\n";
const check2 =
  "import assert from 'node:assert/strict';import {order} from './src/order.js';assert.equal(order,20);\n";
const config = JSON.stringify({
  verify: [
    [process.execPath, "check1.mjs", "SENSITIVE_TEST_ARGUMENT"],
    [process.execPath, "check2.mjs"],
  ],
  profile: "small",
  profiles: { small: { maxTurns: 3 }, tooLarge: { maxTurns: 30 } },
});
const draft = () => ({
  version: 1,
  protected: ["check1.mjs", "check2.mjs"],
  steps: [
    { id: "units", goal: "Units four", owners: [a], checks: [0] },
    { id: "order", goal: "Multiplier five", owners: [b], checks: [1] },
  ],
});
const expected = () => ({
  version: 1,
  taskSha256: revisionOfContent(task),
  configSha256: revisionOfContent(config),
  protected: [
    { path: "check1.mjs", revision: revisionOfContent(check1) },
    { path: "check2.mjs", revision: revisionOfContent(check2) },
  ],
  steps: [
    {
      id: "units",
      goal: "Units four",
      owners: [{ path: a, revision: revisionOfContent(at) }],
      checks: [0],
    },
    {
      id: "order",
      goal: "Multiplier five",
      owners: [{ path: b, revision: revisionOfContent(bt) }],
      checks: [1],
    },
  ],
});
function put(root: string, file: string, content: string) {
  const target = path.join(root, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}
function get(root: string, file: string) {
  return readFileSync(path.join(root, file), "utf8");
}
async function fixture<T>(body: (root: string) => Promise<T> | T, git = true): Promise<T> {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-worklist-preview-")));
  try {
    put(root, a, at);
    put(root, b, bt);
    put(root, "forge.json", config);
    put(root, "check1.mjs", check1);
    put(root, "check2.mjs", check2);
    put(root, "draft.json", JSON.stringify(draft()));
    put(root, "package.json", '{"type":"module"}');
    if (git) {
      execFileSync("git", ["init", "-q"], { cwd: root, stdio: "pipe" });
      put(root, "empty-ignore.txt", "");
      execFileSync(
        "git",
        ["config", "--local", "core.excludesFile", path.join(root, "empty-ignore.txt")],
        { cwd: root, stdio: "pipe" },
      );
    }
    return await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
async function invoke(root: string, args: string[]) {
  const out: string[] = [],
    err: string[] = [];
  const code = await main(["worklist", ...args, "--repo", root], {
    out: (s) => out.push(s),
    err: (s) => err.push(s),
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}
const prepare = (root: string, ...flags: string[]) =>
  invoke(root, ["prepare", task, "--draft", "draft.json", ...flags]);
const validate = (root: string, ...flags: string[]) =>
  invoke(root, ["validate", task, "--manifest", "reviewed.json", "--json", ...flags]);
function noEffects(root: string) {
  expect(existsSync(path.join(root, ".forge"))).toBe(false);
  expect(existsSync(path.join(root, "verifier-ran.txt"))).toBe(false);
  expect(get(root, a)).toBe(at);
  expect(get(root, b)).toBe(bt);
  expect(get(root, "check1.mjs")).toBe(check1);
  expect(get(root, "check2.mjs")).toBe(check2);
}

describe("offline deterministic preview", () => {
  test("stdout byte-stable, exclusive create matches preview, validate same budget, no provider/check/session", async () =>
    fixture(async (root) => {
      let requests = 0;
      const server = createServer((_req, res) => {
        requests++;
        res.writeHead(500).end();
      });
      await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
      const address = server.address();
      if (typeof address !== "object" || address === null) throw new Error("port");
      const prior = process.env["FORGE_URL"];
      process.env["FORGE_URL"] = `http://127.0.0.1:${address.port}/v1`;
      try {
        const one = await prepare(root),
          two = await prepare(root);
        expect(one.code).toBe(0);
        expect(two.out).toBe(one.out);
        expect(JSON.parse(one.out)).toEqual(expected());
        expect(existsSync(path.join(root, "reviewed.json"))).toBe(false);
        noEffects(root);
        const created = await prepare(root, "--out", "reviewed.json");
        expect(created.code).toBe(0);
        expect(get(root, "reviewed.json")).toBe(`${one.out}\n`);
        expect(JSON.parse(created.out).created).toBe("reviewed.json");
        const review = await validate(root);
        expect(review.code).toBe(0);
        const data = JSON.parse(review.out);
        expect(data.validNow).toBe(true);
        expect(data.activationAuthorized).toBe(false);
        expect(data.verification).toBe("not-run");
        expect(data.maxTurns).toBe(3);
        expect(data.manifestSha256).toBe(revisionOfContent(`${one.out}\n`));
        expect(data.configuredChecks).toEqual(
          JSON.parse(config).verify.map((c: string[], index: number) => ({
            index,
            sha256: revisionOfContent(JSON.stringify(c)),
          })),
        );
        expect(review.out).not.toContain("SENSITIVE_TEST_ARGUMENT");
        expect(created.out).not.toContain("SENSITIVE_TEST_ARGUMENT");
        const badProfile = await validate(root, "--profile", "tooLarge");
        expect(badProfile.code).toBe(2);
        const override = await validate(root, "--profile", "tooLarge", "--max-turns", "2");
        expect(JSON.parse(override.out).maxTurns).toBe(2);
        const existing = await prepare(root, "--out", "reviewed.json");
        expect(existing.code).toBe(2);
        expect(get(root, "reviewed.json")).toBe(`${one.out}\n`);
        expect(requests).toBe(0);
        noEffects(root);
      } finally {
        if (prior === undefined) delete process.env["FORGE_URL"];
        else process.env["FORGE_URL"] = prior;
        await new Promise<void>((r) => server.close(() => r()));
      }
    }));
  test("stdout and validation work without Git, exclusive output refused", async () =>
    fixture(async (root) => {
      const result = await prepare(root);
      expect(result.code).toBe(0);
      const blocked = await prepare(root, "--out", "reviewed.json");
      expect(blocked.code).toBe(2);
      expect(existsSync(path.join(root, "reviewed.json"))).toBe(false);
      put(root, "reviewed.json", `${result.out}\n`);
      expect((await validate(root)).code).toBe(0);
      noEffects(root);
    }, false));
  test("new review refuses stale owner/config/check and changed task", async () =>
    fixture(async (root) => {
      expect((await prepare(root, "--out", "reviewed.json")).code).toBe(0);
      const original = get(root, "reviewed.json");
      for (const [file, text] of [
        [a, at],
        ["check1.mjs", check1],
        ["forge.json", config],
      ] as const) {
        put(root, file, `${text}\n`);
        expect((await validate(root)).code).toBe(2);
        put(root, file, text);
      }
      expect(
        (await invoke(root, ["validate", "different task", "--manifest", "reviewed.json"])).code,
      ).toBe(2);
      expect(get(root, "reviewed.json")).toBe(original);
      noEffects(root);
    }));
  test.each([
    "unknown",
    "duplicate-key",
    "hash",
    "bad-index",
    "overlap",
    "draft-overlap",
    "test-owner",
    "traversal",
    "missing",
    "oversized",
    "hardlink",
  ])("reject %s draft before output creation", async (kind) =>
    fixture(async (root) => {
      const d = draft();
      const [first, second] = d.steps;
      if (first === undefined || second === undefined) throw new Error("fixture steps");
      let text: string | undefined;
      switch (kind) {
        case "unknown":
          Object.assign(d, { commands: ["evil"] });
          break;
        case "duplicate-key":
          text = JSON.stringify(d).replace('"version":1', '"version":2,"version":1');
          break;
        case "hash":
          Object.assign(d, { taskSha256: "a".repeat(64) });
          break;
        case "bad-index":
          first.checks = [2];
          break;
        case "overlap":
          second.owners = [a];
          break;
        case "draft-overlap":
          d.protected = ["draft.json"];
          break;
        case "test-owner":
          first.owners = ["check1.mjs"];
          break;
        case "traversal":
          first.owners = ["src/../src/units.js"];
          break;
        case "missing":
          first.owners = ["src/missing.js"];
          break;
        case "oversized":
          text = " ".repeat(8193);
          break;
        case "hardlink":
          linkSync(path.join(root, a), path.join(root, "alias.js"));
          break;
      }
      put(root, "draft.json", text ?? JSON.stringify(d));
      const result = await prepare(root, "--out", "reviewed.json");
      expect(result.code).toBe(2);
      expect(existsSync(path.join(root, "reviewed.json"))).toBe(false);
      noEffects(root);
    }),
  );
  test("directory junction draft/source, oversized config and ignored source refused", async () =>
    fixture(async (root) => {
      symlinkSync(path.join(root, "src"), path.join(root, "alias"), "junction");
      const d = draft();
      const first = d.steps[0];
      if (first === undefined) throw new Error("fixture step");
      first.owners = ["alias/units.js"];
      put(root, "draft.json", JSON.stringify(d));
      expect((await prepare(root, "--out", "reviewed.json")).code).toBe(2);
      put(root, "draft.json", JSON.stringify(draft()));
      put(root, "forge.json", " ".repeat(512 * 1024 + 1));
      expect((await prepare(root, "--out", "reviewed.json")).code).toBe(2);
      put(root, "forge.json", config);
      put(root, ".gitignore", `${a}\n`);
      expect((await prepare(root, "--out", "reviewed.json")).code).toBe(2);
      expect(existsSync(path.join(root, "reviewed.json"))).toBe(false);
      noEffects(root);
    }));
  test("exclusive output refuses ignored, reserved, nested/link/escape, protected and existing case-alias destinations", async () =>
    fixture(async (root) => {
      put(root, ".gitignore", "ignored.json\n");
      put(root, "Reviewed.JSON", "old contents");
      symlinkSync(path.join(root, "src"), path.join(root, "alias"), "junction");
      mkdirSync(path.join(root, "temporary-target"));
      symlinkSync(path.join(root, "temporary-target"), path.join(root, "broken.json"), "junction");
      await rm(path.join(root, "temporary-target"), { recursive: true, force: true });
      put(root, "Deleted.json", "deleted prior user data");
      execFileSync("git", ["add", "--", "Deleted.json"], { cwd: root, stdio: "pipe" });
      await rm(path.join(root, "Deleted.json"));
      for (const name of [
        "ignored.json",
        "credentials.json",
        "CON.json",
        "src/new.json",
        "alias/new.json",
        "../new.json",
        "forge.json",
        "draft.json",
        "reviewed.json",
        "broken.json",
        "deleted.json",
      ]) {
        const result = await prepare(root, "--out", name);
        expect(result.code).toBe(2);
      }
      expect(get(root, "Reviewed.JSON")).toBe("old contents");
      expect(get(root, "forge.json")).toBe(config);
      expect(existsSync(path.join(root, "ignored.json"))).toBe(false);
      expect(existsSync(path.join(root, "src/new.json"))).toBe(false);
      noEffects(root);
    }));
  test.each(
    [
      ["--yes"],
      ["--draft", "draft.json"],
      ["--profile", "tooLarge"],
      ["--max-turns", "30"],
      ["--url", "http://127.0.0.1:1"],
      ["--out", "reviewed.json", "--out", "other.json"],
    ].map((flags) => ({ flags })),
  )("reject unsupported/duplicate/budget flags $flags", async ({ flags }) =>
    fixture(async (root) => {
      expect((await prepare(root, ...flags)).code).toBe(2);
      expect(existsSync(path.join(root, "reviewed.json"))).toBe(false);
      noEffects(root);
    }),
  );
  test("validate cannot use execution flags or invoke commands", async () =>
    fixture(async (root) => {
      expect((await prepare(root, "--out", "reviewed.json")).code).toBe(0);
      expect((await validate(root, "--yes")).code).toBe(2);
      expect((await validate(root, "--out", "other.json")).code).toBe(2);
      noEffects(root);
    }));
});

test("installed launcher skips updater only for offline worklist command, even with leading flags", async () => {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-preview-launcher-")));
  try {
    put(root, "package.json", '{"type":"module","version":"0.2.2"}');
    mkdirSync(path.join(root, "bin"), { recursive: true });
    copyFileSync(path.resolve("bin/forge"), path.join(root, "bin/forge"));
    put(root, "dist/update.js", "throw new Error('UPDATER_IMPORTED');\n");
    put(
      root,
      "dist/cli.js",
      "export async function main(argv){console.log(JSON.stringify(argv));return 0;}\n",
    );
    for (const args of [
      ["worklist", "prepare", "task"],
      ["--repo", "example", "worklist", "validate", "task"],
    ]) {
      const result = spawnSync(process.execPath, [path.join(root, "bin/forge"), ...args], {
        cwd: root,
        encoding: "utf8",
      });
      expect(result.status).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual(args);
    }
    const ordinary = spawnSync(
      process.execPath,
      [path.join(root, "bin/forge"), "run", "worklist"],
      { cwd: root, encoding: "utf8" },
    );
    expect(ordinary.status).not.toBe(0);
    expect(ordinary.stderr).toContain("UPDATER_IMPORTED");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
