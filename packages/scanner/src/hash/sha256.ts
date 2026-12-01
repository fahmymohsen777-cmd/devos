/**
 * @devos/scanner — SHA-256 primitive
 *
 * The foundational hashing primitive for the entire hash engine. Every hash
 * produced by the scanner is a lowercase hex-encoded SHA-256 digest, branded
 * as `ContentHash` for compile-time safety. This module exposes:
 *
 *  - `hashBytes(data)`   — hash an in-memory `Uint8Array`
 *  - `hashString(text)`  — hash a UTF-8 string without an intermediate buffer
 *  - `combine(hashes)`   — deterministically compose a list of child hashes
 *                          into a single parent fingerprint
 *  - `createHashStream() → Hash` — return a raw `node:crypto` Hash object for
 *                          streaming update / digest cycles
 *
 * Implementation notes:
 *  - Uses `node:crypto` exclusively; no third-party dependencies.
 *  - `combine()` is order-sensitive by design. The caller must sort inputs
 *    when order-independence is desired (the tree hasher does this).
 *  - All outputs are lowercase hex, never base64, to remain human-readable
 *    and comparison-safe across all platforms.
 */

import { createHash } from "node:crypto"
import type { Hash } from "node:crypto"

import type { ContentHash } from "../types.js"
import type { Hasher } from "./types.js"

/* ------------------------------------------------------------------ *
 * Internal helpers
 * ------------------------------------------------------------------ */

/** The hash algorithm used across the entire scanner. Changing this is a
 *  breaking change that invalidates all existing caches. */
const ALGORITHM = "sha256" as const

/** Separator injected between child hashes during `combine()` to prevent
 *  collisions between `["ab", "c"]` and `["a", "bc"]`. */
const COMBINE_SEPARATOR = "\x00" as const

/* ------------------------------------------------------------------ *
 * Low-level primitives (exported for test access)
 * ------------------------------------------------------------------ */

/**
 * Create a raw `node:crypto` `Hash` object in update/digest mode.
 * The caller drives the streaming lifecycle directly.
 *
 * Preferred by the streaming file hasher which feeds chunks without
 * accumulating the whole file in memory first.
 */
export function createHashStream(): Hash {
	return createHash(ALGORITHM)
}

/**
 * Compute the SHA-256 digest of `data` and return it as a lowercase hex
 * `ContentHash`. O(n) in the byte length of `data`.
 */
export function hashBytes(data: Uint8Array): ContentHash {
	return createHash(ALGORITHM).update(data).digest("hex") as ContentHash
}

/**
 * Compute the SHA-256 digest of a UTF-8 string and return it as a lowercase
 * hex `ContentHash`. Avoids the intermediate `Buffer.from(text)` allocation
 * by passing the encoding directly to the crypto `update()` call.
 */
export function hashString(text: string): ContentHash {
	return createHash(ALGORITHM).update(text, "utf8").digest("hex") as ContentHash
}

/**
 * Compose an ordered list of child `ContentHash` values into a single
 * deterministic parent fingerprint.
 *
 * Composition strategy:
 *  - Feed each hash hex string and a null-byte separator into a fresh SHA-256
 *    context. The separator prevents `combine(["ab","c"])` from equaling
 *    `combine(["a","bc"])`.
 *  - An empty list produces a well-defined hash of the empty string.
 *  - Order is preserved: `[a, b] ≠ [b, a]`. Callers that want an unordered
 *    fingerprint must sort before calling (the tree hasher does this).
 */
export function combine(hashes: readonly ContentHash[]): ContentHash {
	const h = createHash(ALGORITHM)
	for (const child of hashes) {
		h.update(child, "ascii") // hex strings are pure ASCII
		h.update(COMBINE_SEPARATOR, "ascii")
	}
	return h.digest("hex") as ContentHash
}

/* ------------------------------------------------------------------ *
 * Hasher factory
 * ------------------------------------------------------------------ */

/**
 * Create a {@link Hasher} — the high-level interface to the SHA-256 primitives.
 *
 * The returned object is stateless and safe to share across concurrent
 * operations. Creating multiple instances is fine but wasteful; prefer
 * a single shared instance per scanner run.
 */
export function createHasher(): Hasher {
	return {
		hashBytes,
		hashString,
		combine,
	}
}
