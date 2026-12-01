/**
 * @devos/scanner — Symbol extraction
 *
 * Extracts declared symbols (functions, classes, types, and other top-level
 * named constructs) from a file's syntax tree, with name, kind, and location.
 * Records that a symbol exists and what kind it is — never what it means.
 * Extraction is mechanical (declaration patterns), deterministic, and
 * de-duplicated by name + kind + line.
 */

import type { FilePath, SymbolKind, SymbolRecord } from "../types.js"
import type { SyntaxTree } from "../ast/index.js"

export interface SymbolExtractor {
	/** Extract declared symbols from one file's syntax tree. */
	extract(path: FilePath, tree: SyntaxTree): readonly SymbolRecord[]
}

function lineCol(content: string, index: number): { line: number; column: number } {
	let line = 1
	let lastBreak = -1
	for (let i = 0; i < index && i < content.length; i += 1) {
		if (content[i] === "\n") {
			line += 1
			lastBreak = i
		}
	}
	return { line, column: index - lastBreak }
}

const PATTERNS: ReadonlyArray<{ re: RegExp; kind: SymbolKind }> = [
	{ re: /\b(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/g, kind: "function" },
	{ re: /\b(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/g, kind: "class" },
	{ re: /\b(?:export\s+)?interface\s+([A-Za-z_$][\w$]*)/g, kind: "interface" },
	{ re: /\b(?:export\s+)?type\s+([A-Za-z_$][\w$]*)\s*(?:<[^>]*>)?\s*=/g, kind: "type" },
	{ re: /\b(?:export\s+)?enum\s+([A-Za-z_$][\w$]*)/g, kind: "enum" },
	{ re: /\b(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;]+)?\s*=(?:\s*(?:async\s*)?\(|\s*(?:async\s+)?function\b)?/g, kind: "variable" },
	{ re: /^\s*def\s+([A-Za-z_][\w]*)/gm, kind: "function" },
	{ re: /^\s*class\s+([A-Za-z_][\w]*)/gm, kind: "class" },
	{ re: /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/g, kind: "function" },
	{ re: /\bfn\s+([A-Za-z_][\w]*)/g, kind: "function" },
]

/** Factory for the symbol extractor. */
export function createSymbolExtractor(): SymbolExtractor {
	return {
		extract(path: FilePath, tree: SyntaxTree): readonly SymbolRecord[] {
			const content = tree.content
			if (content === undefined || content.length === 0) return []
			const seen = new Set<string>()
			const out: SymbolRecord[] = []
			for (const { re, kind } of PATTERNS) {
				re.lastIndex = 0
				let match: RegExpExecArray | null
				while ((match = re.exec(content)) !== null) {
					const name = match[1]
					if (name === undefined) continue
					// A const/let/var only counts as a variable symbol when it is a
					// declaration the pattern fully matched; function-valued ones
					// were already captured above as variables too — keep one entry.
					const { line, column } = lineCol(content, match.index)
					const key = `${name}|${kind}|${line}`
					if (seen.has(key)) continue
					seen.add(key)
					out.push({
						name,
						kind,
						provenance: { file: path, stage: "symbols", location: { line, column } },
					})
				}
			}
			return out
		},
	}
}
