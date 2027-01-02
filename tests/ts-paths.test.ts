import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { main, taskContext } from "../src/cli.js";
import { planChangeImpact } from "../src/impact.js";
import {
  buildRepositoryRelationships,
  createRepositoryModuleResolver,
  relatedRepository,
} from "../src/relationships.js";
import { indexRepository } from "../src/repository.js";
import { aliasPathPresence, inspectDirectAliasPath } from "../src/ts-paths.js";
import { Workspace } from "../src/workspace.js";

const app = "packages/app/src/cart.ts";
const shared = "packages/shared/src/rate.ts";
const local = "packages/app/src/rate.ts";
const testFile = "packages/app/tests/cart.test.ts";
const source = 'import { RATE } from "@shared/rate";\nexport const total = RATE;\n';
const configPath = "packages/app/tsconfig.json";
function put(root: string, relative: string, content: string) {
  const target = path.join(root, ...relative.split("/"));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}
async function fixture<T>(body: (root: string) => Promise<T> | T): Promise<T> {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), "forge-ts-paths-")));
  try {
    put(root, app, source);
    put(root, shared, "export const RATE = 10 as const;\n");
    put(root, local, "export const RATE = 99 as const;\n");
    put(root, testFile, 'import { total } from "../src/cart";\nconst requireTwelve: 12 = total;\n');
    put(root, "packages/app/package.json", '{"name":"@fixture/app"}');
    put(root, "packages/shared/package.json", '{"name":"@fixture/shared"}');
    put(
      root,
      configPath,
      '{\n // JSONC paths, no shell or package resolver\n "compilerOptions": {"module":"ESNext","moduleResolution":"Bundler","strict":true,"noEmit":true,"baseUrl":".","paths":{"@shared/*":["../shared/src/*"]}},\n "include":["src/**/*","tests/**/*"],\n}',
    );
    return await body(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
function setConfig(
  root: string,
  paths: Record<string, string[]>,
  top: Record<string, unknown> = {},
  options: Record<string, unknown> = {},
) {
  put(
    root,
    configPath,
    JSON.stringify({ compilerOptions: { baseUrl: ".", paths, ...options }, ...top }),
  );
}
function deps(root: string, importer = app, contents = source) {
  return createRepositoryModuleResolver(root, indexRepository(root))(importer, contents);
}

describe("portable direct alias component guard", () => {
  test("Windows lexical spelling can name regular components without matching a different realpath display string", () => {
    // Simulated Windows drive/case/short-name spellings. The direct path
    // guard proves the components by lstat, not by string equality with the
    // alternate realpath display. Actual Windows CI validates the full resolver.
    const nativeRoot = "C:\\Users\\RUNNER~1\\AppData\\Local\\Temp\\repo";
    const regularDirectory = {
      isSymbolicLink: () => false,
      isDirectory: () => true,
      isFile: () => false,
    };
    const regularFile = {
      isSymbolicLink: () => false,
      isDirectory: () => false,
      isFile: () => true,
    };
    const junction = { isSymbolicLink: () => true, isDirectory: () => false, isFile: () => false };
    const visited: string[] = [];
    const relative = "src/rate.ts";
    const inspect = (file: string) => {
      visited.push(file);
      return file.endsWith("rate.ts") ? regularFile : regularDirectory;
    };
    const direct = inspectDirectAliasPath(nativeRoot, relative, inspect, path.win32.join);
    expect(direct).toEqual({ state: "file", lexical: `${nativeRoot}\\src\\rate.ts` });
    expect(visited).toEqual([`${nativeRoot}\\src`, `${nativeRoot}\\src\\rate.ts`]);
    const alternate = "c:\\Users\\runneradmin\\AppData\\Local\\Temp\\repo\\src\\rate.ts";
    const canonical = (p: string) => p.toLowerCase().replace("runner~1", "runneradmin");
    const sameIdentity = (left: string, right: string) => canonical(left) === canonical(right);
    expect(
      aliasPathPresence(
        nativeRoot,
        relative,
        true,
        () => alternate,
        inspect,
        path.win32.join,
        sameIdentity,
      ),
    ).toBe("eligible");
    expect(
      aliasPathPresence(
        nativeRoot,
        relative,
        true,
        () => alternate.replace("rate.ts", "other.ts"),
        inspect,
        path.win32.join,
        sameIdentity,
      ),
    ).toBe("blocked");
    expect(
      aliasPathPresence(
        nativeRoot,
        relative,
        false,
        () => alternate,
        inspect,
        path.win32.join,
        sameIdentity,
      ),
    ).toBe("blocked");
    expect(
      aliasPathPresence(
        nativeRoot,
        relative,
        true,
        () => alternate,
        () => junction,
        path.win32.join,
        sameIdentity,
      ),
    ).toBe("blocked");
    expect(inspectDirectAliasPath(nativeRoot, relative, () => junction, path.win32.join)).toEqual({
      state: "blocked",
    });
    expect(
      inspectDirectAliasPath(nativeRoot, relative, () => regularFile, path.win32.join),
    ).toEqual({ state: "blocked" });
    expect(inspectDirectAliasPath(nativeRoot, "../outside.ts", inspect, path.win32.join)).toEqual({
      state: "blocked",
    });
  });
});

describe("bounded explicit TypeScript paths mapping", () => {
  test("shares exact cross-package alias edge with related, impact and named context", async () =>
    fixture(async (root) => {
      const index = indexRepository(root);
      const graph = buildRepositoryRelationships(root, index);
      expect(graph.outgoing.get(app)).toEqual([shared]);
      expect(graph.incoming.get(shared)).toEqual([app]);
      expect(relatedRepository(root, shared, { index, graph }).dependents).toEqual([app]);
      const impact = planChangeImpact(root, [shared], { index, graph });
      expect(impact.affected).toEqual(expect.arrayContaining([app, shared, testFile]));
      expect(impact.tests).toContain(testFile);
      const context = await taskContext(new Workspace(root), "Fix cart calculation", 24_000);
      expect(context.receipt.items.find((item) => item.path === shared)?.reason).toBe(
        `imported by ${app}`,
      );
      expect(context.text).toContain("export const RATE = 10 as const;");
      expect(context.text).not.toContain("export const RATE = 99 as const;");
    }));
  test("exact rule wins, longest wildcard prefix wins, first usable direct target wins", async () =>
    fixture((root) => {
      setConfig(root, {
        "@*": ["src/*"],
        "@shared/*": ["missing/*", "../shared/src/*"],
        "@shared/rate": ["src/rate.ts"],
      });
      expect(deps(root)).toEqual([local]);
      setConfig(root, { "@*": ["src/*"], "@shared/*": ["missing/*", "../shared/src/*"] });
      expect(deps(root)).toEqual([shared]);
      setConfig(root, { "@shared/*": ["../shared/src/*"] }, {}, { baseUrl: undefined });
      expect(deps(root)).toEqual([shared]);
    }));
  test("equally specific wildcard or unsupported compiler module suffix is not guessed", async () =>
    fixture((root) => {
      setConfig(root, { "@shared/*e": ["src/rate.ts"], "@shared/*te": ["../shared/src/rate.ts"] });
      expect(deps(root)).toEqual([]);
      setConfig(root, { "@shared/*": ["../shared/src/*"] }, {}, { moduleSuffixes: [".ios", ""] });
      expect(deps(root)).toEqual([]);
    }));
  test("over-budget alias specifier scan is explicitly truncated", async () =>
    fixture((root) => {
      put(
        root,
        app,
        source + Array.from({ length: 65 }, (_, n) => `import "@shared/missing${n}";`).join("\n"),
      );
      const graph = buildRepositoryRelationships(root);
      expect(graph.outgoing.get(app)).toEqual([]);
      expect(graph.truncated).toBe(true);
    }));
  test("ambiguous targets, invalid exact mappings and package/directory guesses omitted", async () =>
    fixture((root) => {
      put(root, "packages/shared/src/rate.js", "export const RATE = 11;\n");
      expect(deps(root)).toEqual([]);
      setConfig(root, { "@shared/rate": ["../shared/src/rate.ts"] });
      expect(deps(root)).toEqual([shared]);
      setConfig(root, {
        "@shared/rate": ["../../../../escape.ts"],
        "@shared/*": ["../shared/src/*.ts"],
      });
      expect(deps(root)).toEqual([]);
      setConfig(root, { "@shared/rate": ["/tmp/outside.ts"] });
      expect(deps(root)).toEqual([]);
      setConfig(root, { "@shared/rate": ["C:/outside.ts"] });
      expect(deps(root)).toEqual([]);
      put(root, "packages/shared/src/module/index.ts", "export const RATE = 10;");
      setConfig(root, { "@shared/rate": ["../shared/src/module", "src/rate.ts"] });
      expect(deps(root)).toEqual([]);
    }));
  test("nearest config shadows outer and only eligible included files map", async () =>
    fixture((root) => {
      put(
        root,
        "tsconfig.json",
        JSON.stringify({ compilerOptions: { paths: { "@shared/*": ["packages/shared/src/*"] } } }),
      );
      put(root, "packages/app/src/tsconfig.json", '{"extends":"../tsconfig.json"}');
      expect(deps(root)).toEqual([]);
      put(
        root,
        "packages/app/src/tsconfig.json",
        '{"compilerOptions":{"paths":{"@shared/*":["*"]}}}',
      );
      expect(deps(root)).toEqual([local]);
      put(
        root,
        "packages/app/src/tsconfig.json",
        '{"compilerOptions":{"paths":{"@shared/*":["*"]}},"exclude":["cart.ts"]}',
      );
      expect(deps(root)).toEqual([]);
      put(
        root,
        "packages/app/src/tsconfig.json",
        '{"compilerOptions":{"paths":{"@shared/*":["*"]}},"files":["rate.ts"]}',
      );
      expect(deps(root)).toEqual([]);
    }));
  test("ignored closer config shadows an indexed mapping without being read", async () =>
    fixture((root) => {
      execFileSync("git", ["init", "-q"], { cwd: root });
      put(root, ".gitignore", "packages/app/src/tsconfig.json\n");
      put(
        root,
        "packages/app/src/tsconfig.json",
        '{"compilerOptions":{"paths":{"@shared/*":["*"]}}}',
      );
      expect(
        indexRepository(root).entries.some(
          (entry) => entry.path === "packages/app/src/tsconfig.json",
        ),
      ).toBe(false);
      expect(deps(root)).toEqual([]);
    }));
  test("AST ignores comments, fake string imports, computed imports and unconfigured bare packages", async () =>
    fixture((root) => {
      const text = [
        '// import { RATE } from "@shared/rate";',
        "const text = 'import { RATE } from \"@shared/rate\";';",
        'const key = "@shared/rate"; import(key);',
        'const require = () => null; require("@shared/rate");',
        'import { x } from "rate";',
      ].join("\n");
      expect(deps(root, app, text)).toEqual([]);
      expect(
        deps(
          root,
          app,
          'export { RATE } from "@shared/rate"; export const load = () => import("@shared/rate");',
        ),
      ).toEqual([shared]);
      expect(deps(root, app, 'import { RATE } from "@shared/../rate";')).toEqual([]);
    }));
  test("truncated index and stale/deleted targets are not positive alias evidence", async () =>
    fixture(async (root) => {
      const index = indexRepository(root);
      expect(
        createRepositoryModuleResolver(root, { ...index, truncated: true })(app, source),
      ).toEqual([]);
      const resolve = createRepositoryModuleResolver(root, index);
      await rm(path.join(root, shared));
      expect(resolve(app, source)).toEqual([]);
    }));
  test("does not follow a linked directory, or a POSIX linked source/config", async () =>
    fixture(async (root) => {
      const directory = path.join(root, "packages/shared/src");
      await rm(directory, { recursive: true });
      symlinkSync(
        path.join(root, "packages/app/src"),
        directory,
        process.platform === "win32" ? "junction" : "dir",
      );
      setConfig(root, { "@shared/rate": ["../shared/src/rate.ts", "src/rate.ts"] });
      expect(deps(root)).toEqual([]);
      if (process.platform !== "win32") {
        await rm(directory);
        mkdirSync(directory);
        symlinkSync(path.join(root, local), path.join(root, shared));
        expect(deps(root)).toEqual([]);
        await rm(path.join(root, configPath));
        put(root, "other-config.json", '{"compilerOptions":{"paths":{"@shared/*":["src/*"]}}}');
        symlinkSync(path.join(root, "other-config.json"), path.join(root, configPath));
        expect(deps(root)).toEqual([]);
      }
    }));
});

describe("real multi-package user workflow", () => {
  test("named cart task follows alias to shared implementation, edits it and passes independent TypeScript test", async () =>
    fixture(async (root) => {
      const compiler = path.resolve("node_modules/typescript-compiler/bin/tsc");
      const verifyCommand = [process.execPath, compiler, "-p", configPath];
      const actualVerify = () =>
        execFileSync(process.execPath, [compiler, "-p", configPath], { cwd: root, stdio: "pipe" });
      expect(actualVerify).toThrow(); // independent test fails before the edit
      put(root, "forge.json", JSON.stringify({ verify: [verifyCommand] }));
      let turns = 0;
      let contextFound = false;
      const server = createServer((req, res) => {
        if (req.url === "/v1/models") {
          res
            .writeHead(200, { "content-type": "application/json" })
            .end(JSON.stringify({ data: [{ id: "scripted-local" }] }));
          return;
        }
        const chunks: Buffer[] = [];
        req.on("data", (c) => chunks.push(c));
        req.on("end", () => {
          const request = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          if (request.stream !== true) {
            res
              .writeHead(200, { "content-type": "application/json" })
              .end(JSON.stringify({ choices: [{ message: { content: "OK" } }] }));
            return;
          }
          turns += 1;
          const context = request.messages.map((m: { content: string }) => m.content).join("\n");
          contextFound =
            context.includes(`${shared} — exact contents`) &&
            context.includes("export const RATE = 10 as const;");
          const reply = contextFound
            ? `EDIT ${shared}\n<<<<<<< SEARCH\nexport const RATE = 10 as const;\n=======\nexport const RATE = 12 as const;\n>>>>>>> REPLACE\nDONE corrected rate`
            : "DONE no alias source available";
          res
            .writeHead(200, { "content-type": "text/event-stream" })
            .end(
              `data: ${JSON.stringify({ choices: [{ delta: { content: reply } }] })}\n\ndata: [DONE]\n\n`,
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
            "Fix cart calculation so the total is twelve; follow its import, do not change the cart or tests.",
            "--repo",
            root,
            "--url",
            `http://127.0.0.1:${address.port}/v1`,
            "--model",
            "scripted-local",
            "--yes",
            "--json",
            "--max-turns",
            "2",
          ],
          { out: (s) => out.push(s), err: () => {} },
        );
        expect(code).toBe(0);
        expect(contextFound).toBe(true);
        expect(turns).toBe(1);
        expect(JSON.parse(out.join("\n")).ok).toBe(true);
        expect(readFileSync(path.join(root, shared), "utf8")).toBe(
          "export const RATE = 12 as const;\n",
        );
        expect(readFileSync(path.join(root, app), "utf8")).toBe(source);
        expect(readFileSync(path.join(root, local), "utf8")).toBe(
          "export const RATE = 99 as const;\n",
        );
        expect(actualVerify).not.toThrow();
      } finally {
        await new Promise<void>((r) => server.close(() => r()));
      }
    }));
});
