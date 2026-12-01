/**
 * @devos/scanner — Export graph
 *
 * Builds the record of what each module exposes to the rest of the project —
 * its public surface. Since v1.1, TypeScript/JavaScript exports come from
 * the real AST (export modifiers, export lists, `export default`), so
 * commented-out code cannot invent exports; other languages keep the
 * mechanical declaration patterns.
 */

import type { ExportRecord, FilePath } from "../types.js"
import type { SyntaxTree } from "../ast/index.js"
import { getTypeScriptSourceFile, lineColOf, ts } from "../ast/ts-ast.js"
import {
	getTreeSitterTree,
	treeSitterLineCol,
	type TreeSitterNode,
} from "../ast/tree-sitter.js"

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

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
	const modifiers = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
	return modifiers?.some((m) => m.kind === kind) ?? false
}

/** AST path: exports are syntax, not text. */
function buildWithAst(path: FilePath, tree: SyntaxTree): readonly ExportRecord[] | undefined {
	const sourceFile = getTypeScriptSourceFile(tree, String(path))
	if (sourceFile === undefined) return undefined
	const seen = new Set<string>()
	const out: ExportRecord[] = []
	const push = (name: string, position: number): void => {
		const key = `${name}|${position}`
		if (seen.has(key)) return
		seen.add(key)
		const { line, column } = lineColOf(sourceFile, position)
		out.push({
			module: path,
			name,
			provenance: { file: path, stage: "graph", location: { line, column } },
		})
	}
	for (const statement of sourceFile.statements) {
		if (ts.isExportDeclaration(statement) && statement.exportClause !== undefined) {
			if (ts.isNamedExports(statement.exportClause)) {
				for (const element of statement.exportClause.elements) {
					push(element.name.text, element.getStart(sourceFile))
				}
			}
			continue
		}
		if (ts.isExportAssignment(statement)) {
			push("default", statement.getStart(sourceFile))
			continue
		}
		if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) continue
		if (hasModifier(statement, ts.SyntaxKind.DefaultKeyword)) {
			push("default", statement.getStart(sourceFile))
		}
		if (
			(ts.isFunctionDeclaration(statement) ||
				ts.isClassDeclaration(statement) ||
				ts.isInterfaceDeclaration(statement) ||
				ts.isTypeAliasDeclaration(statement) ||
				ts.isEnumDeclaration(statement)) &&
			statement.name !== undefined
		) {
			push(statement.name.text, statement.name.getStart(sourceFile))
		} else if (ts.isVariableStatement(statement)) {
			for (const declaration of statement.declarationList.declarations) {
				if (ts.isIdentifier(declaration.name)) {
					push(declaration.name.text, declaration.name.getStart(sourceFile))
				}
			}
		}
	}
	return out
}

/**
 * Tree-sitter path (v1.2): the public surface of a Python module is its
 * top-level functions and classes; of a Go file, its capitalized
 * top-level functions, methods and types (Go's own export rule).
 */
function buildWithTreeSitter(path: FilePath, tree: SyntaxTree): readonly ExportRecord[] | undefined {
	const parsed = getTreeSitterTree(tree)
	if (parsed === undefined) return undefined
	const seen = new Set<string>()
	const out: ExportRecord[] = []
	const push = (name: string, node: TreeSitterNode): void => {
		const key = `${name}|${node.startIndex}`
		if (seen.has(key)) return
		seen.add(key)
		const { line, column } = treeSitterLineCol(node)
		out.push({
			module: path,
			name,
			provenance: { file: path, stage: "graph", location: { line, column } },
		})
	}
	const isExportedGoName = (name: string): boolean => /^[A-Z]/.test(name)
	if (tree.language === "python") {
		for (const statement of parsed.rootNode.namedChildren) {
			if (statement.type === "function_definition" || statement.type === "class_definition") {
				const name = statement.childForFieldName("name")
				if (name !== null) push(name.text, name)
			}
		}
	} else if (tree.language === "go") {
		const visit = (node: TreeSitterNode): void => {
			if (
				node.type === "function_declaration" ||
				node.type === "method_declaration" ||
				node.type === "type_spec"
			) {
				const name = node.childForFieldName("name")
				if (name !== null && isExportedGoName(name.text)) push(name.text, name)
			}
			for (const child of node.children) visit(child)
		}
		visit(parsed.rootNode)
	}
	return out
}

const DECLARATION = /\bexport\s+(?:default\s+)?(?:async\s+)?(?:function\s*\*?|class|interface|type|enum|const|let|var)\s+([A-Za-z_$][\w$]*)/g
const DEFAULT_EXPORT = /\bexport\s+default\b/g
const LIST_EXPORT = /\bexport\s*\{([^}]*)\}/g

/** Pattern path for languages without a real parser wired in yet. */
function buildWithPatterns(path: FilePath, tree: SyntaxTree): readonly ExportRecord[] {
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
}

/** Factory for the export-graph builder. */
export function createExportGraphBuilder(): ExportGraphBuilder {
	return {
		build(path: FilePath, tree: SyntaxTree): readonly ExportRecord[] {
			return (
				buildWithAst(path, tree) ??
				buildWithTreeSitter(path, tree) ??
				buildWithPatterns(path, tree)
			)
		},
	}
}
