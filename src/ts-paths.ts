import { lstatSync } from "node:fs";
import path from "node:path";
import * as ts from "typescript-compiler";
import { canonicalFilesystemPath, sameFilesystemPath } from "./path-utils.js";
import { type RepositoryIndex, readRepositoryText } from "./repository.js";
import { resolveInside } from "./workspace.js";

// This is a bounded static mapping, not a TypeScript project service. No
// external package lookup, config inheritance, project references or runtime
// resolution is attempted. Only explicit, indexed, regular files can resolve.
const MAX_CONFIG_BYTES = 64 * 1024;
const MAX_MAPPINGS = 128;
const MAX_TARGETS = 8;
const MAX_SCOPE_PATTERNS = 128;
const MAX_SOURCE_CHARS = 512 * 1024;
const MAX_AST_NODES = 100_000;
const MAX_ALIAS_SPECIFIERS = 64;
const MAX_ALIAS_PROBES = 50_000;
const SOURCE_EXTENSION = /\.(?:[cm]?[jt]s|[jt]sx)$/i;
const ALIAS_SOURCE = /\.(?:[cm]?ts|tsx)$/i;
type JsonObject = Record<string, unknown>;
interface Mapping {
  key: string;
  targets: string[];
  star: number;
}
interface AliasConfig {
  base: string;
  directory: string;
  mappings: Mapping[];
  files: string[] | null;
  includes: RegExp[];
  excludes: RegExp[];
}

function object(value: unknown): JsonObject | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}
function relativeText(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 512 &&
    !value.includes("\0") &&
    !value.includes("\\") &&
    !/^[A-Za-z]:|^\//.test(value)
  );
}
function withinRoot(directory: string, value: string): string | null {
  if (!relativeText(value)) return null;
  const normalized = path.posix.normalize(path.posix.join(directory, value));
  return normalized === ".." || normalized.startsWith("../") || path.posix.isAbsolute(normalized)
    ? null
    : normalized;
}
function starCount(value: string): number {
  return value.split("*").length - 1;
}
function stringList(value: unknown, max: number): string[] | null {
  return Array.isArray(value) &&
    value.length <= max &&
    value.every((item) => typeof item === "string" && relativeText(item))
    ? (value as string[])
    : null;
}

/** Common TS include/exclude syntax: literal files/directories and *, **, ?.
 * Refuse other or escaping syntax rather than guessing compiler membership. */
function scopePatterns(value: unknown, defaults: string[]): RegExp[] | null {
  const patterns = value === undefined ? defaults : stringList(value, MAX_SCOPE_PATTERNS);
  if (patterns === null) return null;
  const result: RegExp[] = [];
  for (const input of patterns) {
    const pattern = path.posix.normalize(input);
    if (pattern === ".." || pattern.startsWith("../") || /[[\]{}!]/.test(pattern)) return null;
    const segments = pattern.split("/");
    if (
      segments.filter((part) => part === "**").length > 1 ||
      segments.some((part) => part !== "**" && starCount(part) > 1) ||
      segments.filter((part) => part.includes("*")).length > 2
    )
      return null;
    if (pattern === ".") {
      result.push(/^.*$/);
      continue;
    }
    let regex = "^";
    for (let i = 0; i < pattern.length; i += 1) {
      const c = pattern[i] ?? "";
      if (c === "*" && pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          regex += "(?:.*/)?";
          i += 2;
        } else {
          regex += ".*";
          i += 1;
        }
      } else if (c === "*") regex += "[^/]*";
      else if (c === "?") regex += "[^/]";
      else regex += c.replace(/[.+^$()|\\]/g, "\\$&");
    }
    // A literal directory is shorthand for all sources beneath it.
    if (!/[?*]/.test(pattern) && !path.posix.extname(pattern)) regex += "(?:/.*)?";
    result.push(new RegExp(`${regex}$`));
  }
  return result;
}

