/**
 * @devos/scanner — Streaming file hasher
 *
 * Hashes individual files from disk using a streaming `createReadStream`
 * pipeline so that arbitrarily large files never need to be fully buffered in
 * memory. For each file the hasher:
 *
 *  1. Opens a read stream with a configurable chunk size (default 64 KiB).
 *  2. Feeds each chunk through a fresh SHA-256 `Hash` context.
 *  3. Calls `stat()` to capture `mtimeMs` and `size` (either before or after
 *     reading — we use a single `stat` call after the stream completes so the
 *     stat and the content are coherent; if the file changes mid-read, the
 *     hash will simply not match the new mtime on the next scan cycle).
 *  4. Returns a {@link FileHashResult} with the digest, size, and mtime.
 *
 * Symlinks to files are followed transparently by `createReadStream()` and
 * `stat()` (both dereference by default), which is the desired behaviour —
 * we hash the target content, not the symlink metadata.
 *
 * Error handling:
 *  - Any I/O error (ENOENT, EACCES, EPERM, …) is re-thrown to the caller,
 *    who wraps it in a diagnostic and continues with remaining files.
 */

import { open } from "node:fs/promises"
import { stat } from "node:fs/promises"

import { createHashStream } from "./sha256.js"
import type { FileHashOptions, FileHashResult, FileHasher } from "./types.js"
import type { FilePath } from "../types.js"

/* ------------------------------------------------------------------ *
 * Constants
 * ------------------------------------------------------------------ */

/** Default streaming chunk size: 64 KiB — a good balance between syscall
 *  overhead and memory usage on most hardware. */
const DEFAULT_CHUNK_BYTES = 64 * 1024 // 64 KiB

/* ------------------------------------------------------------------ *
 * Core streaming hash
 * ------------------------------------------------------------------ */

/**
 * Stream-hash a file at the given absolute path and return a fully populated
 * {@link FileHashResult}. Never buffers the entire file in memory.
 *
 * @param absolutePath - POSIX-normalised absolute path to the file.
 * @param relativePath - POSIX relative path (used only in the result record).
 * @param chunkSizeBytes - Number of bytes to read per chunk.
 */
export async function streamHashFile(
	absolutePath: string,
	relativePath: FilePath,
	chunkSizeBytes: number = DEFAULT_CHUNK_BYTES,
): Promise<FileHashResult> {
	const h = createHashStream()

	// Open the file with O_RDONLY (the default) and stream through it.
	// We use the low-level `open` + `read` loop rather than `createReadStream`
	// because `createReadStream` is a stream-based API that requires piping,
	// while the async iterator / read-loop is simpler, testable, and keeps us
	// in async/await style without mixing stream and Promise paradigms.
	const fh = await open(absolutePath, "r")

	try {
		const buf = Buffer.allocUnsafe(chunkSizeBytes)
		let totalRead = 0

		while (true) {
			const { bytesRead } = await fh.read(buf, 0, chunkSizeBytes, null)
			if (bytesRead === 0) break
			h.update(buf.subarray(0, bytesRead))
			totalRead += bytesRead
		}

		// Capture mtime and size after a successful read. We use `stat` (not
		// `fstat`) via the original path so that symlinks are dereferenced
		// consistently with how the rest of the scanner treats them.
		const fileStat = await stat(absolutePath)

		return {
			relativePath,
			absolutePath,
			hash: h.digest("hex") as import("../types.js").ContentHash,
			sizeBytes: totalRead,
			mtimeMs: fileStat.mtimeMs,
		}
	} finally {
		await fh.close()
	}
}

/* ------------------------------------------------------------------ *
 * FileHasher factory
 * ------------------------------------------------------------------ */

/**
 * Create a {@link FileHasher} configured with the given options.
 *
 * The returned `FileHasher` is stateless — all state lives on the stack
 * during each `hashFile` call. It is safe to share across concurrent
 * `hashFile` invocations.
 */
export function createFileHasher(options: FileHashOptions = {}): FileHasher {
	const chunkSizeBytes = options.chunkSizeBytes ?? DEFAULT_CHUNK_BYTES

	return {
		async hashFile(absolutePath: string, relativePath: FilePath): Promise<FileHashResult> {
			return streamHashFile(absolutePath, relativePath, chunkSizeBytes)
		},
	}
}
