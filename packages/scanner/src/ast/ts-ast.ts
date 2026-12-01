/**
 * @devos/scanner — Real parsing for the TypeScript / JavaScript family.
 *
 * v1.0 extracted symbols, imports and exports with regular expressions over
 * the raw text — fast, but blind: a `class` mentioned in a comment counted
 * as a class, and string contents could invent imports. Since v1.1 the
 * TS/JS family goes through the TypeScript compiler's own parser
 * (`ts.createSourceFile`): a real AST, so comments and strings are just
 * comments and strings, positions are exact, and module resolution can use
 * the compiler's resolver (extensions, index files, tsconfig paths).
 *
 * Other languages keep the mechanical pattern extraction — deterministic
 * and dependency-free — until a real parser is warranted for them.
 */

import ts from "typescript"

import type { LanguageId } from "../types.js"
import type { SyntaxTree } from "./index.js"

/** True for the languages the TypeScript compiler parses natively. */
export function isTypeScriptFamily(language: LanguageId | undefined): boolean {
	return language === "typescript" || language === "javascript"
}

function scriptKindFor(fileName: string): ts.ScriptKind {
	const lower = fileName.toLowerCase()
	if (lower.endsWith(".tsx")) return ts.ScriptKind.TSX
	if (lower.endsWith(".jsx")) return ts.ScriptKind.JSX
	if (lower.endsWith(".ts") || lower.endsWith(".mts") || lower.endsWith(".cts")) {
		return ts.ScriptKind.TS
	}
	return ts.ScriptKind.JS
}

const cache = new WeakMap<SyntaxTree, Map<ts.ScriptKind, ts.SourceFile>>()

/**
 * Parse a syntax tree's content with the TypeScript compiler, or return
 * undefined when the language is outside the TS/JS family or the tree
 * carries no content. Results are cached per tree + script kind, so the
 * symbol, import and export stages share one parse per file.
 */
export function getTypeScriptSourceFile(
	tree: SyntaxTree,
	fileName: string,
): ts.SourceFile | undefined {
	if (tree.content === undefined || !isTypeScriptFamily(tree.language)) return undefined
	const kind = scriptKindFor(fileName)
	let byKind = cache.get(tree)
	if (byKind === undefined) {
		byKind = new Map()
		cache.set(tree, byKind)
	}
	let sourceFile = byKind.get(kind)
	if (sourceFile === undefined) {
		sourceFile = ts.createSourceFile(
			fileName,
			tree.content,
			ts.ScriptTarget.Latest,
			/* setParentNodes */ true,
			kind,
		)
		byKind.set(kind, sourceFile)
	}
	return sourceFile
}

/** 1-based line/column for a character position in a parsed source file. */
export function lineColOf(
	sourceFile: ts.SourceFile,
	position: number,
): { line: number; column: number } {
	const lc = sourceFile.getLineAndCharacterOfPosition(position)
	return { line: lc.line + 1, column: lc.character + 1 }
}

export { ts }