function parseConfig(text: string, configPath: string): AliasConfig | null {
  const parsed = ts.parseConfigFileTextToJson(configPath, text);
  const value = object(parsed.config);
  if (
    parsed.error ||
    value === null ||
    value["extends"] !== undefined ||
    value["references"] !== undefined
  )
    return null;
  const options = object(value["compilerOptions"]);
  const paths = object(options?.["paths"]);
  if (
    paths === null ||
    Object.keys(paths).length > MAX_MAPPINGS ||
    options?.["moduleSuffixes"] !== undefined
  )
    return null;
  const directory = path.posix.dirname(configPath);
  const base = withinRoot(
    directory,
    typeof options?.["baseUrl"] === "string" ? options["baseUrl"] : ".",
  );
  if (
    base === null ||
    (options?.["baseUrl"] !== undefined && typeof options["baseUrl"] !== "string")
  )
    return null;
  const files =
    value["files"] === undefined ? null : stringList(value["files"], MAX_SCOPE_PATTERNS);
  if (value["files"] !== undefined && files === null) return null;
  const includes = scopePatterns(value["include"], files === null ? ["**/*"] : []);
  const excludes = scopePatterns(value["exclude"], []);
  if (includes === null || excludes === null) return null;
  const mappings: Mapping[] = [];
  for (const [key, raw] of Object.entries(paths)) {
    const targets = stringList(raw, MAX_TARGETS);
    const stars = starCount(key);
    if (
      !relativeText(key) ||
      key.startsWith(".") ||
      key.startsWith("#") ||
      key.split("/").includes("..") ||
      stars > 1 ||
      targets === null ||
      targets.length === 0 ||
      targets.some((target) => starCount(target) > stars || withinRoot(base, target) === null)
    )
      return null;
    mappings.push({ key, targets, star: key.indexOf("*") });
  }
  return {
    base,
    directory,
    mappings,
    files: files?.map((file) => path.posix.normalize(file)) ?? null,
    includes,
    excludes,
  };
}

function inConfig(config: AliasConfig, importer: string): boolean {
  const relative = path.posix.relative(config.directory, importer);
  if (!relative || relative.startsWith("../")) return false;
  if (config.files?.includes(relative)) return true;
  return (
    config.includes.some((pattern) => pattern.test(relative)) &&
    !config.excludes.some((pattern) => pattern.test(relative))
  );
}

function aliasSpecifiers(importer: string, source: string): string[] | null {
  if (!ALIAS_SOURCE.test(importer)) return [];
  if (source.length > MAX_SOURCE_CHARS) return null;
  let ast: ts.SourceFile;
  try {
    ast = ts.createSourceFile(importer, source, ts.ScriptTarget.Latest, false);
  } catch {
    return [];
  }
  // Pinned compiler 5.9 exposes parser diagnostics on the source file.
  // On a recovered/incomplete syntax tree, omit alias evidence.
  const diagnostics = (ast as ts.SourceFile & { parseDiagnostics?: readonly ts.Diagnostic[] })
    .parseDiagnostics;
  if (diagnostics === undefined || diagnostics.length > 0) return [];
  const result = new Set<string>();
  const add = (node: ts.Node | undefined) => {
    if (node === undefined || !ts.isStringLiteral(node)) return;
    const value = node.text;
    if (
      relativeText(value) &&
      !value.startsWith(".") &&
      !value.startsWith("#") &&
      !/[?*]/.test(value) &&
      !value.split("/").includes("..")
    )
      result.add(value);
  };
  const pending: ts.Node[] = [ast];
  let visited = 0;
  while (pending.length > 0) {
    const node = pending.pop();
    if (node === undefined || ++visited > MAX_AST_NODES || result.size > MAX_ALIAS_SPECIFIERS)
      return null;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) add(node.moduleSpecifier);
    else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    )
      add(node.moduleReference.expression);
    else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length === 1
    )
      add(node.arguments[0]);
    ts.forEachChild(node, (child) => {
      pending.push(child);
    });
  }
  return result.size > MAX_ALIAS_SPECIFIERS ? null : [...result].sort();
}

