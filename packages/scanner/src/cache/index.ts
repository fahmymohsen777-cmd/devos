/**
 * @devos/scanner — Cache & change detection
 *
 * A derived, rebuildable cache keyed by content hash, plus the change detector
 * that reconciles current file state against the previous scan. The cache is
 * an accelerator, NEVER the system of record: it can always be discarded and
 * rebuilt deterministically.
 */

import type {
	ChangeSet,
	ContentHash,
	FilePath,
	FileRecord,
	ScanFacts,
} from "../types.js"

export interface CachedEntry {
	readonly hash: ContentHash
	readonly facts: Partial<ScanFacts>
}

export interface ScannerCache {
	/** Retrieve a validated cached entry by content hash, if present. */
	get(hash: ContentHash): CachedEntry | undefined
	/** Store a cleanly derived entry. */
	set(entry: CachedEntry): void
	/** Compute added/modified/removed/unchanged against the cached state. */
	diff(current: readonly FileRecord[]): ChangeSet
}

/** Factory for the scanner cache (in-memory; keyed by content hash). */
export function createScannerCache(_location: string): ScannerCache {
	const byHash = new Map<ContentHash, CachedEntry>()
	let lastSeen = new Map<FilePath, ContentHash>()
	return {
		get: (hash: ContentHash) => byHash.get(hash),
		set: (entry: CachedEntry) => {
			byHash.set(entry.hash, entry)
		},
		diff: (current: readonly FileRecord[]): ChangeSet => {
			const added: FilePath[] = []
			const modified: FilePath[] = []
			const unchanged: FilePath[] = []
			const now = new Map<FilePath, ContentHash>()
			for (const file of current) {
				now.set(file.path, file.hash)
				const before = lastSeen.get(file.path)
				if (before === undefined) added.push(file.path)
				else if (before !== file.hash) modified.push(file.path)
				else unchanged.push(file.path)
			}
			const removed: FilePath[] = []
			for (const p of lastSeen.keys()) {
				if (!now.has(p)) removed.push(p)
			}
			lastSeen = now
			return { added, modified, removed, unchanged }
		},
	}
}
