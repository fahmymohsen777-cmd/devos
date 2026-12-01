/**
 * @devos/scanner — Hash engine type contracts
 *
 * All interfaces, records, and branded types consumed by the hash stage.
 * This file contains NO runtime logic and emits nothing at build time.
 *
 * Design invariants:
 *  - Every hash is a lowercase hex-encoded SHA-256 digest, branded as
 *    `ContentHash` for compile-time safety.
 *  - Hashing is always deterministic: same bytes → same hash, same tree
 *    layout → same directory fingerprint, across all platforms.
 *  - The cache layer is a rebuildable accelerator, never the system of record.
 *  - Change detection is a pure, side-effect-free function of two snapshots.
 */

import type { ChangeSet, ContentHash, FilePath, ScannerDiagnostic } from "../types.js"

/* ------------------------------------------------------------------ *
 * Core hasher
 * ------------------------------------------------------------------ */

/**
 * The low-level hashing primitive.
 *
 * All higher-level APIs (file hashing, tree hashing, project fingerprint)
 * are built on top of this contract.
 */
export interface Hasher {
	/**
	 * Compute a stable SHA-256 content hash for an arbitrary byte buffer.
	 * The result is a lowercase hex string branded as {@link ContentHash}.
	 */
	hashBytes(content: Uint8Array): ContentHash

	/**
	 * Compose an ordered sequence of child hashes into a single deterministic
	 * parent fingerprint. The composition is order-sensitive: `[a, b]` and
	 * `[b, a]` produce different results.
	 *
	 * Used to roll up file hashes into directory fingerprints, and directory
	 * fingerprints into the project fingerprint.
	 */
	combine(hashes: readonly ContentHash[]): ContentHash

	/**
	 * Compute a stable hash for a UTF-8 string without first allocating a
	 * `Uint8Array`. Convenience wrapper for metadata fields.
	 */
	hashString(text: string): ContentHash
}

/* ------------------------------------------------------------------ *
 * File hashing
 * ------------------------------------------------------------------ */

/**
 * The result of hashing a single file from disk.
 */
export interface FileHashResult {
	/** Path relative to the project root (POSIX, no leading `./`). */
	readonly relativePath: FilePath
	/** POSIX-normalised absolute path. */
	readonly absolutePath: string
	/** SHA-256 digest of the file's raw bytes. */
	readonly hash: ContentHash
	/** File size in bytes at the time of hashing. */
	readonly sizeBytes: number
	/** Millisecond-precision mtime reported by `stat()`. */
	readonly mtimeMs: number
}

/**
 * Options for the file hasher.
 */
export interface FileHashOptions {
	/**
	 * Streaming chunk size in bytes. Defaults to 64 KiB.
	 * Tune for performance vs. memory: larger = fewer syscalls, more RAM.
	 */
	readonly chunkSizeBytes?: number
}

/**
 * Hashes individual files from disk. Streaming-first: never reads an entire
 * file into a single buffer, so arbitrarily large files are handled safely.
 */
export interface FileHasher {
	/**
	 * Hash a single file. Returns a {@link FileHashResult} on success.
	 * Throws on unreadable files (the caller decides how to handle errors).
	 */
	hashFile(absolutePath: string, relativePath: FilePath): Promise<FileHashResult>
}

/* ------------------------------------------------------------------ *
 * Directory / tree hashing
 * ------------------------------------------------------------------ */

/**
 * The deterministic fingerprint of a directory subtree.
 */
export interface DirectoryHashResult {
	/** Path relative to the project root (POSIX, no leading `./`). */
	readonly relativePath: FilePath
	/**
	 * Fingerprint derived by combining the hashes of all descendant files in
	 * stable (sorted) order. An empty directory has a well-defined hash.
	 */
	readonly hash: ContentHash
	/** Total number of files in the subtree. */
	readonly fileCount: number
	/** Total size in bytes of all files in the subtree. */
	readonly totalSizeBytes: number
}

/**
 * The complete project fingerprint — a single hash that summarises the
 * entire traversed file tree.
 *
 * The fingerprint changes if and only if:
 *  - Any file's content changes.
 *  - Any file is added or removed.
 *  - Any file is renamed (which changes the sorted order of path+hash pairs).
 */
export interface ProjectFingerprint {
	/** The root-level fingerprint of the entire project. */
	readonly hash: ContentHash
	/** Total number of files hashed. */
	readonly fileCount: number
	/** Total bytes across all files. */
	readonly totalSizeBytes: number
	/** ISO 8601 timestamp of when the fingerprint was computed. */
	readonly computedAt: string
}

/* ------------------------------------------------------------------ *
 * Hash cache
 * ------------------------------------------------------------------ */

/**
 * A single cached file hash record, persisted between scans.
 *
 * The cache is invalidated per-file when `mtimeMs` changes. On a cache hit
 * the persisted `hash` is reused without re-reading the file.
 */
export interface CachedFileHash {
	/** SHA-256 digest of the file's bytes. */
	readonly hash: ContentHash
	/** File size at the time of hashing (secondary validation signal). */
	readonly sizeBytes: number
	/**
	 * Last-modified time in milliseconds. The cache entry is considered stale
	 * when this differs from the current `stat().mtimeMs`.
	 */
	readonly mtimeMs: number
}