function matchMapping(
  config: AliasConfig,
  specifier: string,
): { mapping: Mapping; wildcard: string } | null {
  const exact = config.mappings.find((mapping) => mapping.star < 0 && mapping.key === specifier);
  if (exact) return { mapping: exact, wildcard: "" };
  const matches = config.mappings
    .flatMap((mapping) => {
      if (mapping.star < 0) return [];
      const prefix = mapping.key.slice(0, mapping.star),
        suffix = mapping.key.slice(mapping.star + 1);
      if (
        !specifier.startsWith(prefix) ||
        !specifier.endsWith(suffix) ||
        specifier.length < prefix.length + suffix.length
      )
        return [];
      return [
        { mapping, wildcard: specifier.slice(prefix.length, specifier.length - suffix.length) },
      ];
    })
    .sort((a, b) => b.mapping.star - a.mapping.star);
  const winner = matches[0];
  if (winner === undefined || matches[1]?.mapping.star === winner.mapping.star) return null;
  return winner;
}

/** Conservative candidates: a direct indexed source file, not a package/directory lookup.
 * Multiple eligible files mean ambiguous; never invent the compiler's mode. */
function candidates(target: string): string[] {
  const extension = path.posix.extname(target).toLowerCase();
  if (extension) {
    if (!SOURCE_EXTENSION.test(target)) return [];
    const replacement: Record<string, string[]> = {
      ".js": [".ts", ".tsx", ".d.ts"],
      ".jsx": [".tsx", ".d.ts"],
      ".mjs": [".mts", ".d.mts"],
      ".cjs": [".cts", ".d.cts"],
    };
    return [
      target,
      ...(replacement[extension] ?? []).map((ext) => target.slice(0, -extension.length) + ext),
    ];
  }
  const extensions = [
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".d.ts",
    ".d.mts",
    ".d.cts",
  ];
  return extensions.map((ext) => `${target}${ext}`);
}

type DirectStat = { isSymbolicLink(): boolean; isDirectory(): boolean; isFile(): boolean };
type DirectPath = { state: "file"; lexical: string } | { state: "missing" | "blocked" };

/** Check the lexical path component-by-component, including directory links
 * and Windows junctions. The repository root itself is intentionally already
 * canonical. Do not require native and non-native realpath display spelling
 * to match byte-for-byte (e.g. Windows case/short directory names). */
export function inspectDirectAliasPath(
  canonicalRoot: string,
  relative: string,
  inspect: (file: string) => DirectStat = lstatSync,
  join: (...parts: string[]) => string = path.join,
): DirectPath {
  const components = relative.split("/");
  if (
    !relativeText(relative) ||
    components.some((component) => component === "" || component === "." || component === "..")
  )
    return { state: "blocked" };
  let lexical = canonicalRoot;
  try {
    for (const [i, component] of components.entries()) {
      lexical = join(lexical, component);
      const stat = inspect(lexical);
      if (stat.isSymbolicLink()) return { state: "blocked" };
      if (i < components.length - 1) {
        if (!stat.isDirectory()) return { state: "blocked" };
      } else if (!stat.isFile()) return { state: "blocked" };
    }
    return { state: "file", lexical };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { state: code === "ENOENT" || code === "ENOTDIR" ? "missing" : "blocked" };
  }
}

/** Direct components and canonical containment/identity are independent
 * proofs. The injectable filesystem operations let tests exercise Windows
 * spelling differences without a Windows host or weakening real link checks. */
export function aliasPathPresence(
  canonicalRoot: string,
  relative: string,
  indexedRegular: boolean,
  resolve: (candidate: string) => string | null,
  inspect: (file: string) => DirectStat = lstatSync,
  join: (...parts: string[]) => string = path.join,
  same: (left: string, right: string) => boolean = sameFilesystemPath,
): "eligible" | "missing" | "blocked" {
  const direct = inspectDirectAliasPath(canonicalRoot, relative, inspect, join);
  if (direct.state !== "file") return direct.state;
  if (!indexedRegular) return "blocked";
  const resolved = resolve(relative);
  return resolved !== null && same(resolved, direct.lexical) ? "eligible" : "blocked";
}

