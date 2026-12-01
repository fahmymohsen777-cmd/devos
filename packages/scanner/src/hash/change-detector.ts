/**
 * @devos/scanner — Pure change detection
 *
 * A stateless, side-effect-free function that compares two `HashSnapshot`
 * values (maps of relative path → SHA-256 hash) and classifies every path
 * into one of four categories: added, modified, removed, or unchanged.
 *
 * This function is the canonical implementation of the `ChangeSet` contract
 * defined in `types.ts`. It is intentionally kept pure so it can be unit-
 * tested without any filesystem access.
 *
 * ## Algorithm
 *
 *  1. Iterate all paths in `next` (the current scan):
 *     - If the path is missing from `prev`, it is **added**.
 *     - If present and hashes differ, it is **modified**.
 *     - If present and hashes match, it is **unchanged**.
 *  2. Iterate all paths in `prev` (the previous scan):
 *     - If the path is missing from `next`, it is **removed**.
 *
 * O(n + m) time and O(n + m) space where n = |prev| and m = |next|.
 *
 * ## Stability
 *
 * When no previous snapshot exists, every path in `next` is classified as
 * **added** (pass an empty map as `prev`).
 *
 * Output arrays are sorted lexicographically for determinism.
 */

import type { ChangeSet, FilePath } from "../types.js"
import type { HashDiff, HashSnapshot } from "./types.js"

/**
 * Compare two hash snapshots and return a {@link HashDiff} — a pure
 * classification of every observed path.
 *
 * @param prev - The snapshot from the previous scan (or an empty map for
 *   the first scan).
 * @param next - The snapshot from the current scan.
 */
export function diffSnapshots(prev: HashSnapshot, next: HashSnapshot): HashDiff {
	const added: FilePath[] = []
	const modified: FilePath[] = []
	const unchanged: FilePath[] = []
	const removed: FilePath[] = []

	// Pass 1: examine every path in the current (next) snapshot.
	for (const [path, hash] of next) {
		const prevHash = prev.get(path)
		if (prevHash === undefined) {
			added.push(path)
		} else if (prevHash !== hash) {
			modified.push(path)
		} else {
			unchanged.push(path)
		}
	}

	// Pass 2: find paths that existed before but are gone now.
	for (const path of prev.keys()) {
		if (!next.has(path)) {
			removed.push(path)
		}
	}

	// Sort all output arrays for determinism.
	added.sort()
	modified.sort()
	unchanged.sort()
	removed.sort()

	return { added, modified, removed, unchanged }
}

/**
 * Convert a {@link HashDiff} to the pipeline's {@link ChangeSet} type.
 *
 * The two types are structurally compatible; this function exists to satisfy
 * the typed boundary between the hash stage and the scanner result.
 */
export function toChangeSet(diff: HashDiff): ChangeSet {
	return {
		added: diff.added,
		modified: diff.modified,
		removed: diff.removed,
		unchanged: diff.unchanged,
	}
}

/**
 * Build a {@link HashSnapshot} from a flat array of `(path, hash)` pairs.
 * Convenience factory used in tests and by the incremental engine.
 */
export function buildSnapshot(
	entries: ReadonlyArray<readonly [FilePath, import("../types.js").ContentHash]>,
): HashSnapshot {
	return new Map(entries)
}
