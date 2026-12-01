/**
 * @devos/scanner — Traversal stage (pipeline stage 1)
 *
 * Deterministic, bounded, ignore-aware walk of the project tree that produces
 * the ordered set of candidate files and directories. Stays within the project
 * root, visits entries in a stable order, and prunes ignored trees as it
 * descends. Read-only.
 *
 * ## Public surface
 *
 * **Types** (re-exported for consumers):
 *  - {@link TraversalEntry}    — a single discovered filesystem entry
 *  - {@link TraversalOptions}  — options for the streaming walk
 *  - {@link TraversalInput}    — input for the stage-based API
 *  - {@link TraversalResult}   — result for the stage-based API
 *  - {@link TraversalStage}    — the stage contract
 *  - {@link TraversalStream}   — the streaming contract
 *  - {@link TraversalStreamSummary} — the value returned by the generator
 *  - {@link CancellationToken} / {@link CancellationController}
 *  - {@link IgnorePredicate}
 *
 * **Factories**:
 *  - {@link createTraversalStage}  — stage-based API (collect all, return list)
 *  - {@link createTraversalStream} — streaming API (async generator, one entry at a time)
 *  - {@link createCancellationController} — create a linked cancel controller/token
 *  - {@link buildIgnorePredicate}  — build an ignore predicate from .gitignore + extras
 *
 * **Sentinels**:
 *  - {@link CANCELLED_TOKEN}    — a pre-cancelled token for tests
 *  - {@link NEVER_CANCEL_TOKEN} — a no-op token for callers that do not need cancellation
 */

/* ------------------------------------------------------------------ *
 * Types
 * ------------------------------------------------------------------ */

export type {
	CancellationController,
	CancellationToken,
	EntryKind,
	IgnorePredicate,
	TraversalEntry,
	TraversalInput,
	TraversalOptions,
	TraversalResult,
	TraversalStage,
	TraversalStream,
	TraversalStreamSummary,
} from "./types.js"

/* ------------------------------------------------------------------ *
 * Cancellation
 * ------------------------------------------------------------------ */

export {
	createCancellationController,
	CANCELLED_TOKEN,
	NEVER_CANCEL_TOKEN,
} from "./cancellation.js"

/* ------------------------------------------------------------------ *
 * Ignore predicate
 * ------------------------------------------------------------------ */

export { buildIgnorePredicate, composeIgnorePredicates } from "./ignore-set.js"

/* ------------------------------------------------------------------ *
 * Gitignore parser (lower-level, exposed for advanced use)
 * ------------------------------------------------------------------ */

export { parseGitignore, isMatchedByPatterns } from "./gitignore-parser.js"

/* ------------------------------------------------------------------ *
 * Walker (raw generator — preferred for large projects)
 * ------------------------------------------------------------------ */

export { walkProject } from "./walker.js"

/* ------------------------------------------------------------------ *
 * Stage-based API (collects all entries before returning)
 * ------------------------------------------------------------------ */

import { walkProject } from "./walker.js"
import type {
	IgnorePredicate,
	TraversalInput,
	TraversalResult,
	TraversalStage,
} from "./types.js"
import { buildIgnorePredicate, composeIgnorePredicates } from "./ignore-set.js"
import type { FilePath } from "../types.js"
import { NEVER_CANCEL_TOKEN } from "./cancellation.js"

/**
 * Create a {@link TraversalStage} that collects the full traversal result
 * before returning. This is the stage-pipeline API.
 *
 * For streaming access over large projects, prefer {@link createTraversalStream}
 * or use {@link walkProject} directly.
 */
export function createTraversalStage(): TraversalStage {
	return {
		async run(input: TraversalInput): Promise<TraversalResult> {
			const files: FilePath[] = []
			const directories: FilePath[] = []

			// The stage owns the baseline ignore rules (node_modules, dist,
			// .git, root .gitignore, ...): callers get pruning by default, and
			// a caller-supplied predicate is layered ON TOP of the baseline,
			// never instead of it.
			const baseline = await buildIgnorePredicate({ projectRoot: input.projectRoot })
			const isIgnored: IgnorePredicate =
				input.isIgnored !== undefined
					? composeIgnorePredicates(baseline, input.isIgnored)
					: baseline

			// Build a complete options object, supplying defaults for optional fields
			// so that exactOptionalPropertyTypes is satisfied.
			const walkerOptions: TraversalOptions = {
				projectRoot: input.projectRoot,
				isIgnored,
				cancellationToken: input.cancellationToken ?? NEVER_CANCEL_TOKEN,
				maxDepth: input.maxDepth ?? Infinity,
				followSymlinks: false,
				yieldDirectories: true,
			}

			const gen = walkProject(walkerOptions)

			// Drain manually so the generator's return value (the summary) is
			// captured from the final step instead of being discarded.
			let summary: TraversalStreamSummary = {
				totalFiles: 0,
				totalDirectories: 0,
				diagnostics: [],
				wasCancelled: false,
			}
			let step = await gen.next()
			while (step.done !== true) {
				const entry = step.value
				if (entry.kind === "directory") {
					directories.push(entry.relativePath)
				} else {
					// files and symlinks-to-files
					files.push(entry.relativePath)
				}
				step = await gen.next()
			}
			if (step.value !== undefined) summary = step.value

			return {
				files,
				directories,
				diagnostics: summary.diagnostics,
				wasCancelled: summary.wasCancelled,
			}
		},
	}
}

/* ------------------------------------------------------------------ *
 * Streaming API object
 * ------------------------------------------------------------------ */

import type { TraversalOptions, TraversalStreamSummary } from "./types.js"
import type { TraversalEntry } from "./types.js"

/**
 * Create a {@link TraversalStream} that yields entries one-at-a-time.
 * Downstream stages can begin work as soon as the first entry arrives.
 */
export function createTraversalStream(): {
	entries(options: TraversalOptions): AsyncGenerator<TraversalEntry, TraversalStreamSummary>
} {
	return {
		entries(options: TraversalOptions): AsyncGenerator<TraversalEntry, TraversalStreamSummary> {
			return walkProject(options)
		},
	}
}
