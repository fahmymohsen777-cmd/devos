/**
 * @devos/scanner — Persistent hash cache
 *
 * A lightweight, mtime-gated file hash cache that persists between scans as
 * a plain JSON document. On a cache hit, the previously computed SHA-256
 * digest is reused, avoiding a full file re-read. On a miss (absent entry or
 * changed mtime), the file is re-hashed and the cache is updated.
 *
 * ## Design constraints
 *
 *  - **Rebuildable**: the cache can always be deleted and rebuilt from scratch.
 *    It accelerates; it is never the system of record.
 *  - **Atomic writes**: dirty state is flushed with a write-to-temp + rename
 *    pattern so a crash mid-write never leaves a partially-written cache file.
 *  - **Human-readable**: the on-disk format is pretty-printed JSON so it can
 *    be inspected and committed to VCS if desired.
 *  - **Prunable**: stale entries (files that were deleted) are removed via
 *    `prune()` before flushing to keep the cache from growing unboundedly.
 *  - **No secrets**: the cache stores only file paths, sizes, mtimes, and
 *    SHA-256 digests. No file content ever appears in the cache.
 *
 * ## On-disk format
 *
 * ```json
 * {
 *   "version": 1,
 *   "entries": {
 *     "src/index.ts": { "hash": "...", "sizeBytes": 1234, "mtimeMs": 1700000000000 }
 *   }
 * }
 * ```
 *
 * ## Invalidation
 *
 * Cache entries are invalidated per-file when `mtimeMs` changes. We do NOT
 * additionally validate by `sizeBytes` — mtime is the primary signal, and size
 * is stored purely as an informational field on `FileHashResult`.
 */

import { readFile, writeFile, mkdir, rename, unlink } from "node:fs/promises"
import path from "node:path"
import os from "node:os"

import type { CachedFileHash, HashCache, HashCacheStore } from "./types.js"
import type { FilePath } from "../types.js"

/* ------------------------------------------------------------------ *
 * Constants
 * ------------------------------------------------------------------ */

const CACHE_VERSION = 1 as const
const CACHE_FILENAME = "hash-cache.json" as const

/* ------------------------------------------------------------------ *
 * Serialisation / deserialisation
 * ------------------------------------------------------------------ */

/**
 * Validate and parse raw JSON into a {@link HashCacheStore}. Returns an
 * empty store when the JSON is malformed or the version does not match.
 */
function parseStore(raw: string): HashCacheStore {
	try {
		const parsed: unknown = JSON.parse(raw)
		if (
			parsed !== null &&
			typeof parsed === "object" &&
			"version" in parsed &&
			(parsed as { version: unknown }).version === CACHE_VERSION &&
			"entries" in parsed &&
			typeof (parsed as { entries: unknown }).entries === "object" &&
			(parsed as { entries: unknown }).entries !== null
		) {
			return parsed as HashCacheStore
		}
	} catch {
		// Malformed JSON — fall through to empty store.
	}
	return { version: CACHE_VERSION, entries: {} }
}

/** Serialise a store to pretty-printed JSON for human readability. */
function serialiseStore(store: HashCacheStore): string {
	return JSON.stringify(store, null, 2)
}

/* ------------------------------------------------------------------ *
 * HashCache implementation
 * ------------------------------------------------------------------ */

class HashCacheImpl implements HashCache {
	/** In-memory map: relative POSIX path → cached entry. */
	private readonly _entries: Map<FilePath, CachedFileHash>
	/** Whether the in-memory map has unsaved changes. */
	private _dirty = false
	/** Absolute path to the cache file on disk. */
	private readonly _cacheFilePath: string

	constructor(cacheDir: string, initialEntries: Map<FilePath, CachedFileHash>) {
		this._cacheFilePath = path.join(cacheDir, CACHE_FILENAME)
		this._entries = initialEntries
	}

	get size(): number {
		return this._entries.size
	}

	get(relativePath: FilePath, currentMtimeMs: number): CachedFileHash | undefined {
		const entry = this._entries.get(relativePath)
		if (entry === undefined) return undefined
		// Invalidate on mtime change. Use a tolerance of 1 ms to guard against
		// sub-millisecond filesystem timestamp rounding on some platforms (FAT32,
		// some NFS mounts). In practice, meaningful writes always shift mtime by
		// at least several milliseconds.
		if (Math.abs(entry.mtimeMs - currentMtimeMs) > 1) return undefined
		return entry
	}

	set(relativePath: FilePath, entry: CachedFileHash): void {
		this._entries.set(relativePath, entry)
		this._dirty = true
	}

	delete(relativePath: FilePath): void {
		if (this._entries.delete(relativePath)) {
			this._dirty = true
		}
	}

	prune(activePaths: ReadonlySet<FilePath>): void {
		for (const key of this._entries.keys()) {
			if (!activePaths.has(key)) {
				this._entries.delete(key)
				this._dirty = true
			}
		}
	}

	snapshotEntries(): ReadonlyMap<FilePath, CachedFileHash> {
		return this._entries
	}

	async flush(): Promise<void> {
		if (!this._dirty) return

		// Build the serialisable store from the in-memory map.
		const entries: Record<string, CachedFileHash> = {}
		for (const [k, v] of this._entries) {
			entries[k] = v
		}
		const store: HashCacheStore = { version: CACHE_VERSION, entries }
		const json = serialiseStore(store)

		// Atomic write: write to a temp file in the same directory, then rename.
		// `rename` is atomic on POSIX; on Windows it is best-effort atomic.
		const cacheDir = path.dirname(this._cacheFilePath)
		await mkdir(cacheDir, { recursive: true })

		const tmpPath = path.join(
			os.tmpdir(),
			`devos-hash-cache-${process.pid}-${Date.now()}.tmp`,
		)
		try {
			await writeFile(tmpPath, json, "utf8")
			await rename(tmpPath, this._cacheFilePath)
		} catch {
			// Best-effort cleanup of the temp file on failure.
			try {
				await unlink(tmpPath)
			} catch {
				// ignore
			}
			throw new Error(`HashCache: failed to flush to ${this._cacheFilePath}`)
		}

		this._dirty = false
	}
}

/* ------------------------------------------------------------------ *
 * Factory
 * ------------------------------------------------------------------ */

/**
 * Load (or create) a {@link HashCache} backed by a JSON file in `cacheDir`.
 *
 * The cache file is read once at construction time. If it does not exist or is
 * unreadable, an empty cache is returned — no error is thrown.
 *
 * @param cacheDir - Absolute path to the directory that holds the cache file.
 *   The directory is created on the first `flush()` if it does not exist.
 */
export async function loadHashCache(cacheDir: string): Promise<HashCache> {
	const cacheFilePath = path.join(cacheDir, CACHE_FILENAME)
	let raw = ""
	try {
		raw = await readFile(cacheFilePath, "utf8")
	} catch {
		// Missing or unreadable cache — start fresh.
	}

	const store = parseStore(raw)
	const entries = new Map<FilePath, CachedFileHash>()
	for (const [k, v] of Object.entries(store.entries)) {
		entries.set(k as FilePath, v)
	}

	return new HashCacheImpl(cacheDir, entries)
}

/**
 * Create a fresh, empty in-memory {@link HashCache} backed by `cacheDir`.
 * No file is read; useful for tests that want a clean cache without I/O.
 */
export function createEmptyHashCache(cacheDir: string): HashCache {
	return new HashCacheImpl(cacheDir, new Map())
}
