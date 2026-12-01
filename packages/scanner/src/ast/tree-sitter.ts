/**
 * @devos/scanner — Real parsing for Python and Go via tree-sitter (WASM).
 *
 * v1.0/v1.1 read non-TS languages with regular expressions, which are
 * blind to comments and strings and, for Python's quote-free import
 * syntax, missed imports almost entirely. Since v1.2, Python and Go go
 * through tree-sitter grammars compiled to WebAssembly
 * (`web-tree-sitter`): a real parse with no native binaries, so the
 * single-file npm bundle keeps working — the grammars ship as ordinary
 * package dependencies and are located through Node module resolution.
 *
 * Loading is lazy and fail-soft: initialization happens on first use,
 * and if the runtime or a grammar cannot be loaded (offline install,
 * exotic platform), the graph stages simply keep their pattern fallback.
 * Parsing itself is prepared asynchronously by the scanner pipeline
 * ({@link prepareTreeSitterTree}) and cached per syntax tree, so the
 * synchronous extraction stages share one parse per file.
 */

import { createRequire } from "node:module"
import path from "node:path"

import type { LanguageId } from "../types.js"
import type { SyntaxTree } from "./index.js"
import type { Language, Node, Parser as ParserType, Tree } from "web-tree-sitter"

export type { Node as TreeSitterNode, Tree as TreeSitterTree } from "web-tree-sitter"

interface GrammarSpec {
	/** npm package that ships the grammar's .wasm file. */
	readonly pkg: string
	/** The .wasm file inside that package. */
	readonly file: string
}

const GRAMMARS: ReadonlyMap<string, GrammarSpec> = new Map([
	["python", { pkg: "tree-sitter-python", file: "tree-sitter-python.wasm" }],
	["go", { pkg: "tree-sitter-go", file: "tree-sitter-go.wasm" }],
])

/** True for the languages parsed with tree-sitter grammars. */
export function isTreeSitterLanguage(language: LanguageId | undefined): boolean {
	return language !== undefined && GRAMMARS.has(language)
}

let initPromise: Promise<boolean> | undefined
let parserCtor: typeof ParserType | undefined
const languages = new Map<string, Language>()
const parsers = new Map<string, ParserType>()
const cache = new WeakMap<SyntaxTree, Tree>()

function grammarPath(spec: GrammarSpec): string | undefined {
	const override = process.env.DEVOS_GRAMMAR_DIR
	if (override !== undefined && override.length > 0) {
		return path.join(override, spec.file)
	}
	try {
		const req = createRequire(import.meta.url)
		const packageJson = req.resolve(`${spec.pkg}/package.json`)
		return path.join(path.dirname(packageJson), spec.file)
	} catch {
		return undefined
	}
}

/**
 * Initialize the tree-sitter runtime and load every available grammar.
 * Idempotent; resolves false when the runtime is unavailable, in which
 * case callers keep their pattern fallbacks. Never throws.
 */
export function ensureTreeSitter(): Promise<boolean> {
	if (initPromise === undefined) {
		initPromise = (async (): Promise<boolean> => {
			try {
				const wts = await import("web-tree-sitter")
				await wts.Parser.init()
				parserCtor = wts.Parser
				for (const [language, spec] of GRAMMARS) {
					try {
						const file = grammarPath(spec)
						if (file === undefined) continue
						languages.set(language, await wts.Language.load(file))
					} catch {
						// One missing grammar disables only its language.
					}
				}
				return languages.size > 0
			} catch {
				return false
			}
		})()
	}
	return initPromise
}

/**
 * Parse a syntax tree's content with tree-sitter when its language has a
 * loaded grammar, caching the result for the extraction stages. Called
 * by the scanner pipeline (which is async); a no-op for other languages
 * or when tree-sitter is unavailable. Never throws.
 */
export async function prepareTreeSitterTree(tree: SyntaxTree): Promise<void> {
	if (tree.content === undefined || !isTreeSitterLanguage(tree.language)) return
	if (cache.has(tree)) return
	if (!(await ensureTreeSitter())) return
	const language = languages.get(tree.language)
	if (language === undefined || parserCtor === undefined) return
	try {
		let parser = parsers.get(tree.language)
		if (parser === undefined) {
			parser = new parserCtor()
			parser.setLanguage(language)
			parsers.set(tree.language, parser)
		}
		const parsed = parser.parse(tree.content)
		if (parsed !== null) cache.set(tree, parsed)
	} catch {
		// A parse failure degrades to the pattern fallback for this file.
	}
}

/**
 * Release a syntax tree's parse: remove it from the cache and free its
 * WASM-heap memory via `Tree.delete()`. The scanner calls this once a
 * file's facts are extracted — a WeakMap alone only releases the JS
 * wrapper, and in long-lived sessions (`devos watch`, `devos mcp`) the
 * WASM side would otherwise grow with every rescan (v1.2.1). Safe to
 * call when nothing was prepared; a later prepare simply re-parses.
 */
export function releaseTreeSitterTree(tree: SyntaxTree): void {
	const parsed = cache.get(tree)
	if (parsed === undefined) return
	cache.delete(tree)
	try {
		parsed.delete()
	} catch {
		// Already freed — releasing is best-effort by design.
	}
}

/** The cached tree-sitter parse for a syntax tree, if one was prepared. */
export function getTreeSitterTree(tree: SyntaxTree): Tree | undefined {
	return cache.get(tree)
}

/** 1-based line/column for a tree-sitter node, matching scanner provenance. */
export function treeSitterLineCol(node: Node): { line: number; column: number } {
	return { line: node.startPosition.row + 1, column: node.startPosition.column + 1 }
}
