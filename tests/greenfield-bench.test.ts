import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { fingerprintSuite, loadSuite, runTask } from "../src/bench.js";
import { main } from "../src/cli.js";

const suite = path.resolve("bench");
const disk = `import {existsSync, readFileSync, writeFileSync} from 'node:fs';
const read = () => existsSync('tasks.json') ? JSON.parse(readFileSync('tasks.json','utf8')) : [];
const save = a => writeFileSync('tasks.json',JSON.stringify(a));
export function addTask(text){const a=read();a.push({id:a.length+1,text,done:false});save(a)}
export const listTasks=read;
export function completeTask(id){const a=read();a.find(t=>t.id===id).done=true;save(a)}
`;
const memory = `let tasks=[]; export function addTask(text){tasks.push({id:tasks.length+1,text,done:false})}
export function listTasks(){return tasks} export function completeTask(id){tasks.find(t=>t.id===id).done=true}`;
const green = `import test from 'node:test'; import assert from 'node:assert/strict';
test('sample',()=>assert.ok(true));`;
const red = `import test from 'node:test'; import assert from 'node:assert/strict'; test('failing',()=>assert.fail('failure'));`;
const task = loadSuite(suite).find((t) => t.name === "16-greenfield-tests");
if (!task) throw new Error("greenfield task missing");
const greenfield = task;

async function run(
  store: string,
  testCode: string | null = green,
  claim: object = { ok: true },
  npmScript?: string,
) {
  // An offline scripted agent writes exactly the candidate files through an
  // actual subprocess. The candidate's fake judge cannot influence scoring.
  const script = `const fs=require('node:fs');fs.mkdirSync('src');fs.writeFileSync('src/store.js',${JSON.stringify(store)});${testCode === null ? "" : `fs.mkdirSync('test');fs.writeFileSync('test/store.test.js',${JSON.stringify(testCode)});`}${npmScript === undefined ? "" : `fs.writeFileSync('package.json', JSON.stringify({type:'module',scripts:{test:${JSON.stringify(npmScript)}}}));`}fs.writeFileSync('judge.mjs','console.log("ok")');fs.writeFileSync('check.js','console.log("ok")');console.log(${JSON.stringify(JSON.stringify(claim))});`;
  return runTask(greenfield, { binary: "unused", agentCommand: [process.execPath, "-e", script] });
}

describe("trusted greenfield benchmark (no model)", () => {
  test("accepts real restart persistence, absent usage remains unknown", async () => {
    const outcome = await run(disk);
    expect(outcome).toMatchObject({
      passed: true,
      agentClaimedSuccess: true,
      turns: null,
      toolCalls: null,
    });
  });
  test("rejects memory-only implementation despite fake judge and success claim", async () => {
    const outcome = await run(memory);
    expect(outcome).toMatchObject({ passed: false, agentClaimedSuccess: true });
    expect(outcome.detail).toContain("trusted judge failed");
  });
  test("rejects dummy JSON persistence", async () => {
    expect(
      (
        await run(
          `import {writeFileSync} from 'node:fs';writeFileSync('tasks.json','[]');${memory}`,
        )
      ).passed,
    ).toBe(false);
  });
  test("rejects deleting state upon completion", async () => {
    expect(
      (
        await run(
          disk.replace(
            "a.find(t=>t.id===id).done=true;save(a)",
            "a.find(t=>t.id===id).done=true;writeFileSync('tasks.json','[]')",
          ),
        )
      ).passed,
    ).toBe(false);
  });
  test("rejects changing another task's state", async () => {
    expect(
      (await run(disk.replace("a.find(t=>t.id===id).done=true", "a.forEach(t=>t.done=true)")))
        .passed,
    ).toBe(false);
  });
  test("rejects failed agent-authored suite and preserves reported zero metrics", async () => {
    const outcome = await run(disk, red, { ok: true, usage: { turns: 0, actions: 0 } });
    expect(outcome).toMatchObject({ passed: false, turns: 0, toolCalls: 0 });
    expect(outcome.detail).toContain("npm test");
  });
  test("rejects a missing test directory", async () => {
    expect((await run(disk, null)).passed).toBe(false);
  });
  test("rejects a suite that only passes once", async () => {
    const flaky = `import test from 'node:test'; import assert from 'node:assert/strict'; import {existsSync,writeFileSync} from 'node:fs';
    test('second run fails',()=>{assert.equal(existsSync('test-count'),false);writeFileSync('test-count','1')});`;
    const outcome = await run(disk, flaky);
    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("npm test");
  });
  test("rejects a passing empty test file, even with a no-op npm script", async () => {
    const outcome = await run(
      disk,
      "// no test declared",
      { ok: true },
      'node -e "process.exit(0)"',
    );
    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("no actual passing test cases executed");
  });
  test("rejects a suite consisting only of skipped tests", async () => {
    const outcome = await run(disk, "import test from 'node:test';test.skip('not run',()=>{});");
    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("no actual passing test cases executed");
  });
  test("rejects a passing npm test script that destroys the store", async () => {
    const outcome = await run(
      disk,
      green,
      { ok: true },
      "node -e \"require('node:fs').writeFileSync('src/store.js','export default null')\"",
    );
    expect(outcome.passed).toBe(false);
    expect(outcome.detail).toContain("trusted judge failed");
  });
  test("external scripted benchmark needs no Forge model or endpoint", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "forge-offline-cli-"));
    try {
      const directory = path.join(root, "one");
      mkdirSync(path.join(directory, "repo"), { recursive: true });
      writeFileSync(
        path.join(directory, "task.json"),
        JSON.stringify({ prompt: "test", verify: [["node", "-e", "process.exit(0)"]] }),
      );
      const out: string[] = [];
      const err: string[] = [];
      const exit = await main(
        [
          "bench",
          root,
          "--repo",
          root,
          "--agent",
          "node -e process.exit(0)",
          "--url",
          "http://127.0.0.1:1/v1",
          "--json",
        ],
        { out: (s) => out.push(s), err: (s) => err.push(s) },
      );
      expect(exit, err.join("\n")).toEqual(0);
      expect(JSON.parse(out.join("\n"))).toMatchObject({
        passed: 1,
        total: 1,
        identity: { model: null },
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
  test("missing judge is not silently dropped; different judge changes identity", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "forge-judge-"));
    try {
      const destination = path.join(root, "16-greenfield-tests");
      cpSync(path.join(suite, "16-greenfield-tests"), destination, { recursive: true });
      const old = fingerprintSuite(loadSuite(root));
      const judge = path.join(destination, "judge.mjs");
      writeFileSync(judge, `${readFileSync(judge, "utf8")}\n// changed\n`);
      expect(fingerprintSuite(loadSuite(root))).not.toEqual(old);
      await rm(judge);
      expect(() => loadSuite(root)).toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
