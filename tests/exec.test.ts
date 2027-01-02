import { existsSync, realpathSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import {
  commandEnvironment,
  execBounded,
  resolveCommandInvocation,
  resolveHostExecutable,
} from "../src/exec.js";

describe("command environment", () => {
  test("retains non-secret Java toolchain configuration", () => {
    const environment = commandEnvironment({
      JAVA_HOME: "/jdk",
      GRADLE_USER_HOME: "/gradle",
      OPENAI_API_KEY: "secret",
    });

    expect(environment["JAVA_HOME"]).toBe("/jdk");
    expect(environment["GRADLE_USER_HOME"]).toBe("/gradle");
    expect(environment["OPENAI_API_KEY"]).toBeUndefined();
  });
});

describe("run command normalization", () => {
  test("executes a common cd-directory-and-command form without a shell", async () => {
    const root = realpathSync(await mkdtemp(path.join(tmpdir(), "exec-cwd-")));
    try {
      await mkdir(path.join(root, "build"));

      const resolved = resolveCommandInvocation(["cd", "build", "&&", "make", "-j4"], root);

      expect(resolved.ok).toBe(true);
      if (!resolved.ok) throw new Error(resolved.output);
      expect(resolved.command).toEqual(["make", "-j4"]);
      expect(resolved.cwd).toBe(path.join(root, "build"));
      expect(resolved.notice).toMatch(/working directory.*build/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("runs the normalized command in the selected repository directory", async () => {
    const root = realpathSync(await mkdtemp(path.join(tmpdir(), "exec-cwd-run-")));
    try {
      await mkdir(path.join(root, "build"));
      const resolved = resolveCommandInvocation(
        ["cd", "build", "&&", process.execPath, "-e", "process.stdout.write(process.cwd())"],
        root,
      );
      if (!resolved.ok) throw new Error(resolved.output);

      const result = await execBounded(resolved.command, { cwd: resolved.cwd });

      expect(result.code).toBe(0);
      expect(result.output).toBe(path.join(root, "build"));
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("rejects shell chains instead of spawning misleading literal argv", async () => {
    const root = realpathSync(await mkdtemp(path.join(tmpdir(), "exec-shell-")));
    try {
      await mkdir(path.join(root, "build"));

      const resolved = resolveCommandInvocation(
        ["cd", "build", "&&", "cmake", "..", "&&", "make"],
        root,
      );

      expect(resolved.ok).toBe(false);
      if (resolved.ok) throw new Error("expected rejection");
      expect(resolved.output).toMatch(/one command|shell/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("rejects a working directory outside the repository", async () => {
    const root = realpathSync(await mkdtemp(path.join(tmpdir(), "exec-escape-")));
    try {
      const resolved = resolveCommandInvocation(["cd", "..", "&&", "make"], root);

      expect(resolved.ok).toBe(false);
      if (resolved.ok) throw new Error("expected rejection");
      expect(resolved.output).toMatch(/outside|repository/i);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("Windows npm execution without a shell", () => {
  const node = String.raw`C:\Program Files\nodejs\node.exe`;
  const npm = String.raw`C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js`;
  test("uses the bundled npm CLI through trusted Node; arguments remain literal", () => {
    const visited: string[] = [];
    const resolved = resolveHostExecutable(
      ["npm", "test", "--", "$(do not execute)"],
      "win32",
      node,
      (file) => {
        visited.push(file);
        return file === npm;
      },
    );
    expect(visited).toEqual([npm]);
    expect(resolved).toEqual({ ok: true, command: [node, npm, "test", "--", "$(do not execute)"] });
    expect(resolveHostExecutable(["npm.cmd", "test"], "win32", node, () => true)).toEqual({
      ok: true,
      command: [node, npm, "test"],
    });
  });
  test("does not use a candidate shim, PATH, or shell if bundled CLI is absent", () => {
    expect(resolveHostExecutable(["npm", "test"], "win32", node, () => false)).toMatchObject({
      ok: false,
      output: expect.stringContaining("does not use a shell fallback"),
    });
  });
  test("keeps non-Windows npm and non-npm commands unchanged", () => {
    const unexpected = () => {
      throw new Error("unexpected file lookup");
    };
    expect(resolveHostExecutable(["npm", "test"], "linux", node, unexpected)).toEqual({
      ok: true,
      command: ["npm", "test"],
    });
    expect(resolveHostExecutable(["node", "--test"], "win32", node, unexpected)).toEqual({
      ok: true,
      command: ["node", "--test"],
    });
    expect(
      resolveHostExecutable([String.raw`C:\candidate\npm.cmd`, "test"], "win32", node, unexpected),
    ).toEqual({ ok: true, command: [String.raw`C:\candidate\npm.cmd`, "test"] });
  });
});

describe("installed npm verifier", () => {
  test("runs an actual npm test script and returns its exit status without shell fallback", async () => {
    const dir = realpathSync(await mkdtemp(path.join(tmpdir(), "exec-npm-")));
    try {
      await writeFile(
        path.join(dir, "package.json"),
        JSON.stringify({
          private: true,
          scripts: { test: "node verify.cjs" },
        }),
      );
      await writeFile(path.join(dir, "verify.cjs"), 'console.log("FORGE_NPM_FIXTURE_OK");');
      const passed = await execBounded(["npm", "test"], { cwd: dir, timeoutSeconds: 30 });
      expect(passed.code, passed.output).toBe(0);
      expect(passed.output).toContain("FORGE_NPM_FIXTURE_OK");
      await writeFile(
        path.join(dir, "verify.cjs"),
        'console.error("FORGE_NPM_FIXTURE_FAIL");process.exit(7);',
      );
      const failed = await execBounded(["npm", "test"], { cwd: dir, timeoutSeconds: 30 });
      expect(failed.code, failed.output).toBe(7);
      expect(failed.output).toContain("FORGE_NPM_FIXTURE_FAIL");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 45_000);
});

describe("execBounded cancellation", () => {
  test("an already-aborted signal prevents the command from starting", async () => {
    const dir = realpathSync(await mkdtemp(path.join(tmpdir(), "exec-abort-")));
    try {
      const marker = path.join(dir, "started");
      const controller = new AbortController();
      controller.abort();

      const result = await execBounded(
        [
          process.execPath,
          "-e",
          `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'x')`,
        ],
        { cwd: dir, signal: controller.signal },
      );

      expect(result.code).toBeNull();
      expect(result.timedOut).toBe(true);
      expect(result.output).toContain("cancelled before command started");
      expect(existsSync(marker)).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
