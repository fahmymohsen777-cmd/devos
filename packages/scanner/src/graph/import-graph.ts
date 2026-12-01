/**
 * @devos/scanner — Import graph
 *
 * Builds the directed edges describing which modules import from which
 * others, resolved to internal paths where possible and marked external
 * otherwise.
 *
 * Since v1.1, TypeScript/JavaScript imports come from the real AST
 * (import/export declarations, dynamic `import()`, and `require()` calls as
 * syntax nodes — never from text patterns, so commented-out imports do not
 * count). A separate resolution pass ({@link resolveImportEdges}) then maps
 * each specifier through the TypeScript compiler's module resolution —
 * file extensions, index files, `.js` -> `.ts` substitution and tsconfig
 * `paths` aliases — against the set of files the scan actually found.
 */

import path from "node:path"

import type { FilePath, ImportEdge, ModuleReference } from "../types.js"
import type { SyntaxTree } from "../ast/index.js"
import { getTypeScriptSourceFile, lineColOf, ts } from "../ast/ts-ast.js"
import {
	getTreeSitterTree,
	treeSitterLineCol,
	type TreeSitterNode,
} from "../ast/tree-sitter.js"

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

function toReference(fromPath: string, specifier: string): ModuleReference {
	return specifier.startsWith(".")
		? { kind: "internal", path: resolveInternal(fromPath, specifier) }
		: { kind: "external", specifier }
}

/** AST path: module references are syntax nodes, not text matches. */
function buildWithAst(path: FilePath, tree: SyntaxTree): readonly ImportEdge[] | undefined {
	const sourceFile = getTypeScriptSourceFile(tree, String(path))
	if (sourceFile === undefined) return undefined
	const seen = new Set<string>()
	const out: ImportEdge[] = []
	const push = (specifier: string, position: number): void => {
		const key = `${specifier}|${position}`
		if (seen.has(key)) return
		seen.add(key)
		const { line, column } = lineColOf(sourceFile, position)
		out.push({
			from: path,
			to: toReference(String(path), specifier),
			provenance: { file: path, stage: "graph", location: { line, column } },
		})
	}
	const visit = (node: ts.Node): void => {
		if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
			push(node.moduleSpecifier.text, node.getStart(sourceFile))
		} else if (
			ts.isExportDeclaration(node) &&
			node.moduleSpecifier !== undefined &&
			ts.isStringLiteral(node.moduleSpecifier)
		) {
			push(node.moduleSpecifier.text, node.getStart(sourceFile))
		} else if (ts.isCallExpression(node)) {
			const first = node.arguments[0]
			if (first !== undefined && ts.isStringLiteral(first)) {
				if (node.expression.kind === ts.SyntaxKind.ImportKeyword) {
					push(first.text, node.getStart(sourceFile))
				} else if (ts.isIdentifier(node.expression) && node.expression.text === "require") {
					push(first.text, node.getStart(sourceFile))
				}
			}
		}
		ts.forEachChild(node, visit)
	}
	visit(sourceFile)
	return out
}

/**
 * Tree-sitter path (v1.2): Python and Go imports as syntax. This matters
 * most for Python, whose quote-free `import x` / `from x import y` the
 * JS-shaped patterns below could not see at all.
 */
function buildWithTreeSitter(path: FilePath, tree: SyntaxTree): readonly ImportEdge[] | undefined {
	const parsed = getTreeSitterTree(tree)
	if (parsed === undefined) return undefined
	const seen = new Set<string>()
	const out: ImportEdge[] = []
	const push = (specifier: string, node: TreeSitterNode): void => {
		if (specifier.length === 0) return
		const key = `${specifier}|${node.startIndex}`
		if (seen.has(key)) return
		seen.add(key)
		const { line, column } = treeSitterLineCol(node)
		out.push({
			from: path,
			// Python specifiers are dotted names, not paths: they are kept
			// verbatim as external references here and internalized later
			// by resolvePythonGoImportEdges, which understands packages.
			// (Routing them through the slash-based toReference mangled
			// ".utils" into a bogus "pkg/.utils" path in v1.2.0.)
			to:
				tree.language === "python"
					? { kind: "external", specifier }
					: toReference(String(path), specifier),
			provenance: { file: path, stage: "graph", location: { line, column } },
		})
	}
	const visit = (node: TreeSitterNode): void => {
		if (tree.language === "python") {
			if (node.type === "import_statement") {
				for (const child of node.namedChildren) {
					if (child.type === "dotted_name") push(child.text, node)
					else if (child.type === "aliased_import") {
						const target = child.namedChildren[0]
						if (target !== undefined) push(target.text, node)
					}
				}
			} else if (node.type === "import_from_statement") {
				const moduleName = node.childForFieldName("module_name")
				if (moduleName !== null) push(moduleName.text, node)
			}
		} else if (tree.language === "go") {
			if (node.type === "import_spec") {
				const spec = node.childForFieldName("path")
				if (spec !== null) push(spec.text.replace(/^"|"$/g, ""), node)
			}
		}
		for (const child of node.children) visit(child)
	}
	visit(parsed.rootNode)
	return out
}

