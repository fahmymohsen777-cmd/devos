/**
 * @devos/scanner — Export graph
 *
 * Builds the record of what each module exposes to the rest of the project —
 * its public surface — derived mechanically from export declarations in the
 * parsed source.
 */

import type { ExportRecord, FilePath } from "../types.js"
import type { SyntaxTree } from "../ast/index.js"

export interface ExportGraphBuilder {
	/** Extract export records from one file's syntax tree. */
	build(path: FilePath, tree: SyntaxTree): readonly ExportRecord[]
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

const DECLARATION = /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?|class|interface|type|enum|const|let|var)\s+([A-Za-z_$][\w$]*)/g
const DEFAULT_EXPORT = /\bexport\s+default\b/g
const LIST_EXPORT = /\bexport\s*\{([^}]*)\}/g

/** Factory for the export-graph builder. */
export function createExportGraphBuilder(): ExportGraphBuilder {
	return {
		build(path: FilePath, tree: SyntaxTree): readonly ExportRecord[] {
			const content = tree.content
			if (content === undefined || content.length === 0) return []
			const seen = new Set<string>()
			const out: ExportRecord[] = []
			const push = (name: string, index: number): void => {
				const key = `${name}|${index}`
				if (seen.has(key)) return
				seen.add(key)
				const { line, column } = lineCol(content, index)
				out.push({
					module: path,
					name,
					provenance: { file: path, stage: "graph", location: { line, column } },
				})
			}
			let match: RegExpExecArray | null
			DECLARATION.lastIndex = 0
			while ((match = DECLARATION.exec(content)) !== null) {
				if (match[1] !== undefined) push(match[1], match.index)
			}
			DEFAULT_EXPORT.lastIndex = 0
			while ((match = DEFAULT_EXPORT.exec(content)) !== null) {
				push("default", match.index)
			}
			LIST_EXPORT.lastIndex = 0
			while ((match = LIST_EXPORT.exec(content)) !== null) {
				const list = match[1] ?? ""
				for (const part of list.split(",")) {
					const cleaned = part.trim()
					if (cleaned.length === 0) continue
					const alias = cleaned.split(/\s+as\s+/).pop()?.trim()
					if (alias !== undefined && alias.length > 0) push(alias, match.index)
				}
			}
			return out
		},
	}
}
