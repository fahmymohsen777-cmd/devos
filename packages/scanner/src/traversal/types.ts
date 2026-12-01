/**
 * @devos/scanner — Traversal type contracts
 *
 * All interfaces and branded types used by the traversal stage. This file
 * contains NO runtime logic and emits nothing at build time.
 */

import type { FilePath, ScannerDiagnostic } from "../types.js"

/* ------------------------------------------------------------------ *
 * Cancellation
 * ------------------------------------------------------------------ */

/**
 * A token that carries a cancellation signal. Pass one into the walker to
 * abort an in-progress traversal cleanly. The walker checks the token before
 * every directory read and before every `yield`, so cancellation latency is
 * bounded by a single filesystem operation.
 */
export interface CancellationToken {
	/** True once the token has been cancelled. */
	readonly isCancelled: boolean
	/**
	 * Returns a promise that resolves when cancellation occurs. Useful for
	 * `Promise.race` patterns.
	 */
	readonly onCancelled: Promise<void>
}

/**
 * The controller side of a {@link CancellationToken}. Create one, hand the
 * `.token` to the walker, call `.cancel()` to signal abort.
 */
export interface CancellationController {
	readonly token: CancellationToken
	cancel(): void
}

/* ------------------------------------------------------------------ *
 * Traversal entry
 * ------------------------------------------------------------------ */

export type EntryKind = "file" | "directory" | "symlink"

/**
 * A single filesystem entry discovered during the walk.
 *
 * Both paths are normalised:
 *  - `absolutePath` — POSIX separators, no trailing slash.
 *  - `relativePath` — relative to the project root, POSIX separators, no
 *    leading slash or dot-slash, no trailing slash.
 */
export interface TraversalEntry {
	/** POSIX-normalised absolute path. */
	readonly absolutePath: string
	/**
	 * Path relative to the project root, POSIX-normalised, no leading "./",
	 * no trailing "/".
	 */
	readonly relativePath: FilePath
	/** Filesystem kind of this entry. */
	readonly kind: EntryKind
	/**
	 * For symlinks: the resolved absolute target (if resolution succeeded).
	 * Undefined for non-symlinks or when resolution failed.
	 */
	readonly symlinkTarget?: string
	/**
	 * For symlinks: the kind of the resolved target.
	 * Undefined for non-symlinks or when resolution failed.
	 */
	readonly symlinkTargetKind?: "file" | "directory"
}

/* ------------------------------------------------------------------ *
 * Ignore predicate
 * ------------------------------------------------------------------ */

/**
 * A predicate the walker calls before descending into a directory or emitting
 * a file. Returns `true` if the entry should be excluded from results.
 *
 * The predicate receives the *relative* path (POSIX, no leading "./") so that
 * glob rules defined relative to the project root work correctly everywhere.
 *
 * The `kind` parameter lets the predicate distinguish between file and
 * directory rules. When a directory is ignored, the walker prunes the entire
 * subtree — entries inside are never visited.
 */
export interface IgnorePredicate {
	(relativePath: FilePath, kind: EntryKind): boolean
}

/* ------------------------------------------------------------------ *
 * Traversal input / output / stage
 * ------------------------------------------------------------------ */

export interface TraversalOptions {
	/** Absolute path to the project root. Must exist and be a directory. */
	readonly projectRoot: string

	/**
	 * Ignore predicate. The walker calls this before emitting every entry and
	 * before recursing into each directory. When the predicate returns `true`
	 * the entry (and, for directories, its entire subtree) is skipped.
	 *
	 * If omitted, only the built-in baseline exclusions apply (node_modules,
	 * dist, build, .git, etc.).
	 */
	readonly isIgnored?: IgnorePredicate

	/**
	 * Cancellation token. When cancelled the walker stops after the current
	 * filesystem operation completes and yields no further entries. The
	 * {@link TraversalResult} `wasCancelled` flag will be `true`.
	 */
	readonly cancellationToken?: CancellationToken

	/**
	 * Maximum directory depth to descend (inclusive, 0-based from root).
	 * Defaults to `Infinity` (unlimited). Useful for tests and shallow scans.
	 */
	readonly maxDepth?: number

	/**
	 * When `true`, symbolic links that point to directories are followed.
	 * Defaults to `false`. The walker always guards against cycles regardless
	 * of this flag.
	 */
	readonly followSymlinks?: boolean

	/**
	 * When `true`, yield directory entries in addition to file entries.
	 * Defaults to `false`.
	 */
	readonly yieldDirectories?: boolean
}

/** Input contract — mirrors TraversalOptions for the stage API. */
export interface TraversalInput {
	/** Absolute path to the project root. */
	readonly projectRoot: string
	/** Predicate supplied by the ignore stage; ignored paths are pruned. */
	readonly isIgnored?: IgnorePredicate
	/** Optional cancellation token to abort the walk. */
	readonly cancellationToken?: CancellationToken
	/** Optional maximum depth (unlimited by default). */
	readonly maxDepth?: number
}

/** The complete result returned by a finished traversal. */
export interface TraversalResult {
	/**
	 * All discovered file paths, relative to the project root, in a stable
	 * deterministic order (depth-first, entries sorted lexicographically per
	 * directory).
	 */
	readonly files: readonly FilePath[]
	/**
	 * All discovered directory paths (excluding the root itself), in the same
	 * stable order. Empty when `yieldDirectories` was false (the default).
	 */
	readonly directories: readonly FilePath[]
	/** Non-fatal warnings encountered during the walk. */
	readonly diagnostics: readonly ScannerDiagnostic[]
	/**
	 * `true` when the walk was interrupted by a cancellation signal rather than
	 * completing naturally.
	 */
	readonly wasCancelled: boolean
}

/** The stage contract: given input, produce result. */
export interface TraversalStage {
	run(input: TraversalInput): Promise<TraversalResult>
}

/**
 * An async generator version of the traversal. Yields entries one at a time so
 * downstream stages can begin work on early entries while the walk continues.
 * This is the preferred interface for large projects.
 */
export interface TraversalStream {
	entries(options: TraversalOptions): AsyncGenerator<TraversalEntry, TraversalStreamSummary>
}

/** The value returned after the async generator completes (the `return` value). */
export interface TraversalStreamSummary {
	readonly totalFiles: number
	readonly totalDirectories: number
	readonly diagnostics: readonly ScannerDiagnostic[]
	readonly wasCancelled: boolean
}