/**
 * The shape of the on-disk hash cache JSON file.
 *
 * Keyed by POSIX relative file path. The cache is a plain, human-readable
 * JSON document so it can be inspected and deleted trivially.
 */
export interface HashCacheStore {
	/** Schema version, used for forward-compatible migrations. */
	readonly version: 1
	/**
	 * Map from relative POSIX path (string) to cached hash record.
	 * Stored as an object (not a `Map`) for JSON serialisability.
	 */
	readonly entries: Readonly<Record<string, CachedFileHash>>
}

/**
 * The in-memory, read-write hash cache. Provides fast mtime-gated lookups
 * and accumulates new entries until `flush()` is called.
 */
export interface HashCache {
	/**
	 * Look up a cached hash by relative path.
	 *
	 * Returns the cached {@link CachedFileHash} if present AND `mtimeMs`
	 * matches, signalling the file has not changed since the last scan.
	 * Returns `undefined` when the entry is absent or stale.
	 */
	get(relativePath: FilePath, currentMtimeMs: number): CachedFileHash | undefined

	/**
	 * Store a new or updated hash record. The entry is held in memory
	 * and written to disk only when `flush()` is called.
	 */
	set(relativePath: FilePath, entry: CachedFileHash): void

	/**
	 * Remove a path from the cache. Used when a file is deleted between scans.
	 */
	delete(relativePath: FilePath): void

	/**
	 * Persist the current in-memory state to disk atomically.
	 * Returns a resolved promise when the write completes.
	 */
	flush(): Promise<void>

	/**
	 * Discard entries whose paths are NOT present in the given set. Used to
	 * prune stale entries for files that have been removed from the project.
	 */
	prune(activePaths: ReadonlySet<FilePath>): void

	/** The number of entries currently held in memory. */
	readonly size: number

	/**
	 * Return a read-only snapshot of all entries currently in memory.
	 * Used by the engine to reconstruct the previous scan's hash state
	 * before any mutations occur.
	 */
	snapshotEntries(): ReadonlyMap<FilePath, CachedFileHash>
}

/* ------------------------------------------------------------------ *
 * Change detection
 * ------------------------------------------------------------------ */

/**
 * A snapshot of all file hashes at a point in time.
 * Maps POSIX relative path → SHA-256 hash.
 */
export type HashSnapshot = ReadonlyMap<FilePath, ContentHash>

/**
 * The result of comparing two {@link HashSnapshot}s.
 */
export interface HashDiff {
	/** Files present in `next` but not in `prev`. */
	readonly added: readonly FilePath[]
	/** Files present in both but with differing hashes. */
	readonly modified: readonly FilePath[]
	/** Files present in `prev` but not in `next`. */
	readonly removed: readonly FilePath[]
	/** Files present in both with identical hashes. */
	readonly unchanged: readonly FilePath[]
}

/* ------------------------------------------------------------------ *
 * Incremental hash engine (integration with traversal)
 * ------------------------------------------------------------------ */

/**
 * Progress callback invoked after each file is hashed.
 * Useful for displaying progress bars or streaming early results.
 */
export type HashProgressCallback = (result: FileHashResult, index: number, total: number) => void

/**
 * Options for the full / incremental project hashing run.
 */
export interface HashRunOptions {
	/** Absolute path to the project root. */
	readonly projectRoot: string

	/**
	 * The ordered list of file paths (relative to root, POSIX) to hash.
	 * Typically produced by the traversal stage.
	 */
	readonly filePaths: readonly FilePath[]

	/**
	 * The hash cache to consult for mtime-gated fast paths.
	 * When `undefined`, all files are hashed from scratch.
	 */
	readonly cache?: HashCache

	/**
	 * Maximum number of files to hash concurrently. Defaults to `8`.
	 * Higher values increase throughput on fast SSDs; tune for the target
	 * machine. Values > 64 rarely help and increase memory pressure.
	 */
	readonly concurrency?: number

	/**
	 * Optional progress callback. Called after each file completes.
	 */
	readonly onProgress?: HashProgressCallback

	/**
	 * Chunk size in bytes for streaming file reads. Defaults to 64 KiB.
	 */
	readonly chunkSizeBytes?: number
}

/**
 * The result of a full or incremental hash run over a project's file tree.
 */
export interface HashRunResult {
	/**
	 * Hash of every hashed file, keyed by relative POSIX path.
	 * This is the current {@link HashSnapshot} — the authoritative source for
	 * change detection.
	 */
	readonly snapshot: HashSnapshot

	/**
	 * Flat list of all per-file results, in the same order as the input
	 * `filePaths`.
	 */
	readonly files: readonly FileHashResult[]

	/**
	 * The project-level fingerprint computed from the sorted snapshot.
	 */
	readonly fingerprint: ProjectFingerprint

	/**
	 * Change set relative to the previous snapshot supplied via the cache.
	 * When no cache was provided, all files are reported as `added`.
	 */
	readonly changeSet: ChangeSet

	/** Non-fatal issues encountered during hashing (e.g. unreadable files). */
	readonly diagnostics: readonly ScannerDiagnostic[]

	/** Number of files served from cache (mtime hit — no re-read). */
	readonly cacheHits: number

	/** Number of files that required a full content read. */
	readonly cacheMisses: number
}
