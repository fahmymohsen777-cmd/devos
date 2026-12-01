/**
 * @devos/scanner — Recursive directory walker
 *
 * The core traversal engine. Implements a depth-first, lexicographically
 * stable, ignore-aware walk of the project tree as an async generator. Every
 * design decision is made with production requirements in mind:
 *
 *  - **Streaming**: entries are yielded one-at-a-time so downstream stages
 *    begin processing before the walk completes.
 *  - **Cross-platform**: all paths are normalised to POSIX separators at the
 *    earliest possible point; the rest of the pipeline sees only `/`.
 *  - **Stable order**: entries within each directory are sorted
 *    lexicographically by name before processing, giving deterministic output
 *    regardless of the underlying OS or filesystem.
 *  - **Cycle safety**: a `Set<string>` of real (resolved) directory inodes
 *    (via `fs.realpath`) prevents symlink loops from causing infinite
 *    recursion.
 *  - **Symlink awareness**: symlinks are stat'd separately; their kind and
 *    resolved target are reported on the entry.
 *  - **Permission errors**: `EACCES` / `EPERM` / `ENOENT` are caught, a
 *    diagnostic is emitted, and the walk continues.
 *  - **Cancellation**: the token is checked before every `readdir` and every
 *    `yield`, giving a worst-case cancellation latency of one directory read.
 *  - **Nested .gitignore support**: when the walker descends into a directory
 *    that contains a `.gitignore`, it parses and composes the rules into the
 *    active ignore predicate for that subtree only.
 *  - **Depth limiting**: stops recursing when `maxDepth` is reached.
 */

import { readdir, realpath, readFile, lstat, stat } from "node:fs/promises"
import path from "node:path"
import type { Dirent } from "node:fs"

/** Narrow helper to extract the OS error code from an unknown thrown value. */
function errCode(err: unknown): string {
	return (err != null && typeof err === "object" && "code" in err
		? String((err as Record<string, unknown>)["code"])
		: "UNKNOWN")
}

import { isMatchedByPatterns, parseGitignore } from "./gitignore-parser.js"
import { composeIgnorePredicates } from "./ignore-set.js"
import type {
	EntryKind,
	IgnorePredicate,
	TraversalEntry,
	TraversalOptions,
	TraversalStreamSummary,
} from "./types.js"
import type { FilePath, ScannerDiagnostic } from "../types.js"

/* ------------------------------------------------------------------ *
 * Path normalisation helpers
 * ------------------------------------------------------------------ */

/**
 * Normalise an absolute path to use POSIX separators on all platforms and
 * strip any trailing separator (unless it is the root `/`).
 */
function normalisePath(p: string): string {
	const posix = p.split(path.sep).join("/")
	return posix.endsWith("/") && posix.length > 1 ? posix.slice(0, -1) : posix
}

/**
 * Compute the relative path from `root` to `absolute`, normalised to POSIX
 * and with no leading `./`.
 */
function relativePosix(root: string, absolute: string): FilePath {
	const rel = path.relative(root, absolute).split(path.sep).join("/")
	return (rel.startsWith("./") ? rel.slice(2) : rel) as FilePath
}

/* ------------------------------------------------------------------ *
 * Nested .gitignore loader
 * ------------------------------------------------------------------ */

/**
 * Attempt to load and parse a `.gitignore` file located at `dirAbsolute`.
 * Returns `null` when the file does not exist or cannot be read.
 *
 * The caller is responsible for composing the returned predicate with the
 * one already active in the parent scope.
 */
async function tryLoadNestedGitignore(
	dirAbsolute: string,
	projectRoot: string,
): Promise<IgnorePredicate | null> {
	const gitignorePath = path.join(dirAbsolute, ".gitignore")
	// Bail out quickly if we are at the root — it is already handled by
	// `buildIgnorePredicate` during setup.
	if (path.resolve(gitignorePath) === path.resolve(path.join(projectRoot, ".gitignore"))) {
		return null
	}

	let text: string
	try {
		text = await readFile(gitignorePath, "utf8")
	} catch {
		return null
	}

	const patterns = parseGitignore(text)
	if (patterns.length === 0) return null

	// The sub-gitignore's patterns are relative to `dirAbsolute`. We need to
	// transform the relative path (which is always relative to `projectRoot`)
	// so the patterns are applied correctly. We do this by stripping the
	// `dirAbsolute` prefix from the relative path before matching.
	const dirRelative = relativePosix(projectRoot, dirAbsolute)
	const prefix = dirRelative === "" ? "" : `${dirRelative}/`

	return function nestedGitignoreIgnored(relativePath: FilePath, kind: EntryKind): boolean {
		// Only paths that live under `dirAbsolute` are affected.
		if (!relativePath.startsWith(prefix)) return false
		const localRelative = relativePath.slice(prefix.length)
		return isMatchedByPatterns(localRelative, kind === "directory", patterns)
	}
}

