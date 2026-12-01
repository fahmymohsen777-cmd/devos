/**
 * @devos/scanner — Incremental hash engine
 *
 * The orchestrator that ties together file hashing, caching, change detection,
 * and project fingerprinting into a single `runHashEngine()` entry point.
 *
 * ## Flow
 *
 *  1. Accept the ordered file list produced by the traversal stage.
 *  2. For each file, consult the cache (mtime-gated fast path).
 *     - Cache hit: reuse stored hash, skip disk read.
 *     - Cache miss: stream-hash the file, update the cache entry.
 *  3. Hash files concurrently up to `concurrency` (default 8) at a time using
 *     a semaphore-style promise queue — avoids overwhelming the OS I/O
 *     scheduler while still maximising throughput.
 *  4. Build the current {@link HashSnapshot} (Map<FilePath, ContentHash>).
 *  5. Reconstruct the previous snapshot from cache entries (all files that
 *     were in the cache before the run started).
 *  6. Diff previous vs current → {@link ChangeSet}.
 *  7. Prune deleted files from the cache.
 *  8. Compute the project fingerprint from the current snapshot.
 *  9. Return the full {@link HashRunResult}.
 *
 * ## Error handling
 *
 * If a file cannot be read (EACCES, EPERM, ENOENT, …), a `ScannerDiagnostic`
 * is emitted and the file is excluded from the snapshot. The run continues.
 *
 * ## Memory budget
 *
 * With the default 64 KiB chunk size and concurrency of 8, the peak memory
 * allocation for I/O buffers is 8 × 64 KiB = 512 KiB — negligible. The
 * per-file `FileHashResult` objects are small (~100 bytes each); 1 million
 * files would require ~100 MiB for results, which is acceptable.
 */

import path from "node:path"

import { streamHashFile } from "./file-hasher.js"
import { computeProjectFingerprint } from "./tree-hasher.js"
import { diffSnapshots, toChangeSet } from "./change-detector.js"
import type {
	FileHashResult,
	HashCache,
	HashRunOptions,
	HashRunResult,
	HashSnapshot,
} from "./types.js"
import type { ContentHash, FilePath, ScannerDiagnostic } from "../types.js"
import { stat } from "node:fs/promises"

/* ------------------------------------------------------------------ *
 * Concurrency helpers
 * ------------------------------------------------------------------ */

/**
 * A simple promise-based semaphore that limits the number of concurrent
 * async operations.
 *
 * Usage:
 *   const sem = createSemaphore(8)
 *   await sem.acquire()
 *   try { await doWork() } finally { sem.release() }
 */
interface Semaphore {
	acquire(): Promise<void>
	release(): void
}

function createSemaphore(limit: number): Semaphore {
	let active = 0
	const waiting: Array<() => void> = []

	return {
		acquire(): Promise<void> {
			if (active < limit) {
				active++
				return Promise.resolve()
			}
			return new Promise<void>((resolve) => {
				waiting.push(resolve)
			})
		},
		release(): void {
			const next = waiting.shift()
			if (next !== undefined) {
				next()
			} else {
				active--
			}
		},
	}
}

/* ------------------------------------------------------------------ *
 * Normalised absolute path (cross-platform)
 * ------------------------------------------------------------------ */

function toAbsolutePosix(projectRoot: string, relativePath: FilePath): string {
	return path.join(projectRoot, relativePath).split(path.sep).join("/")
}

/* ------------------------------------------------------------------ *
 * Core engine
 * ------------------------------------------------------------------ */

/**
 * Run the incremental hash engine over a set of file paths.
 *
 * Returns a {@link HashRunResult} that includes the current snapshot,
 * per-file results, project fingerprint, change set, and diagnostics.
 */
