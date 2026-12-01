/**
 * @devos/scanner — Hash stage (pipeline stage 9)
 *
 * Content-based fingerprints that change if and only if meaningful content
 * changes. Deterministic and stable across runs and machines, composable (file
 * hashes roll up into directory/package/project fingerprints), and
 * collision-resistant. Underlies change detection and incremental scanning.
 *
 * ## Public surface
 *
 * ### Types
 *  - {@link Hasher}                — low-level SHA-256 primitive
 *  - {@link FileHashResult}        — per-file hash + stat record
 *  - {@link FileHashOptions}       — streaming options for the file hasher
 *  - {@link FileHasher}            — streaming file hasher interface
 *  - {@link DirectoryHashResult}   — subtree fingerprint
 *  - {@link ProjectFingerprint}    — whole-project fingerprint
 *  - {@link CachedFileHash}        — on-disk cache entry shape
 *  - {@link HashCacheStore}        — full on-disk cache document shape
 *  - {@link HashCache}             — in-memory cache interface
 *  - {@link HashSnapshot}          — Map<FilePath, ContentHash> at a point in time
 *  - {@link HashDiff}              — classified change output from diffSnapshots
 *  - {@link HashRunOptions}        — options for the full incremental engine run
 *  - {@link HashRunResult}         — output of the full incremental engine run
 *  - {@link HashProgressCallback}  — per-file progress notification
 *
 * ### Factories / primitives
 *  - {@link createHasher}          — create a stateless Hasher (SHA-256 primitives)
 *  - {@link createFileHasher}      — create a streaming file hasher
 *  - {@link loadHashCache}         — load (or create) a persistent mtime-gated cache
 *  - {@link createEmptyHashCache}  — create an in-memory-only cache (for tests)
 *  - {@link runHashEngine}         — run the full incremental hash engine
 *
 * ### Lower-level utilities (exposed for advanced use / tests)
 *  - {@link hashBytes}             — SHA-256 of a Uint8Array
 *  - {@link hashString}            — SHA-256 of a UTF-8 string
 *  - {@link combine}               — compose ordered child hashes into one
 *  - {@link createHashStream}      — raw crypto.Hash for streaming update/digest
 *  - {@link streamHashFile}        — stream-hash a single file (no caching)
 *  - {@link computeProjectFingerprint} — build project fingerprint from file results
 *  - {@link computeDirectoryHashes}    — build per-directory fingerprints
 *  - {@link computeSubtreeHash}        — hash a single directory subtree
 *  - {@link diffSnapshots}         — pure change detection on two snapshots
 *  - {@link toChangeSet}           — convert HashDiff to ChangeSet
 *  - {@link buildSnapshot}         — construct a HashSnapshot from pairs
 */

/* ------------------------------------------------------------------ *
 * Types
 * ------------------------------------------------------------------ */

export type {
	Hasher,
	FileHashResult,
	FileHashOptions,
	FileHasher,
	DirectoryHashResult,
	ProjectFingerprint,
	CachedFileHash,
	HashCacheStore,
	HashCache,
	HashSnapshot,
	HashDiff,
	HashRunOptions,
	HashRunResult,
	HashProgressCallback,
} from "./types.js"

/* ------------------------------------------------------------------ *
 * SHA-256 primitives
 * ------------------------------------------------------------------ */

export {
	createHasher,
	createHashStream,
	hashBytes,
	hashString,
	combine,
} from "./sha256.js"

/* ------------------------------------------------------------------ *
 * File hasher
 * ------------------------------------------------------------------ */

export { createFileHasher, streamHashFile } from "./file-hasher.js"

/* ------------------------------------------------------------------ *
 * Tree / directory hashing
 * ------------------------------------------------------------------ */

export {
	computeProjectFingerprint,
	computeDirectoryHashes,
	computeSubtreeHash,
} from "./tree-hasher.js"

/* ------------------------------------------------------------------ *
 * Change detection
 * ------------------------------------------------------------------ */

export { diffSnapshots, toChangeSet, buildSnapshot } from "./change-detector.js"

/* ------------------------------------------------------------------ *
 * Hash cache
 * ------------------------------------------------------------------ */

export { loadHashCache, createEmptyHashCache } from "./hash-cache.js"

/* ------------------------------------------------------------------ *
 * Incremental engine (primary entry point)
 * ------------------------------------------------------------------ */

export { runHashEngine } from "./engine.js"