export function createTsPathResolver(
  root: string,
  index: RepositoryIndex,
): ((importer: string, source: string) => string[]) & { wasLimited: () => boolean } {
  const indexed = new Map(index.entries.map((entry) => [entry.path, entry]));
  const configCache = new Map<string, AliasConfig | null>();
  const directoryCache = new Map<string, AliasConfig | null>();
  const canonicalRoot = canonicalFilesystemPath(root);
  let probes = 0;
  let limited = false;
  const presence = (relative: string): "eligible" | "missing" | "blocked" => {
    if (++probes > MAX_ALIAS_PROBES) {
      limited = true;
      return "blocked";
    }
    return aliasPathPresence(
      canonicalRoot,
      relative,
      indexed.get(relative)?.type === "file",
      (candidate) => resolveInside(root, candidate),
    );
  };
  const directRegular = (relative: string): boolean => presence(relative) === "eligible";
  const nearest = (directory: string): AliasConfig | null => {
    if (directoryCache.has(directory)) return directoryCache.get(directory) ?? null;
    const configPath = directory === "." ? "tsconfig.json" : `${directory}/tsconfig.json`;
    const entry = indexed.get(configPath);
    let result: AliasConfig | null = null;
    if (entry !== undefined) {
      // An unusable nearer config shadows its ancestor: don't silently fall
      // back to an unrelated mapping.
      if (!configCache.has(configPath)) {
        try {
          if (
            directRegular(configPath) &&
            (entry.bytes ?? Infinity) <= MAX_CONFIG_BYTES &&
            lstatSync(path.resolve(canonicalRoot, ...configPath.split("/"))).size <=
              MAX_CONFIG_BYTES
          ) {
            const read = readRepositoryText(root, configPath, { maxChars: MAX_CONFIG_BYTES });
            if (!read.truncated) result = parseConfig(read.content, configPath);
          }
        } catch {
          /* unsupported/missing config is no alias evidence */
        }
        configCache.set(configPath, result);
      }
      result = configCache.get(configPath) ?? null;
    } else if (directory !== ".") {
      // An ignored or otherwise unindexed nearer config still shadows its
      // ancestor. Check only its exact filename; never open it or scan around.
      const candidate = resolveInside(root, configPath);
      let absent = false;
      try {
        if (candidate !== null) lstatSync(candidate);
      } catch (error) {
        absent = (error as NodeJS.ErrnoException).code === "ENOENT";
      }
      if (absent) result = nearest(path.posix.dirname(directory));
    }
    directoryCache.set(directory, result);
    return result;
  };
  const resolve = (importer: string, source: string): string[] => {
    if (index.truncated || !ALIAS_SOURCE.test(importer)) return [];
    const config = nearest(path.posix.dirname(importer));
    if (config === null || !inConfig(config, importer) || !directRegular(importer)) return [];
    const found = new Set<string>();
    const specifiers = aliasSpecifiers(importer, source);
    if (specifiers === null) {
      limited = true;
      return [];
    }
    for (const specifier of specifiers) {
      const matched = matchMapping(config, specifier);
      if (matched === null) continue;
      for (const template of matched.mapping.targets) {
        const target = withinRoot(
          config.base,
          template.replace("*", () => matched.wildcard),
        );
        if (target === null) break;
        const possible = candidates(target);
        if (possible.length === 0) break; // unsupported extension, not a proven miss
        // A directory, extensionless file or JSON module could resolve via a
        // compiler/runtime mode we don't model. Don't jump to a later target.
        if (
          !path.posix.extname(target) &&
          (presence(target) !== "missing" || presence(`${target}.json`) !== "missing")
        )
          break;
        const observed = possible.map((candidate) => ({ candidate, state: presence(candidate) }));
        if (observed.some((candidate) => candidate.state === "blocked")) break;
        const eligible = observed
          .filter((candidate) => candidate.state === "eligible")
          .map((candidate) => candidate.candidate);
        if (eligible.length !== 1) {
          if (eligible.length > 1) break;
          continue;
        }
        const resolved = eligible[0];
        if (resolved !== undefined) found.add(resolved);
        break;
      }
    }
    return [...found].sort();
  };
  return Object.assign(resolve, { wasLimited: () => limited });
}
