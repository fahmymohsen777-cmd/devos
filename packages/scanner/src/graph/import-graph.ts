/**
 * @devos/scanner — Import graph
 *
 * Builds the directed edges describing which modules import from which
 * others, resolved to internal paths where possible and marked external
 * otherwise. Derived mechanically from import declarations in the source.
 */

import type { FilePath, ImportEdge, ModuleReference } from "../types.js"
import type { SyntaxTree } from "../ast/index.js"

export interface ImportGraphBuilder {
	/** Extract import edges from one file's syntax tree. */
	build(path: FilePath, tree: SyntaxTree): readonly ImportEdge[]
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

const SPECIFIER_PATTERNS: readonly RegExp[] = [
	/\bimport\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g,
	/\bexport\s+[^"']*?\s+from\s+["']([^"']+)["']/g,
	/\brequire\(\s*["']([^"']+)["']\s*\)/g,
	/\bimport\(\s*["']([^"']+)["']\s*\)/g,
]

function resolveInternal(fromPath: string, specifier: string): FilePath {
	const dir = fromPath.split("/").slice(0, -1)
	const parts = [...dir]
	for (const segment of specifier.split("/")) {
		if (segment === "" || segment === ".") continue
		if (segment === "..") parts.pop()
		else parts.push(segment)
	}
	return parts.join("/") as FilePath
}

/** Factory for the import-graph builder. */
export function createImportGraphBuilder(): ImportGraphBuilder {
	return {
		build(path: FilePath, tree: SyntaxTree): readonly ImportEdge[] {
			const content = tree.content
			if (content === undefined || content.length === 0) return []
			const seen = new Set<string>()
			const out: ImportEdge[] = []
			for (const re of SPECIFIER_PATTERNS) {
				re.lastIndex = 0
				let match: RegExpExecArray | null
				while ((match = re.exec(content)) !== null) {
					const specifier = match[1]
					if (specifier === undefined) continue
					const key = `${specifier}|${match.index}`
					if (seen.has(key)) continue
					seen.add(key)
					const to: ModuleReference = specifier.startsWith(".")
						? { kind: "internal", path: resolveInternal(path, specifier) }
						: { kind: "external", specifier }
					const { line, column } = lineCol(content, match.index)
					out.push({
						from: path,
						to,
						provenance: { file: path, stage: "graph", location: { line, column } },
					})
				}
			}
			return out
		},
	}
}
