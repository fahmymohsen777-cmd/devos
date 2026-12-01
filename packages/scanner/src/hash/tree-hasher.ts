/**
 * @devos/scanner — Directory & project tree hashing
 *
 * Builds deterministic fingerprints for directory subtrees and the project as
 * a whole by composing per-file SHA-256 hashes.
 *
 * ## Composition strategy
 *
 * A directory hash is computed by:
 *  1. Collecting all (relativePath, hash) pairs for every file in the subtree.
 *  2. Sorting the pairs lexicographically by relative path.
 *  3. Feeding the sorted sequence of `"path\x00hash"` strings into a SHA-256
 *     context via `combine()`.
 *
 * This means the directory fingerprint changes if and only if:
 *  - Any file's content changes.
 *  - Any file is added or removed.
 *  - Any file is renamed (changing the sorted order).
 *
 * An empty directory has a well-defined, stable hash (hash of no entries).
 *
 * ## Path encoding
 *
 * Relative paths are always POSIX-normalised (forward slashes) regardless of
 * the host OS. This ensures fingerprints are identical on Windows, macOS, and
 * Linux for the same logical file tree.
 */

import { combine, hashString } from "./sha256.js"
import type {
	DirectoryHashResult,
	FileHashResult,
	ProjectFingerprint,
} from "./types.js"
import type { FilePath, ContentHash } from "../types.js"

/* ------------------------------------------------------------------ *
 * Directory hash
 * ------------------------------------------------------------------ */

/**
 * Compute a {@link DirectoryHashResult} for every unique directory prefix
 * present in the file results.
 *
 * Returns a `Map<FilePath, DirectoryHashResult>` keyed by the directory's
 * POSIX relative path (empty string `""` for the root).
 *
 * Performance: O(n log n) in the number of files due to the sort step.
 */
export function computeDirectoryHashes(
	files: readonly FileHashResult[],
): Map<FilePath, DirectoryHashResult> {
	// Group files by each ancestor directory prefix they belong to.
	// A file `a/b/c.ts` belongs to `""`, `"a"`, and `"a/b"`.
	const dirFiles = new Map<FilePath, FileHashResult[]>()

	// Ensure the root directory always has an entry.
	const root = "" as FilePath
	if (!dirFiles.has(root)) dirFiles.set(root, [])

	for (const file of files) {
		// Walk every ancestor prefix.
		const parts = file.relativePath.split("/")
		for (let depth = 1; depth < parts.length; depth++) {
			const prefix = parts.slice(0, depth).join("/") as FilePath
			if (!dirFiles.has(prefix)) dirFiles.set(prefix, [])
		}
		// The file itself belongs to the root (if it has no directory part)
		// or the immediate parent directory.
		if (parts.length === 1) {
			dirFiles.get(root)!.push(file)
		} else {
			const parentDir = parts.slice(0, -1).join("/") as FilePath
			dirFiles.get(parentDir)!.push(file)
		}
	}

	// Build directory hashes bottom-up.
	const results = new Map<FilePath, DirectoryHashResult>()

	for (const [dirPath, dirFileList] of dirFiles) {
		const hash = computeSubtreeHash(dirPath, files)
		const subtreeFiles = files.filter(
			(f) =>
				f.relativePath === dirPath ||
				f.relativePath.startsWith(dirPath === "" ? "" : `${dirPath}/`),
		)
		results.set(dirPath, {
			relativePath: dirPath,
			hash,
			fileCount: subtreeFiles.length,
			totalSizeBytes: subtreeFiles.reduce((sum, f) => sum + f.sizeBytes, 0),
		})
		// Suppress unused warning for dirFileList (it was used to populate dirFiles)
		void dirFileList
	}

	return results
}

/**
 * Compute the hash for a single directory subtree rooted at `dirPath`.
 *
 * A subtree hash encodes the relative paths AND hashes of all files it
 * contains, in sorted order, so any structural change (rename, add, remove)
 * is reflected in the fingerprint.
 */
export function computeSubtreeHash(
	dirPath: FilePath,
	allFiles: readonly FileHashResult[],
): ContentHash {
	const prefix = dirPath === "" ? "" : `${dirPath}/`

	// Collect all files in this subtree.
	const subtree = allFiles
		.filter((f) => f.relativePath === dirPath || f.relativePath.startsWith(prefix))
		.map((f) => ({ path: f.relativePath, hash: f.hash }))

	// Sort by path for determinism.
	subtree.sort((a, b) => a.path.localeCompare(b.path, "en", { sensitivity: "variant" }))

	// Build the composite hash: hash each "path\x00fileHash" pair, then combine.
	const pairHashes: ContentHash[] = subtree.map(({ path, hash }) =>
		hashString(`${path}\x00${hash}`),
	)

	return combine(pairHashes)
}

/* ------------------------------------------------------------------ *
 * Project fingerprint
 * ------------------------------------------------------------------ */

/**
 * Compute the project-level {@link ProjectFingerprint} from all file results.
 *
 * The fingerprint is the root subtree hash — i.e., the hash computed over
 * every file in the project in sorted order.
 */
export function computeProjectFingerprint(files: readonly FileHashResult[]): ProjectFingerprint {
	// Sort by relative path for determinism before hashing.
	const sorted = [...files].sort((a, b) =>
		a.relativePath.localeCompare(b.relativePath, "en", { sensitivity: "variant" }),
	)

	// Build path+hash pairs and combine.
	const pairHashes: ContentHash[] = sorted.map(({ relativePath, hash }) =>
		hashString(`${relativePath}\x00${hash}`),
	)
	const projectHash = combine(pairHashes)

	return {
		hash: projectHash,
		fileCount: files.length,
		totalSizeBytes: files.reduce((sum, f) => sum + f.sizeBytes, 0),
		computedAt: new Date().toISOString(),
	}
}