const SPECIFIER_PATTERNS: readonly RegExp[] = [
	/\bimport\s+(?:[^"']*?\s+from\s+)?["']([^"']+)["']/g,
	/\bexport\s+[^"']*?\s+from\s+["']([^"']+)["']/g,
	/\brequire\(\s*["']([^"']+)["']\s*\)/g,
	/\bimport\(\s*["']([^"']+)["']\s*\)/g,
]

/** Pattern path for languages without a real parser wired in yet. */
function buildWithPatterns(path: FilePath, tree: SyntaxTree): readonly ImportEdge[] {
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
			const { line, column } = lineCol(content, match.index)
			out.push({
				from: path,
				to: toReference(String(path), specifier),
				provenance: { file: path, stage: "graph", location: { line, column } },
			})
		}
	}
	return out
}

/** Factory for the import-graph builder. */
export function createImportGraphBuilder(): ImportGraphBuilder {
	return {
		build(path: FilePath, tree: SyntaxTree): readonly ImportEdge[] {
			return (
				buildWithAst(path, tree) ??
				buildWithTreeSitter(path, tree) ??
				buildWithPatterns(path, tree)
			)
		},
	}
}

/**
 * Resolution pass: rewrite import edges to the actual scanned file they
 * resolve to, using the TypeScript compiler's module resolution with the
 * project's own tsconfig (baseUrl / paths) when present. Edges that do not
 * resolve into the scanned file set are returned unchanged. Pure with
 * respect to its inputs; file existence is judged by the scanned set.
 */
export function resolveImportEdges(
	edges: readonly ImportEdge[],
	fileSet: ReadonlySet<string>,
	root: string,
): readonly ImportEdge[] {
	let options: ts.CompilerOptions = {
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		target: ts.ScriptTarget.ES2022,
		allowJs: true,
	}
	try {
		const configPath = ts.findConfigFile(root, ts.sys.fileExists, "tsconfig.json")
		if (configPath !== undefined) {
			const read = ts.readConfigFile(configPath, ts.sys.readFile)
			if (read.config !== undefined) {
				const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, root)
				options = { ...options, ...parsed.options }
			}
		}
	} catch {
		// No usable tsconfig: default options still resolve relative imports.
	}
	const host: ts.ModuleResolutionHost = {
		fileExists: (file) => fileSet.has(toProjectRelative(root, file)),
		readFile: () => "",
	}
	const cache = new Map<string, string | undefined>()
	const resolveSpecifier = (from: FilePath, specifier: string): string | undefined => {
		const key = `${String(from)}|${specifier}`
		const hit = cache.get(key)
		if (hit !== undefined || cache.has(key)) return hit
		let resolved: string | undefined
		try {
			const containing = path.join(root, String(from))
			const result = ts.resolveModuleName(specifier, containing, options, host)
			const fileName = result.resolvedModule?.resolvedFileName
			if (fileName !== undefined) {
				const rel = toProjectRelative(root, fileName)
				if (fileSet.has(rel)) resolved = rel
			}
		} catch {
			resolved = undefined
		}
		cache.set(key, resolved)
		return resolved
	}

	return edges.map((edge) => {
		const specifier =
			edge.to.kind === "external"
				? edge.to.specifier
				: reconstructSpecifier(String(edge.from), String(edge.to.path))
		if (specifier === undefined) return edge
		const resolved = resolveSpecifier(edge.from, specifier)
		if (resolved === undefined || resolved === String(edge.to.kind === "internal" ? edge.to.path : "")) {
			return edge
		}
		return { ...edge, to: { kind: "internal", path: resolved as FilePath } as ModuleReference }
	})
}

function toProjectRelative(root: string, absolute: string): string {
	return path.relative(root, absolute).split(path.sep).join("/")
}

