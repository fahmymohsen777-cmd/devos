/**
 * @devos/scanner — AST integration (pipeline stage 6)
 *
 * Structural parsing that turns source text into a syntax tree so symbol and
 * import/export extraction are exact rather than approximate. Purely
 * structural (never semantic), resilient (fail-soft on unparseable files),
 * and AI-free. Syntax trees are an internal means; the scanner emits facts,
 * not trees.
 *
 * Implementation (v1.1): for the TypeScript/JavaScript family the content is
 * parsed for real with the TypeScript compiler (`ts.createSourceFile`, see
 * `./ts-ast.ts`); the graph stages consume that AST, so comments and string
 * literals can no longer invent symbols or imports. Other languages keep the
 * opaque text carrier and mechanical pattern extraction.
 */

import type { LanguageId } from "../types.js"
import { getTypeScriptSourceFile, isTypeScriptFamily } from "./ts-ast.js"

/** An opaque, structural syntax tree for a single source file. */
export interface SyntaxTree {
	readonly language: LanguageId
	/** The source text the tree was parsed from, carried for the graph stages. */
	readonly content?: string
}

export interface AstParser {
	/** Parse source content into a structural syntax tree. */
	parse(content: string, language: LanguageId): SyntaxTree
}

/** Factory for the AST parser. */
export function createAstParser(): AstParser {
	return {
		parse: (content: string, language: LanguageId): SyntaxTree => {
			const tree: SyntaxTree = { language, content }
			if (isTypeScriptFamily(language)) {
				// Parse now (the result is cached on the tree for the graph
				// stages). The compiler is error-tolerant: even a file with
				// syntax errors yields a walkable tree.
				getTypeScriptSourceFile(tree, "file.ts")
			}
			return tree
		},
	}
}

export { getTypeScriptSourceFile, isTypeScriptFamily, lineColOf } from "./ts-ast.js"
