/**
 * @devos/scanner — Symbol extraction
 *
 * Extracts declared symbols (functions, classes, types, and other top-level
 * named constructs) from a file's syntax tree, with name, kind, and location.
 * Records that a symbol exists and what kind it is — never what it means.
 *
 * Since v1.1, TypeScript/JavaScript files are read from the real AST built
 * by the TypeScript compiler: declarations are found by node kind, so
 * comments and strings cannot invent symbols. Other languages keep the
 * mechanical declaration patterns. Both paths are deterministic and
 * de-duplicated by name + kind + line.
 */

import type { FilePath, SymbolKind, SymbolRecord } from "../types.js"
import type { SyntaxTree } from "../ast/index.js"
import { getTypeScriptSourceFile, lineColOf, ts } from "../ast/ts-ast.js"
import {
	getTreeSitterTree,
	treeSitterLineCol,
	type TreeSitterNode,
} from "../ast/tree-sitter.js"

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

/** AST path: walk the parsed tree and record every named declaration. */
function extractWithAst(path: FilePath, tree: SyntaxTree): readonly SymbolRecord[] | undefined {
	const sourceFile = getTypeScriptSourceFile(tree, String(path))
	if (sourceFile === undefined) return undefined
	const seen = new Set<string>()
	const out: SymbolRecord[] = []
	const push = (name: string, kind: SymbolKind, position: number): void => {
		const { line, column } = lineColOf(sourceFile, position)
		const key = `${name}|${kind}|${line}`
		if (seen.has(key)) return
		seen.add(key)
		out.push({
			name,
			kind,
			provenance: { file: path, stage: "symbols", location: { line, column } },
		})
	}
	const visit = (node: ts.Node): void => {
		if (ts.isFunctionDeclaration(node) && node.name !== undefined) {
			push(node.name.text, "function", node.name.getStart(sourceFile))
		} else if (ts.isClassDeclaration(node) && node.name !== undefined) {
			push(node.name.text, "class", node.name.getStart(sourceFile))
		} else if (ts.isInterfaceDeclaration(node)) {
			push(node.name.text, "interface", node.name.getStart(sourceFile))
		} else if (ts.isTypeAliasDeclaration(node)) {
			push(node.name.text, "type", node.name.getStart(sourceFile))
		} else if (ts.isEnumDeclaration(node)) {
			push(node.name.text, "enum", node.name.getStart(sourceFile))
		} else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
			push(node.name.text, "variable", node.name.getStart(sourceFile))
		}
		ts.forEachChild(node, visit)
	}
	visit(sourceFile)
	return out
}

/**
 * Tree-sitter path (v1.2): Python and Go declarations by node type, so a
 * `def` inside a docstring or a commented-out `func` can no longer invent
 * a symbol. Returns undefined when no grammar parse was prepared.
 */
function extractWithTreeSitter(
	path: FilePath,
	tree: SyntaxTree,
): readonly SymbolRecord[] | undefined {
	const parsed = getTreeSitterTree(tree)
	if (parsed === undefined) return undefined
	const seen = new Set<string>()
	const out: SymbolRecord[] = []
	const push = (name: string, kind: SymbolKind, node: TreeSitterNode): void => {
		const { line, column } = treeSitterLineCol(node)
		const key = `${name}|${kind}|${line}`
		if (seen.has(key)) return
		seen.add(key)
		out.push({
			name,
			kind,
			provenance: { file: path, stage: "symbols", location: { line, column } },
		})
	}
	const visit = (node: TreeSitterNode): void => {
		if (tree.language === "python") {
			if (node.type === "function_definition" || node.type === "class_definition") {
				const name = node.childForFieldName("name")
				if (name !== null) {
					push(name.text, node.type === "class_definition" ? "class" : "function", name)
				}
			}
		} else if (tree.language === "go") {
			if (node.type === "function_declaration" || node.type === "method_declaration") {
				const name = node.childForFieldName("name")
				if (name !== null) push(name.text, "function", name)
			} else if (node.type === "type_spec") {
				const name = node.childForFieldName("name")
				if (name !== null) push(name.text, "type", name)
			}
		}
		for (const child of node.children) visit(child)
	}
	visit(parsed.rootNode)
	return out
}

const PATTERNS: ReadonlyArray<{ re: RegExp; kind: SymbolKind }> = [
	{ re: /^\s*def\s+([A-Za-z_][\w]*)/gm, kind: "function" },
	{ re: /^\s*class\s+([A-Za-z_][\w]*)/gm, kind: "class" },
	{ re: /\bfunc\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/g, kind: "function" },
	{ re: /\bfn\s+([A-Za-z_][\w]*)/g, kind: "function" },
]

/** Pattern path for languages without a real parser wired in yet. */
function extractWithPatterns(path: FilePath, tree: SyntaxTree): readonly SymbolRecord[] {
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
}

/** Factory for the symbol extractor. */
export function createSymbolExtractor(): SymbolExtractor {
	return {
		extract(path: FilePath, tree: SyntaxTree): readonly SymbolRecord[] {
			return (
				extractWithAst(path, tree) ??
				extractWithTreeSitter(path, tree) ??
				extractWithPatterns(path, tree)
			)
		},
	}
}
