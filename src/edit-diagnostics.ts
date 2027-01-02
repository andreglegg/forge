import path from "node:path";
import * as ts from "typescript-compiler";
import type { Preview } from "./workspace.js";

const MAX_SOURCE_CHARS = 64_000;

/** Intentionally narrow: do not mistake TypeScript ambient modules for JS. */
function nestedStaticImportLine(file: string, source: string): number | null | undefined {
  if (source.length > MAX_SOURCE_CHARS) return undefined;
  if (!/\bimport\b/.test(source)) return null;
  try {
    const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const diagnostics = (
      tree as ts.SourceFile & { readonly parseDiagnostics?: readonly ts.Diagnostic[] }
    ).parseDiagnostics;
    if (diagnostics?.length !== 0) return undefined;
    const pending: ts.Node[] = [tree];
    while (pending.length > 0) {
      const node = pending.pop();
      if (node === undefined) break;
      if (ts.isImportDeclaration(node) && !ts.isSourceFile(node.parent)) {
        return tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
      }
      ts.forEachChild(node, (child) => {
        pending.push(child);
      });
    }
    return null;
  } catch {
    // This is one advisory grammar check, not a general syntax gate.
    return undefined;
  }
}

/** Identify one observed invalid edit before its approval. Never run the code. */
export function editDiagnostic(preview: Preview): string | null {
  if (preview.kind !== "edit" || ![".js", ".mjs"].includes(path.extname(preview.path))) return null;
  const after = nestedStaticImportLine(preview.path, preview.after);
  if (typeof after !== "number") return null;
  // Do not prevent repair of a file that was already invalid or unparseable.
  if (nestedStaticImportLine(preview.path, preview.before) !== null) return null;
  return `${preview.path}:${after}: static import declarations must be at the module top level, not inside a function or block. Move the import outside the function in a targeted edit, or use a dynamic import expression if appropriate. Nothing was applied.`;
}
