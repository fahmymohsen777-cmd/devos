/**
 * @devos/scanner — Baseline ignore set
 *
 * Builds the compound ignore predicate applied during traversal. Layers:
 *
 *  1. Hard-coded baseline directories (node_modules, dist, .git, …) that are
 *     never source-of-record for any project. These are directory-name matches
 *     and are extremely cheap.
 *
 *  2. .gitignore rules discovered at the project root (and nested within the
 *     tree, if present). Parsed once per file, applied lazily during the walk.
 *
 *  3. Extra glob patterns supplied by the caller (ScannerOptions.extraIgnore).
 *     These are passed through the same gitignore-compatible parser.
 *
 * The resulting `IgnorePredicate` is the single authority the walker consults
 * before emitting or descending into any entry. It must be cheap to call.
 */

import { readFile } from "node:fs/promises"
import path from "node:path"

import { DEFAULT_IGNORED_DIRECTORIES } from "../constants.js"
import { isMatchedByPatterns, parseGitignore } from "./gitignore-parser.js"
import type { EntryKind, IgnorePredicate } from "./types.js"
import type { FilePath } from "../types.js"

/* ------------------------------------------------------------------ *
 * Baseline set — O(1) lookup via a Set
 * ------------------------------------------------------------------ */

/**
 * Hard-coded directory names that are always pruned. Stored as a `Set` for
 * O(1) membership tests against the entry's *basename* alone.
 */
const BASELINE_IGNORED_NAMES: ReadonlySet<string> = new Set<string>([
	...DEFAULT_IGNORED_DIRECTORIES,
	// Additional cache/tool directories not already in constants
	".yarn",
	".pnpm",
	".npm",
	".tsbuildinfo",
	"__pycache__",
	".mypy_cache",
	".pytest_cache",
	".ruff_cache",
	".venv",
	"venv",
	"env",
	".DS_Store",
	"Thumbs.db",
])

/** True when the entry's name is in the hard-coded baseline set. */
function isBaselineIgnored(name: string, kind: EntryKind): boolean {
	// Only apply baseline name rules to directories — the names above are all
	// directory names. Files named "dist" or "build" (unlikely but valid) are
	// not pruned by this layer.
	return kind === "directory" && BASELINE_IGNORED_NAMES.has(name)
}

/* ------------------------------------------------------------------ *
 * .gitignore discovery and application
 * ------------------------------------------------------------------ */

/**
 * Attempt to read a `.gitignore` file at the given absolute path. Returns
 * an empty string on any I/O error (missing file, permission denied, etc.)
 * so the caller can always safely parse the result.
 */
async function tryReadGitignore(absolutePath: string): Promise<string> {
	try {
		return await readFile(absolutePath, "utf8")
	} catch {
		return ""
	}
}

/* ------------------------------------------------------------------ *
 * Public factory
 * ------------------------------------------------------------------ */

export interface IgnoreSetOptions {
	/** Absolute path to the project root. */
	readonly projectRoot: string
	/**
	 * Additional gitignore-compatible patterns layered on top of the baseline
	 * and any discovered `.gitignore` files.
	 */
	readonly extraPatterns?: readonly string[]
}

/**
 * Build an {@link IgnorePredicate} that combines:
 *  - the baseline hard-coded directory set,
 *  - rules from the root-level `.gitignore` (if present),
 *  - any caller-supplied extra patterns.
 *
 * The function is async because it reads `.gitignore` from disk. Call it once
 * before starting the walk; the returned predicate is synchronous and cheap.
 *
 * Note: nested `.gitignore` files inside subdirectories are handled by the
 * walker itself at traversal time (see `walker.ts`), not here.
 */
export async function buildIgnorePredicate(
	options: IgnoreSetOptions,
): Promise<IgnorePredicate> {
	const { projectRoot, extraPatterns = [] } = options

	// Read root-level .gitignore.
	const rootGitignorePath = path.join(projectRoot, ".gitignore")
	const rootGitignoreText = await tryReadGitignore(rootGitignorePath)
	const rootPatterns = parseGitignore(rootGitignoreText)

	// Parse extra patterns as if they were lines in a gitignore file.
	const extraPatternsText = extraPatterns.join("\n")
	const extraCompiledPatterns = parseGitignore(extraPatternsText)

	return function isIgnored(relativePath: FilePath, kind: EntryKind): boolean {
		// 1. Baseline directory name check (cheapest).
		const name = path.basename(relativePath)
		if (isBaselineIgnored(name, kind)) return true

		const isDirectory = kind === "directory"

		// 2. Root .gitignore rules.
		if (rootPatterns.length > 0 && isMatchedByPatterns(relativePath, isDirectory, rootPatterns)) {
			return true
		}

		// 3. Extra caller patterns.
		if (
			extraCompiledPatterns.length > 0 &&
			isMatchedByPatterns(relativePath, isDirectory, extraCompiledPatterns)
		) {
			return true
		}

		return false
	}
}

/**
 * Create a synchronous `IgnorePredicate` from already-parsed components. This
 * is the lower-level building block used by the walker when it encounters
 * nested `.gitignore` files — each nested gitignore is parsed and composed
 * on the fly.
 */
export function composeIgnorePredicates(
	...predicates: readonly IgnorePredicate[]
): IgnorePredicate {
	return function composed(relativePath: FilePath, kind: EntryKind): boolean {
		for (const pred of predicates) {
			if (pred(relativePath, kind)) return true
		}
		return false
	}
}