/** Rebuild an approximate relative specifier from a resolved internal path. */
function reconstructSpecifier(from: string, internalPath: string): string | undefined {
	const dir = from.split("/").slice(0, -1)
	const target = internalPath.split("/")
	let common = 0
	while (common < dir.length && common < target.length && dir[common] === target[common]) {
		common += 1
	}
	const ups = dir.length - common
	const rest = target.slice(common).join("/")
	if (rest.length === 0) return undefined
	return ups === 0 ? `./${rest}` : `${"../".repeat(ups)}${rest}`
}

/* ------------------------------------------------------------------ *
 * Python / Go internal resolution (v1.2.1)
 *
 * The TypeScript resolution pass above cannot help other languages:
 * Python imports are dotted package names (relative ones lead with
 * dots), and Go imports are module paths anchored by go.mod. This pass
 * internalizes an edge only when the target file is in the scanned set,
 * mirroring the TS pass's contract.
 * ------------------------------------------------------------------ */

import { readFileSync } from "node:fs"

/** Resolve a Python import specifier to a scanned file, if it is one. */
function resolvePythonSpecifier(
	from: string,
	specifier: string,
	fileSet: ReadonlySet<string>,
): string | undefined {
	const fromDir = from.split("/").slice(0, -1)
	let base: string[]
	let rest: string[]
	if (specifier.startsWith(".")) {
		const dots = /^\.+/.exec(specifier)?.[0].length ?? 1
		const tail = specifier.slice(dots)
		base = fromDir.slice(0, Math.max(0, fromDir.length - (dots - 1)))
		rest = tail.length > 0 ? tail.split(".") : []
	} else {
		base = []
		rest = specifier.split(".")
	}
	const modulePath = [...base, ...rest].join("/")
	// Absolute imports resolve from the project root; projects using the
	// src/ layout keep packages under src/, so that base is tried second
	// (v1.3). Relative imports already carry their base in `base`.
	const modulePaths =
		specifier.startsWith(".") || modulePath.startsWith("src/")
			? [modulePath]
			: [modulePath, `src/${modulePath}`]
	const candidates = modulePaths.flatMap((candidatePath) =>
		rest.length === 0
			? [`${candidatePath}/__init__.py`]
			: [`${candidatePath}.py`, `${candidatePath}/__init__.py`],
	)
	return candidates.find((candidate) => fileSet.has(candidate))
}

/**
 * Resolution pass for Python and Go import edges: relative and absolute
 * Python imports resolve through the package layout (`module.py`,
 * `package/__init__.py`); Go imports prefixed by the module path from
 * `go.mod` resolve to the first `.go` file of the target package
 * directory (deterministic, sorted). Anything that does not land on a
 * scanned file is returned unchanged.
 */
export function resolvePythonGoImportEdges(
	edges: readonly ImportEdge[],
	fileSet: ReadonlySet<string>,
	root: string,
): readonly ImportEdge[] {
	let goModule: string | undefined
	let goModuleRead = false
	const loadGoModule = (): string | undefined => {
		if (!goModuleRead) {
			goModuleRead = true
			try {
				const text = readFileSync(path.join(root, "go.mod"), "utf8")
				goModule = /^module\s+(\S+)/m.exec(text)?.[1]
			} catch {
				goModule = undefined
			}
		}
		return goModule
	}

	return edges.map((edge) => {
		if (edge.to.kind !== "external") return edge
		const from = String(edge.from)
		const specifier = edge.to.specifier
		if (from.endsWith(".py")) {
			const resolved = resolvePythonSpecifier(from, specifier, fileSet)
			return resolved === undefined
				? edge
				: { ...edge, to: { kind: "internal", path: resolved as FilePath } as ModuleReference }
		}
		if (from.endsWith(".go")) {
			const module = loadGoModule()
			if (module !== undefined && specifier.startsWith(`${module}/`)) {
				const dir = specifier.slice(module.length + 1)
				const inPackage = [...fileSet]
					.filter(
						(file) =>
							file.startsWith(`${dir}/`) &&
							file.endsWith(".go") &&
							!file.slice(dir.length + 1).includes("/"),
					)
					.sort()
				// Prefer a real package file over a *_test.go file; a test
				// file is chosen only when it is all the package has (v1.3).
				const target =
					inPackage.find((file) => !file.endsWith("_test.go")) ?? inPackage[0]
				if (target !== undefined) {
					return {
						...edge,
						to: { kind: "internal", path: target as FilePath } as ModuleReference,
					}
				}
			}
		}
		return edge
	})
}