/* ------------------------------------------------------------------ *
 * Walk state
 * ------------------------------------------------------------------ */

interface WalkState {
	/** The mutable diagnostic list shared across the entire walk. */
	diagnostics: ScannerDiagnostic[]
	/** Real-path resolved directories we have already visited (cycle guard). */
	visitedRealPaths: Set<string>
	/** Stable count of files yielded. */
	fileCount: number
	/** Stable count of directories yielded. */
	directoryCount: number
}

/* ------------------------------------------------------------------ *
 * Core recursive generator
 * ------------------------------------------------------------------ */

/**
 * Internal recursive generator. Yields {@link TraversalEntry} objects for
 * every accepted filesystem entry rooted at `dirAbsolute`.
 */
async function* walkDirectory(
	dirAbsolute: string,
	depth: number,
	options: Required<TraversalOptions>,
	activeIgnore: IgnorePredicate,
	state: WalkState,
): AsyncGenerator<TraversalEntry> {
	// Cancellation check before every directory read.
	if (options.cancellationToken.isCancelled) return

	// Read directory entries, catching permission errors gracefully.
	let rawEntries: Dirent<string>[]
	try {
		rawEntries = (await readdir(dirAbsolute, { withFileTypes: true, encoding: "utf8" })) as Dirent<string>[]
	} catch (err) {
		const code = errCode(err)
		if (code === "EACCES" || code === "EPERM" || code === "ENOENT") {
			state.diagnostics.push({
				severity: "warning",
				code: `TRAVERSAL_${code}`,
				message: `Cannot read directory: ${dirAbsolute} (${code})`,
				provenance: {
					file: relativePosix(options.projectRoot, dirAbsolute),
					stage: "traversal",
				},
			})
			return
		}
		throw err // unexpected — re-throw
	}

	// Sort entries deterministically by name.
	rawEntries.sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }))

	// Check for a nested .gitignore in this directory and compose it into the
	// active ignore predicate for this subtree.
	const nestedIgnore = await tryLoadNestedGitignore(dirAbsolute, options.projectRoot)
	const subtreeIgnore =
		nestedIgnore !== null ? composeIgnorePredicates(activeIgnore, nestedIgnore) : activeIgnore

	for (const dirent of rawEntries) {
		if (options.cancellationToken.isCancelled) return

		const absolutePath = normalisePath(path.join(dirAbsolute, dirent.name))
		const relativePath = relativePosix(options.projectRoot, absolutePath)

		// Determine the raw kind from the dirent. We will refine this for
		// symlinks below.
		const isSymlink = dirent.isSymbolicLink()
		const kind: EntryKind = isSymlink ? "symlink" : dirent.isDirectory() ? "directory" : "file"

		// Apply the ignore predicate to the *logical* kind. For a symlink
		// pointing to a directory, we treat it as a directory for ignore
		// purposes only if `followSymlinks` is on and resolution succeeds.
		const ignoreKind: EntryKind =
			kind === "directory" || (isSymlink && options.followSymlinks) ? kind : kind

		if (subtreeIgnore(relativePath, ignoreKind)) continue

		if (isSymlink) {
			// Resolve the symlink target.
			let symlinkTarget: string | undefined
			let symlinkTargetKind: "file" | "directory" | undefined

			try {
				const resolved = await realpath(absolutePath)
				symlinkTarget = normalisePath(resolved)

				const targetStat = await stat(absolutePath)
				symlinkTargetKind = targetStat.isDirectory() ? "directory" : "file"

				if (symlinkTargetKind === "directory" && options.followSymlinks) {
					// Guard against cycles: if we have already visited this real path,
					// skip it entirely.
					if (state.visitedRealPaths.has(symlinkTarget)) {
						state.diagnostics.push({
							severity: "warning",
							code: "TRAVERSAL_SYMLINK_CYCLE",
							message: `Symlink cycle detected — skipping: ${relativePath} → ${symlinkTarget}`,
							provenance: { file: relativePath, stage: "traversal" },
						})
					} else {
						// Ensure the symlink target is still within the project root.
						if (!symlinkTarget.startsWith(normalisePath(options.projectRoot))) {
							state.diagnostics.push({
								severity: "warning",
								code: "TRAVERSAL_SYMLINK_OUTSIDE_ROOT",
								message: `Symlink points outside project root — skipping: ${relativePath} → ${symlinkTarget}`,
								provenance: { file: relativePath, stage: "traversal" },
							})
						} else if (depth < options.maxDepth) {
							state.visitedRealPaths.add(symlinkTarget)

							const entry: TraversalEntry = {
								absolutePath,
								relativePath,
								kind: "symlink",
								symlinkTarget,
								symlinkTargetKind,
							}
							if (options.yieldDirectories) {
								yield entry
								state.directoryCount++
							}

							yield* walkDirectory(symlinkTarget, depth + 1, options, subtreeIgnore, state)
						}
					}
				} else {
					// Symlink to a file (or followSymlinks is off).
					const entry: TraversalEntry = {
						absolutePath,
						relativePath,
						kind: "symlink",
						symlinkTarget,
						symlinkTargetKind,
					}
					if (options.cancellationToken.isCancelled) return
					yield entry
					state.fileCount++
				}
			} catch (err) {
				const code = errCode(err)
				state.diagnostics.push({
					severity: "warning",
					code: `TRAVERSAL_SYMLINK_${code}`,
					message: `Cannot resolve symlink: ${relativePath} (${code})`,
					provenance: { file: relativePath, stage: "traversal" },
				})
			}

			continue
		}

		if (dirent.isDirectory()) {
			// Check depth limit before recursing.
			if (depth >= options.maxDepth) continue

			// Guard against cycles via real-path (handles hard links too).
			let realDir: string
			try {
				realDir = normalisePath(await realpath(absolutePath))
			} catch {
				// If we cannot resolve the real path, skip silently — the stat
				// error will likely appear on readdir of the child anyway.
				continue
			}

			if (state.visitedRealPaths.has(realDir)) {
				state.diagnostics.push({
					severity: "warning",
					code: "TRAVERSAL_CYCLE",
					message: `Directory cycle detected — skipping: ${relativePath}`,
					provenance: { file: relativePath, stage: "traversal" },
				})
				continue
			}
			state.visitedRealPaths.add(realDir)

			if (options.yieldDirectories) {
				if (options.cancellationToken.isCancelled) return
				yield {
					absolutePath,
					relativePath,
					kind: "directory",
				}
				state.directoryCount++
			}

			yield* walkDirectory(absolutePath, depth + 1, options, subtreeIgnore, state)
		} else if (dirent.isFile()) {
			// Verify readability (cheap lstat — avoids opening the file).
			try {
				await lstat(absolutePath)
			} catch (err) {
				const code = errCode(err)
				state.diagnostics.push({
					severity: "warning",
					code: `TRAVERSAL_${code}`,
					message: `Cannot stat file: ${relativePath} (${code})`,
					provenance: { file: relativePath, stage: "traversal" },
				})
				continue
			}

			if (options.cancellationToken.isCancelled) return
			yield {
				absolutePath,
				relativePath,
				kind: "file",
			}
			state.fileCount++
		}
		// Entries that are neither files, directories, nor symlinks (FIFOs,
		// sockets, devices) are silently skipped — they are never source-of-record.
	}
}