export async function runHashEngine(options: HashRunOptions): Promise<HashRunResult> {
	const {
		projectRoot,
		filePaths,
		cache,
		concurrency = 8,
		onProgress,
		chunkSizeBytes = 64 * 1024,
	} = options

	const diagnostics: ScannerDiagnostic[] = []
	const fileResults: FileHashResult[] = []
	const currentSnapshot = new Map<FilePath, ContentHash>()
	let cacheHits = 0
	let cacheMisses = 0

	// Capture the "previous" snapshot from cache before any mutations.
	// This is the set of (path, hash) pairs from the last completed scan.
	const previousSnapshot: Map<FilePath, ContentHash> = buildPreviousSnapshot(cache)

	const sem = createSemaphore(concurrency)
	const total = filePaths.length

	// Process all files concurrently, bounded by the semaphore.
	await Promise.all(
		filePaths.map(async (relativePath, index) => {
			await sem.acquire()
			try {
				const absolutePath = toAbsolutePosix(projectRoot, relativePath)
				const result = await hashOneFile(
					absolutePath,
					relativePath,
					chunkSizeBytes,
					cache,
				)

				if (result.kind === "ok") {
					fileResults.push(result.value)
					currentSnapshot.set(relativePath, result.value.hash)
					if (result.fromCache) {
						cacheHits++
					} else {
						cacheMisses++
						// Update the cache with the fresh hash.
						if (cache !== undefined) {
							cache.set(relativePath, {
								hash: result.value.hash,
								sizeBytes: result.value.sizeBytes,
								mtimeMs: result.value.mtimeMs,
							})
						}
					}
					onProgress?.(result.value, index, total)
				} else {
					diagnostics.push({
						severity: "warning",
						code: `HASH_${result.code}`,
						message: result.message,
						provenance: {
							file: relativePath,
							stage: "hash",
						},
					})
				}
			} finally {
				sem.release()
			}
		}),
	)

	// Sort results into the same stable order as the input file list.
	const pathOrder = new Map(filePaths.map((p, i) => [p, i]))
	fileResults.sort((a, b) => {
		const ia = pathOrder.get(a.relativePath) ?? 0
		const ib = pathOrder.get(b.relativePath) ?? 0
		return ia - ib
	})

	// Prune deleted files from cache.
	if (cache !== undefined) {
		const activePaths = new Set(filePaths)
		cache.prune(activePaths)
	}

	// Build the final snapshot as a ReadonlyMap.
	const snapshot: HashSnapshot = currentSnapshot

	// Compute change set.
	const diff = diffSnapshots(previousSnapshot, snapshot)
	const changeSet = toChangeSet(diff)

	// Compute project fingerprint.
	const fingerprint = computeProjectFingerprint(fileResults)

	return {
		snapshot,
		files: fileResults,
		fingerprint,
		changeSet,
		diagnostics,
		cacheHits,
		cacheMisses,
	}
}

/* ------------------------------------------------------------------ *
 * Single-file hash helper (cache-aware)
 * ------------------------------------------------------------------ */

type HashOneResult =
	| { kind: "ok"; value: FileHashResult; fromCache: boolean }
	| { kind: "error"; code: string; message: string }

async function hashOneFile(
	absolutePath: string,
	relativePath: FilePath,
	chunkSizeBytes: number,
	cache: HashCache | undefined,
): Promise<HashOneResult> {
	// Fast path: check if mtime matches the cached entry.
	if (cache !== undefined) {
		let currentMtimeMs: number
		try {
			const s = await stat(absolutePath)
			currentMtimeMs = s.mtimeMs
		} catch (err) {
			const code = errCode(err)
			return {
				kind: "error",
				code,
				message: `Cannot stat file: ${relativePath} (${code})`,
			}
		}

		const cached = cache.get(relativePath, currentMtimeMs)
		if (cached !== undefined) {
			// Cache hit — reconstruct a FileHashResult from cached fields.
			return {
				kind: "ok",
				fromCache: true,
				value: {
					relativePath,
					absolutePath,
					hash: cached.hash,
					sizeBytes: cached.sizeBytes,
					mtimeMs: cached.mtimeMs,
				},
			}
		}
	}

	// Cache miss (or no cache) — stream-hash the file.
	try {
		const result = await streamHashFile(absolutePath, relativePath, chunkSizeBytes)
		return { kind: "ok", fromCache: false, value: result }
	} catch (err) {
		const code = errCode(err)
		return {
			kind: "error",
			code,
			message: `Cannot hash file: ${relativePath} (${code})`,
		}
	}
}

/* ------------------------------------------------------------------ *
 * Previous snapshot reconstruction
 * ------------------------------------------------------------------ */

/**
 * Build the "previous snapshot" from all entries currently in the cache.
 * These are the hashes from the last completed scan. Must be called BEFORE
 * any cache mutations occur during the current run.
 *
 * Files that were deleted since the last scan will appear in the previous
 * snapshot but not in the current one, correctly classifying them as "removed"
 * by the diff step.
 */
function buildPreviousSnapshot(cache: HashCache | undefined): Map<FilePath, ContentHash> {
	if (cache === undefined) return new Map()
	const previous = new Map<FilePath, ContentHash>()
	for (const [path, entry] of cache.snapshotEntries()) {
		previous.set(path, entry.hash)
	}
	return previous
}

/* ------------------------------------------------------------------ *
 * Error code helper
 * ------------------------------------------------------------------ */

function errCode(err: unknown): string {
	return err !== null &&
		typeof err === "object" &&
		"code" in err &&
		typeof (err as { code: unknown }).code === "string"
		? (err as { code: string }).code
		: "UNKNOWN"
}
