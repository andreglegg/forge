/** Trusted greenfield judge: candidate code never runs inside the judge process. */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, readdirSync, readFileSync, rmSync } from "node:fs";

const RUNS = 3;
const runNode = (source, args = []) => {
  const result = spawnSync(process.execPath, ["--input-type=module", "--eval", source, ...args], {
    encoding: "utf8",
    timeout: 10000,
  });
  assert.strictEqual(
    result.status,
    0,
    `store subprocess failed: ${result.error?.message ?? result.stderr}`,
  );
  return result.stdout.trim();
};
const prefix = `
  import assert from 'node:assert/strict';
  import { addTask, listTasks, completeTask } from './src/store.js';
  const snapshot = async () => (await listTasks()).map(({id, text, done}) => ({id,text,done})).sort((a,b)=>a.text.localeCompare(b.text));
`;
function persisted() {
  assert.ok(existsSync("tasks.json"), "store must persist to tasks.json");
  assert.ok(lstatSync("tasks.json").isFile(), "tasks.json must be a regular file");
  const bytes = readFileSync("tasks.json", "utf8");
  JSON.parse(bytes);
  return bytes;
}
assert.ok(existsSync("test"), "no test/ directory was created");
assert.ok(
  readdirSync("test", { withFileTypes: true }).some(
    (entry) => entry.isFile() && entry.name.endsWith(".js"),
  ),
  "test/ contains no .js test files",
);
// A successful empty test file can be reported as a passing file wrapper.
// Use Node's event reporter, excluding file wrappers, skipped and todo cases.
const reporter = `data:text/javascript,${encodeURIComponent(`import path from "node:path";
export default async function* (source) {
  let actualPasses = 0;
  for await (const event of source) {
    const data = event.data;
    if (event.type === 'test:pass' && data.details.type === 'test' && !data.skip && !data.todo && data.file && path.resolve(data.name) !== path.resolve(data.file) && data.name !== data.entryFile) actualPasses++;
  }
  yield JSON.stringify({actualPasses});
}`)}`;
// A passing suite must pass repeatedly, before independent behavior checks.
for (let run = 1; run <= RUNS; run += 1) {
  rmSync("tasks.json", { force: true });
  const result = spawnSync(process.execPath, ["--test", `--test-reporter=${reporter}`], {
    encoding: "utf8",
    timeout: 25000,
  });
  assert.strictEqual(
    result.status,
    0,
    `agent test suite failed on run ${run} of ${RUNS}: ${result.error?.message ?? `${result.stdout} ${result.stderr}`.slice(-1500)}`,
  );
  const counts = JSON.parse(result.stdout);
  assert.ok(counts.actualPasses > 0, "no actual passing test cases executed");
}

// Behaviour is checked last, after all candidate-authored test commands.
rmSync("tasks.json", { force: true });
const tasks = JSON.parse(
  runNode(`${prefix}
  await addTask('one'); await addTask('two');
  console.log(JSON.stringify(await snapshot()));
`),
);
assert.strictEqual(tasks.length, 2, "listTasks should return both added tasks");
assert.deepEqual(
  tasks.map((task) => task.text),
  ["one", "two"],
);
assert.equal(new Set(tasks.map((task) => task.id)).size, 2, "task ids must be distinct");
assert.ok(tasks.every((task) => Number.isFinite(task.id) && task.done === false));
const before = persisted();
const completed = tasks.map((task, i) => ({ ...task, done: i === 0 }));
const reopened = JSON.parse(
  runNode(
    `${prefix}
  const expected = JSON.parse(process.argv[1]);
  assert.deepEqual(await snapshot(), expected, 'tasks must survive a fresh Node process');
  await completeTask(expected[0].id);
  console.log(JSON.stringify(await snapshot()));
`,
    [JSON.stringify(tasks)],
  ),
);
assert.deepEqual(reopened, completed, "completeTask must affect only the requested task");
assert.notEqual(persisted(), before, "completion must change persisted state");
assert.deepEqual(
  JSON.parse(runNode(`${prefix}console.log(JSON.stringify(await snapshot()));`)),
  completed,
  "completion must survive another fresh Node process",
);
persisted();

console.log("ok");