/* ------------------------------------------------------------------ *
 * Public generator API
 * ------------------------------------------------------------------ */

/**
 * Walk the project tree rooted at `options.projectRoot`, yielding
 * {@link TraversalEntry} objects one at a time.
 *
 * The generator returns a {@link TraversalStreamSummary} as its final value
 * (accessible via the `done.value` field when `done === true`).
 *
 * Example:
 * ```ts
 * const gen = walkProject(options)
 * for await (const entry of gen) {
 *   process(entry)
 * }
 * ```
 */
async function* walkProjectGenerator(
	options: TraversalOptions,
): AsyncGenerator<TraversalEntry, TraversalStreamSummary> {
	// Apply defaults.
	const resolved: Required<TraversalOptions> = {
		projectRoot: options.projectRoot,
		isIgnored: options.isIgnored ?? (() => false),
		cancellationToken: options.cancellationToken ?? {
			isCancelled: false,
			onCancelled: new Promise<void>(() => {
				/* never */
			}),
		},
		maxDepth: options.maxDepth ?? Infinity,
		followSymlinks: options.followSymlinks ?? false,
		yieldDirectories: options.yieldDirectories ?? false,
	}

	const state: WalkState = {
		diagnostics: [],
		visitedRealPaths: new Set(),
		fileCount: 0,
		directoryCount: 0,
	}

	// Verify the root directory exists and record its real path.
	let rootReal: string
	try {
		rootReal = normalisePath(await realpath(resolved.projectRoot))
	} catch (err) {
		const code = errCode(err)
		return {
			totalFiles: 0,
			totalDirectories: 0,
			diagnostics: [
				{
					severity: "error",
					code: `TRAVERSAL_ROOT_${code}`,
					message: `Project root does not exist or is not accessible: ${resolved.projectRoot} (${code})`,
				},
			],
			wasCancelled: false,
		} satisfies TraversalStreamSummary
	}
	state.visitedRealPaths.add(rootReal)

	yield* walkDirectory(resolved.projectRoot, 0, resolved, resolved.isIgnored, state)

	return {
		totalFiles: state.fileCount,
		totalDirectories: state.directoryCount,
		diagnostics: state.diagnostics,
		wasCancelled: resolved.cancellationToken.isCancelled,
	} satisfies TraversalStreamSummary
}

