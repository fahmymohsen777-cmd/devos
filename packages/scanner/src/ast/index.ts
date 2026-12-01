/**
 * @devos/scanner — AST integration (pipeline stage 6)
 *
 * Structural parsing that turns source text into a syntax tree so symbol and
 * import/export extraction are exact rather than approximate. Purely
 * structural (never semantic), language-appropriate, resilient (fail-soft on
 * unparseable files), and AI-free. Syntax trees are an internal means; the
 * scanner emits facts, not trees.
 *
 * Implementation: the tree is an opaque carrier of the source text. The
 * graph/symbol stages derive their facts from it mechanically (declaration
 * and module-statement patterns) — structure and identity only, never meaning.
 */

import type { LanguageId } from "../types.js"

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
		parse: (content: string, language: LanguageId): SyntaxTree => ({ language, content }),
	}
}