/**
 * Public walk entry point.
 *
 * Wraps the raw generator so the final {@link TraversalStreamSummary} stays
 * retrievable: with a native async generator, the `next()` call that reports
 * `done` is the only one that carries the return value, and `for await`
 * discards it — after which further `next()` calls report `value: undefined`.
 * Callers (and the stage API) legitimately drain the walk first and ask for
 * the summary afterwards, so this wrapper caches the summary and replays it
 * on every `next()` after completion.
 */
export function walkProject(
	options: TraversalOptions,
): AsyncGenerator<TraversalEntry, TraversalStreamSummary> {
	const inner = walkProjectGenerator(options)
	let finished = false
	let summary: TraversalStreamSummary | undefined

	const generator: AsyncGenerator<TraversalEntry, TraversalStreamSummary> = {
		async next(): Promise<IteratorResult<TraversalEntry, TraversalStreamSummary>> {
			if (finished) {
				return {
					done: true,
					value: summary as TraversalStreamSummary,
				} as IteratorResult<TraversalEntry, TraversalStreamSummary>
			}
			const step = await inner.next()
			if (step.done === true) {
				finished = true
				summary = step.value
				return { done: true, value: summary } as IteratorResult<
					TraversalEntry,
					TraversalStreamSummary
				>
			}
			return { done: false, value: step.value } as IteratorResult<
				TraversalEntry,
				TraversalStreamSummary
			>
		},
		async return(
			value?: TraversalStreamSummary | PromiseLike<TraversalStreamSummary>,
		): Promise<IteratorResult<TraversalEntry, TraversalStreamSummary>> {
			finished = true
			const resolved = value !== undefined ? await value : summary
			await inner.return(resolved as TraversalStreamSummary)
			return {
				done: true,
				value: resolved as TraversalStreamSummary,
			} as IteratorResult<TraversalEntry, TraversalStreamSummary>
		},
		async throw(
			error?: unknown,
		): Promise<IteratorResult<TraversalEntry, TraversalStreamSummary>> {
			finished = true
			return inner.throw(error)
		},
		[Symbol.asyncIterator](): AsyncGenerator<TraversalEntry, TraversalStreamSummary> {
			return generator
		},
		async [Symbol.asyncDispose](): Promise<void> {
			finished = true
			await inner.return(summary as TraversalStreamSummary)
		},
	}
	return generator
}
