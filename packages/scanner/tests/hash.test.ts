/**
 * @devos/scanner — Hash engine unit tests
 *
 * Uses Node.js built-in test runner (`node --test`) with tsx as ESM loader.
 * Run: npm run test:hash
 *
 * All filesystem-touching tests use real temporary directories that are
 * created fresh per test and cleaned up in afterEach.
 *
 * Test groups:
 *  1. SHA-256 primitives (hashBytes, hashString, combine, createHashStream)
 *  2. File hasher (streaming, large files, stat capture, error handling)
 *  3. Tree hasher (directory fingerprints, project fingerprint, determinism)
 *  4. Change detector (pure diffSnapshots function)
 *  5. Hash cache (mtime gating, CRUD, pruning, flush/load round-trip)
 *  6. Incremental engine (cache hits/misses, change set, concurrency, errors)
 */

import { test, describe, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"
import { mkdtemp, mkdir, writeFile, rm, utimes } from "node:fs/promises"
import path from "node:path"
import os from "node:os"

import {
	hashBytes,
	hashString,
	combine,
	createHashStream,
	createHasher,
	createFileHasher,
	streamHashFile,
	computeProjectFingerprint,
	computeDirectoryHashes,
	computeSubtreeHash,
	diffSnapshots,
	toChangeSet,
	buildSnapshot,
	loadHashCache,
	createEmptyHashCache,
	runHashEngine,
} from "../src/hash/index.js"
import type { FilePath, ContentHash } from "../src/types.js"

/* ------------------------------------------------------------------ *
 * Test utilities
 * ------------------------------------------------------------------ */

async function makeTmpDir(): Promise<string> {
	return mkdtemp(path.join(os.tmpdir(), "devos-hash-"))
}

async function writeTree(root: string, tree: Record<string, string>): Promise<void> {
	for (const [rel, content] of Object.entries(tree)) {
		const abs = path.join(root, rel)
		await mkdir(path.dirname(abs), { recursive: true })
		await writeFile(abs, content, "utf8")
	}
}

/** Brand a plain string as a FilePath for test convenience. */
function asPath(s: string): FilePath {
	return s as FilePath
}

/** Brand a ContentHash returned from hashString/hashBytes for test convenience. */
function asHash(h: string): ContentHash {
	return h as ContentHash
}

/* ------------------------------------------------------------------ *
 * 1. SHA-256 primitives
 * ------------------------------------------------------------------ */

describe("SHA-256 primitives", () => {
	test("hashBytes — same content produces same hash", () => {
		const data = Buffer.from("hello world")
		const h1 = hashBytes(data)
		const h2 = hashBytes(data)
		assert.equal(h1, h2)
	})

	test("hashBytes — different content produces different hash", () => {
		const h1 = hashBytes(Buffer.from("hello"))
		const h2 = hashBytes(Buffer.from("world"))
		assert.notEqual(h1, h2)
	})

	test("hashBytes — output is lowercase hex string of length 64", () => {
		const h = hashBytes(Buffer.from("test"))
		assert.equal(h.length, 64)
		assert.match(h, /^[0-9a-f]{64}$/)
	})

	test("hashBytes — known SHA-256 vector for empty input", () => {
		const h = hashBytes(new Uint8Array(0))
		// NIST FIPS 180-4 vector: SHA-256("") = e3b0c4...b855
		assert.equal(h, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855")
	})

	test("hashString — same string same hash", () => {
		assert.equal(hashString("abc"), hashString("abc"))
	})

	test("hashString — matches hashBytes for same UTF-8 content", () => {
		const text = "hello world"
		assert.equal(hashString(text), hashBytes(Buffer.from(text, "utf8")))
	})

	test("hashString — empty string has stable hash of length 64", () => {
		const h = hashString("")
		assert.equal(h.length, 64)
		assert.equal(h, hashString(""))
	})

	test("combine — empty list produces stable hash", () => {
		const h1 = combine([])
		const h2 = combine([])
		assert.equal(h1, h2)
		assert.equal(h1.length, 64)
	})

	test("combine — order matters: [a,b] ≠ [b,a]", () => {
		const a = asHash(hashString("foo"))
		const b = asHash(hashString("bar"))
		assert.notEqual(combine([a, b]), combine([b, a]))
	})

	test("combine — same inputs same output (determinism)", () => {
		const a = asHash(hashString("x"))
		const b = asHash(hashString("y"))
		assert.equal(combine([a, b]), combine([a, b]))
	})

	test("combine — prefix collision guard: ['ab','c'] ≠ ['a','bc']", () => {
		const ab = asHash(hashString("ab"))
		const c  = asHash(hashString("c"))
		const a  = asHash(hashString("a"))
		const bc = asHash(hashString("bc"))
		// The separator between children prevents these from colliding.
		assert.notEqual(combine([ab, c]), combine([a, bc]))
	})

	test("createHashStream — streaming update matches in-memory hash", () => {
		const data1 = Buffer.from("hello ")
		const data2 = Buffer.from("world")
		const combined = Buffer.concat([data1, data2])

		const stream = createHashStream()
		stream.update(data1)
		stream.update(data2)
		const streamResult = stream.digest("hex")

		const directResult = hashBytes(combined)
		assert.equal(streamResult, directResult)
	})

	test("createHasher — factory returns a working Hasher", () => {
		const hasher = createHasher()
		const h = hasher.hashBytes(Buffer.from("test content"))
		assert.equal(h.length, 64)
		assert.equal(h, hashBytes(Buffer.from("test content")))
	})

	test("Hasher.combine is order-sensitive", () => {
		const hasher = createHasher()
		const a = hasher.hashString("a")
		const b = hasher.hashString("b")
		assert.notEqual(hasher.combine([a, b]), hasher.combine([b, a]))
	})

	test("Hasher.hashString matches module-level hashString", () => {
		const hasher = createHasher()
		assert.equal(hasher.hashString("devos"), hashString("devos"))
	})
})

/* ------------------------------------------------------------------ *
 * 2. File hasher
 * ------------------------------------------------------------------ */

describe("file hasher", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("hashFile — returns correct hash matching in-memory hash of content", async () => {
		const content = "hello, devos!"
		await writeFile(path.join(root, "f.ts"), content, "utf8")
		const hasher = createFileHasher()
		const result = await hasher.hashFile(path.join(root, "f.ts"), asPath("f.ts"))
		const expected = hashBytes(Buffer.from(content, "utf8"))
		assert.equal(result.hash, expected)
	})

	test("hashFile — sizeBytes matches actual content length in bytes", async () => {
		const content = "abcdef"
		await writeFile(path.join(root, "s.txt"), content, "utf8")
		const hasher = createFileHasher()
		const result = await hasher.hashFile(path.join(root, "s.txt"), asPath("s.txt"))
		assert.equal(result.sizeBytes, Buffer.byteLength(content, "utf8"))
	})

	test("hashFile — mtimeMs is a positive number", async () => {
		await writeFile(path.join(root, "m.ts"), "data")
		const hasher = createFileHasher()
		const result = await hasher.hashFile(path.join(root, "m.ts"), asPath("m.ts"))
		assert.ok(result.mtimeMs > 0)
	})

	test("hashFile — empty file has the SHA-256 of empty byte sequence", async () => {
		await writeFile(path.join(root, "empty.ts"), "")
		const hasher = createFileHasher()
		const result = await hasher.hashFile(path.join(root, "empty.ts"), asPath("empty.ts"))
		assert.equal(result.hash, hashBytes(new Uint8Array(0)))
		assert.equal(result.sizeBytes, 0)
	})

	test("hashFile — relativePath and absolutePath are preserved in result", async () => {
		await writeFile(path.join(root, "r.ts"), "r")
		const abs = path.join(root, "r.ts").split(path.sep).join("/")
		const hasher = createFileHasher()
		const result = await hasher.hashFile(abs, asPath("r.ts"))
		assert.equal(result.relativePath, "r.ts")
		assert.equal(result.absolutePath, abs)
	})

	test("hashFile — different content produces different hash", async () => {
		await writeFile(path.join(root, "a.ts"), "content a")
		await writeFile(path.join(root, "b.ts"), "content b")
		const hasher = createFileHasher()
		const ra = await hasher.hashFile(path.join(root, "a.ts"), asPath("a.ts"))
		const rb = await hasher.hashFile(path.join(root, "b.ts"), asPath("b.ts"))
		assert.notEqual(ra.hash, rb.hash)
	})

	test("hashFile — throws ENOENT on non-existent file", async () => {
		const hasher = createFileHasher()
		await assert.rejects(
			() => hasher.hashFile(path.join(root, "ghost.ts"), asPath("ghost.ts")),
			/ENOENT/,
		)
	})

	test("streamHashFile — custom chunk size produces same hash (multi-chunk)", async () => {
		// 200 KiB forces multiple chunks at any reasonable chunk size.
		const data = Buffer.alloc(200 * 1024, 0x42)
		await writeFile(path.join(root, "large.bin"), data)
		const abs = path.join(root, "large.bin")
		const r1 = await streamHashFile(abs, asPath("large.bin"), 64 * 1024)
		const r2 = await streamHashFile(abs, asPath("large.bin"), 4 * 1024)
		const r3 = await streamHashFile(abs, asPath("large.bin"), 1)
		assert.equal(r1.hash, r2.hash)
		assert.equal(r1.hash, r3.hash)
	})

	test("streamHashFile — matches hashBytes for small file", async () => {
		const content = "small file content"
		await writeFile(path.join(root, "sm.ts"), content)
		const result = await streamHashFile(path.join(root, "sm.ts"), asPath("sm.ts"))
		assert.equal(result.hash, hashBytes(Buffer.from(content, "utf8")))
	})
})

/* ------------------------------------------------------------------ *
 * 3. Tree hasher
 * ------------------------------------------------------------------ */

describe("tree hasher", () => {
	test("computeProjectFingerprint — empty file list has stable hash", () => {
		const fp1 = computeProjectFingerprint([])
		const fp2 = computeProjectFingerprint([])
		assert.equal(fp1.hash, fp2.hash)
		assert.equal(fp1.fileCount, 0)
		assert.equal(fp1.totalSizeBytes, 0)
	})

	test("computeProjectFingerprint — deterministic across multiple calls", () => {
		const files = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 1000 },
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 2, mtimeMs: 2000 },
		]
		const f1 = computeProjectFingerprint(files)
		const f2 = computeProjectFingerprint(files)
		assert.equal(f1.hash, f2.hash)
	})

	test("computeProjectFingerprint — input order does not affect result (sorted internally)", () => {
		const files1 = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 2, mtimeMs: 0 },
		]
		const files2 = [
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 2, mtimeMs: 0 },
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
		]
		assert.equal(computeProjectFingerprint(files1).hash, computeProjectFingerprint(files2).hash)
	})

	test("computeProjectFingerprint — changing one file changes the fingerprint", () => {
		const base = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 2, mtimeMs: 0 },
		]
		const modified = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a-changed")), sizeBytes: 9, mtimeMs: 0 },
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 2, mtimeMs: 0 },
		]
		assert.notEqual(computeProjectFingerprint(base).hash, computeProjectFingerprint(modified).hash)
	})

	test("computeProjectFingerprint — adding a file changes the fingerprint", () => {
		const before = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
		]
		const after = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 1, mtimeMs: 0 },
		]
		assert.notEqual(computeProjectFingerprint(before).hash, computeProjectFingerprint(after).hash)
	})

	test("computeProjectFingerprint — renaming a file changes the fingerprint", () => {
		const before = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("x")), sizeBytes: 1, mtimeMs: 0 },
		]
		const after = [
			{ relativePath: asPath("renamed.ts"), absolutePath: "/r/renamed.ts", hash: asHash(hashString("x")), sizeBytes: 1, mtimeMs: 0 },
		]
		assert.notEqual(computeProjectFingerprint(before).hash, computeProjectFingerprint(after).hash)
	})

	test("computeProjectFingerprint — fileCount and totalSizeBytes are correct", () => {
		const files = [
			{ relativePath: asPath("a.ts"), absolutePath: "/r/a.ts", hash: asHash(hashString("a")), sizeBytes: 10, mtimeMs: 0 },
			{ relativePath: asPath("b.ts"), absolutePath: "/r/b.ts", hash: asHash(hashString("b")), sizeBytes: 20, mtimeMs: 0 },
		]
		const result = computeProjectFingerprint(files)
		assert.equal(result.fileCount, 2)
		assert.equal(result.totalSizeBytes, 30)
	})

	test("computeProjectFingerprint — computedAt is a valid ISO 8601 timestamp", () => {
		const result = computeProjectFingerprint([])
		assert.ok(!isNaN(Date.parse(result.computedAt)))
	})

	test("computeSubtreeHash — empty subtree has stable hash", () => {
		const h1 = computeSubtreeHash(asPath(""), [])
		const h2 = computeSubtreeHash(asPath(""), [])
		assert.equal(h1, h2)
	})

	test("computeSubtreeHash — content change in subtree changes the hash", () => {
		const base = [
			{ relativePath: asPath("src/a.ts"), absolutePath: "", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
		]
		const changed = [
			{ relativePath: asPath("src/a.ts"), absolutePath: "", hash: asHash(hashString("a-changed")), sizeBytes: 9, mtimeMs: 0 },
		]
		assert.notEqual(
			computeSubtreeHash(asPath("src"), base),
			computeSubtreeHash(asPath("src"), changed),
		)
	})

	test("computeDirectoryHashes — root entry is always present", () => {
		const files = [
			{ relativePath: asPath("a.ts"), absolutePath: "", hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 },
		]
		const dirs = computeDirectoryHashes(files)
		assert.ok(dirs.has(asPath("")))
	})

	test("computeDirectoryHashes — nested subdirectory entries are present", () => {
		const files = [
			{ relativePath: asPath("src/index.ts"),    absolutePath: "", hash: asHash(hashString("x")), sizeBytes: 1, mtimeMs: 0 },
			{ relativePath: asPath("src/lib/util.ts"), absolutePath: "", hash: asHash(hashString("y")), sizeBytes: 1, mtimeMs: 0 },
		]
		const dirs = computeDirectoryHashes(files)
		assert.ok(dirs.has(asPath("src")))
		assert.ok(dirs.has(asPath("src/lib")))
	})
})

/* ------------------------------------------------------------------ *
 * 4. Change detector
 * ------------------------------------------------------------------ */

describe("change detector", () => {
	test("diffSnapshots — empty prev and next → no changes", () => {
		const diff = diffSnapshots(new Map(), new Map())
		assert.equal(diff.added.length, 0)
		assert.equal(diff.modified.length, 0)
		assert.equal(diff.removed.length, 0)
		assert.equal(diff.unchanged.length, 0)
	})

	test("diffSnapshots — all files new → all added", () => {
		const prev = new Map<FilePath, ContentHash>()
		const next = new Map<FilePath, ContentHash>([
			[asPath("a.ts"), asHash(hashString("a"))],
			[asPath("b.ts"), asHash(hashString("b"))],
		])
		const diff = diffSnapshots(prev, next)
		assert.deepEqual(diff.added.sort(), ["a.ts", "b.ts"])
		assert.equal(diff.removed.length, 0)
	})

	test("diffSnapshots — same snapshot → all unchanged", () => {
		const snap = new Map<FilePath, ContentHash>([
			[asPath("a.ts"), asHash(hashString("a"))],
		])
		const diff = diffSnapshots(snap, snap)
		assert.equal(diff.unchanged.length, 1)
		assert.equal(diff.modified.length, 0)
		assert.equal(diff.added.length, 0)
		assert.equal(diff.removed.length, 0)
	})

	test("diffSnapshots — changed content → modified", () => {
		const prev = new Map<FilePath, ContentHash>([[asPath("a.ts"), asHash(hashString("before"))]])
		const next = new Map<FilePath, ContentHash>([[asPath("a.ts"), asHash(hashString("after"))]])
		const diff = diffSnapshots(prev, next)
		assert.deepEqual(diff.modified, ["a.ts"])
		assert.equal(diff.added.length, 0)
		assert.equal(diff.removed.length, 0)
		assert.equal(diff.unchanged.length, 0)
	})

	test("diffSnapshots — file removed → reported as removed", () => {
		const prev = new Map<FilePath, ContentHash>([[asPath("gone.ts"), asHash(hashString("x"))]])
		const next = new Map<FilePath, ContentHash>()
		const diff = diffSnapshots(prev, next)
		assert.deepEqual(diff.removed, ["gone.ts"])
		assert.equal(diff.added.length, 0)
	})

	test("diffSnapshots — mixed scenario (all four categories)", () => {
		const prev = new Map<FilePath, ContentHash>([
			[asPath("unchanged.ts"), asHash(hashString("same"))],
			[asPath("modified.ts"),  asHash(hashString("old"))],
			[asPath("deleted.ts"),   asHash(hashString("d"))],
		])
		const next = new Map<FilePath, ContentHash>([
			[asPath("unchanged.ts"), asHash(hashString("same"))],
			[asPath("modified.ts"),  asHash(hashString("new"))],
			[asPath("added.ts"),     asHash(hashString("a"))],
		])
		const diff = diffSnapshots(prev, next)
		assert.deepEqual(diff.unchanged, ["unchanged.ts"])
		assert.deepEqual(diff.modified,  ["modified.ts"])
		assert.deepEqual(diff.removed,   ["deleted.ts"])
		assert.deepEqual(diff.added,     ["added.ts"])
	})

	test("diffSnapshots — output arrays are sorted lexicographically", () => {
		const prev = new Map<FilePath, ContentHash>()
		const next = new Map<FilePath, ContentHash>([
			[asPath("z.ts"), asHash(hashString("z"))],
			[asPath("a.ts"), asHash(hashString("a"))],
			[asPath("m.ts"), asHash(hashString("m"))],
		])
		const diff = diffSnapshots(prev, next)
		assert.deepEqual(diff.added, ["a.ts", "m.ts", "z.ts"])
	})

	test("toChangeSet — preserves all four fields from HashDiff", () => {
		const diff = {
			added:     [asPath("a")],
			modified:  [asPath("b")],
			removed:   [asPath("c")],
			unchanged: [asPath("d")],
		}
		const cs = toChangeSet(diff)
		assert.deepEqual(cs.added,     diff.added)
		assert.deepEqual(cs.modified,  diff.modified)
		assert.deepEqual(cs.removed,   diff.removed)
		assert.deepEqual(cs.unchanged, diff.unchanged)
	})

	test("buildSnapshot — creates a ReadonlyMap from entry pairs", () => {
		const snap = buildSnapshot([
			[asPath("a.ts"), asHash(hashString("a"))],
			[asPath("b.ts"), asHash(hashString("b"))],
		])
		assert.equal(snap.size, 2)
		assert.equal(snap.get(asPath("a.ts")), hashString("a"))
	})
})

/* ------------------------------------------------------------------ *
 * 5. Hash cache
 * ------------------------------------------------------------------ */

describe("hash cache", () => {
	let cacheDir: string

	beforeEach(async () => {
		cacheDir = await makeTmpDir()
	})

	afterEach(async () => {
		await rm(cacheDir, { recursive: true, force: true })
	})

	test("createEmptyHashCache — starts with size 0", () => {
		const cache = createEmptyHashCache(cacheDir)
		assert.equal(cache.size, 0)
	})

	test("get — cache miss returns undefined for unknown path", () => {
		const cache = createEmptyHashCache(cacheDir)
		assert.equal(cache.get(asPath("a.ts"), 1000), undefined)
	})

	test("set + get — cache hit returns entry when mtime matches exactly", () => {
		const cache = createEmptyHashCache(cacheDir)
		const entry = { hash: asHash(hashString("content")), sizeBytes: 7, mtimeMs: 1000 }
		cache.set(asPath("a.ts"), entry)
		const result = cache.get(asPath("a.ts"), 1000)
		assert.ok(result !== undefined)
		assert.equal(result.hash, entry.hash)
		assert.equal(result.sizeBytes, entry.sizeBytes)
	})

	test("set + get — stale mtime (beyond tolerance) returns undefined", () => {
		const cache = createEmptyHashCache(cacheDir)
		cache.set(asPath("a.ts"), { hash: asHash(hashString("c")), sizeBytes: 1, mtimeMs: 1000 })
		assert.equal(cache.get(asPath("a.ts"), 5000), undefined)
	})

	test("set + get — mtime tolerance of exactly 1 ms", () => {
		const cache = createEmptyHashCache(cacheDir)
		cache.set(asPath("t.ts"), { hash: asHash(hashString("x")), sizeBytes: 1, mtimeMs: 1000 })
		// |1001 - 1000| = 1 → within tolerance → hit
		assert.ok(cache.get(asPath("t.ts"), 1001) !== undefined)
		// |1002 - 1000| = 2 → outside tolerance → miss
		assert.equal(cache.get(asPath("t.ts"), 1002), undefined)
	})

	test("delete — removes the entry and decrements size", () => {
		const cache = createEmptyHashCache(cacheDir)
		cache.set(asPath("x.ts"), { hash: asHash(hashString("v")), sizeBytes: 1, mtimeMs: 0 })
		assert.equal(cache.size, 1)
		cache.delete(asPath("x.ts"))
		assert.equal(cache.size, 0)
		assert.equal(cache.get(asPath("x.ts"), 0), undefined)
	})

	test("prune — removes paths not in the active set", () => {
		const cache = createEmptyHashCache(cacheDir)
		cache.set(asPath("keep.ts"),   { hash: asHash(hashString("k")), sizeBytes: 1, mtimeMs: 0 })
		cache.set(asPath("remove.ts"), { hash: asHash(hashString("r")), sizeBytes: 1, mtimeMs: 0 })
		cache.prune(new Set([asPath("keep.ts")]))
		assert.equal(cache.size, 1)
		assert.ok(cache.get(asPath("keep.ts"), 0) !== undefined)
		assert.equal(cache.get(asPath("remove.ts"), 0), undefined)
	})

	test("flush + loadHashCache — round-trips entries through disk", async () => {
		const cache = createEmptyHashCache(cacheDir)
		const entry = {
			hash: asHash(hashString("persisted")),
			sizeBytes: 9,
			mtimeMs: 12345,
		}
		cache.set(asPath("persisted.ts"), entry)
		await cache.flush()

		const reloaded = await loadHashCache(cacheDir)
		const hit = reloaded.get(asPath("persisted.ts"), 12345)
		assert.ok(hit !== undefined)
		assert.equal(hit.hash, entry.hash)
		assert.equal(hit.sizeBytes, entry.sizeBytes)
		assert.equal(hit.mtimeMs, entry.mtimeMs)
	})

	test("loadHashCache — returns empty cache when file is missing", async () => {
		const fresh = await loadHashCache(path.join(cacheDir, "nonexistent"))
		assert.equal(fresh.size, 0)
	})

	test("flush — idempotent: second flush on clean state is a no-op", async () => {
		const cache = createEmptyHashCache(cacheDir)
		cache.set(asPath("f.ts"), { hash: asHash(hashString("v")), sizeBytes: 1, mtimeMs: 0 })
		await cache.flush()
		await assert.doesNotReject(() => cache.flush())
	})

	test("snapshotEntries — returns a ReadonlyMap of all current entries", () => {
		const cache = createEmptyHashCache(cacheDir)
		cache.set(asPath("a.ts"), { hash: asHash(hashString("a")), sizeBytes: 1, mtimeMs: 0 })
		cache.set(asPath("b.ts"), { hash: asHash(hashString("b")), sizeBytes: 2, mtimeMs: 0 })
		const snap = cache.snapshotEntries()
		assert.equal(snap.size, 2)
		assert.ok(snap.has(asPath("a.ts")))
		assert.ok(snap.has(asPath("b.ts")))
	})
})

/* ------------------------------------------------------------------ *
 * 6. Incremental hash engine
 * ------------------------------------------------------------------ */

describe("incremental hash engine", () => {
	let root: string
	let cacheDir: string

	beforeEach(async () => {
		root     = await makeTmpDir()
		cacheDir = await makeTmpDir()
	})

	afterEach(async () => {
		await rm(root,     { recursive: true, force: true })
		await rm(cacheDir, { recursive: true, force: true })
	})

	test("basic run — hashes all provided files", async () => {
		await writeTree(root, {
			"a.ts":     "content a",
			"b.ts":     "content b",
			"sub/c.ts": "content c",
		})
		const filePaths = [asPath("a.ts"), asPath("b.ts"), asPath("sub/c.ts")]
		const result = await runHashEngine({ projectRoot: root, filePaths })

		assert.equal(result.files.length, 3)
		assert.equal(result.snapshot.size, 3)
		assert.equal(result.diagnostics.length, 0)
	})

	test("basic run — snapshot hashes match in-memory computation", async () => {
		const content = "verify me"
		await writeFile(path.join(root, "v.ts"), content)
		const result = await runHashEngine({ projectRoot: root, filePaths: [asPath("v.ts")] })
		assert.equal(result.snapshot.get(asPath("v.ts")), hashBytes(Buffer.from(content, "utf8")))
	})

	test("basic run — no cache means all files are cache misses", async () => {
		await writeTree(root, { "a.ts": "a", "b.ts": "b" })
		const result = await runHashEngine({
			projectRoot: root,
			filePaths: [asPath("a.ts"), asPath("b.ts")],
		})
		assert.equal(result.cacheHits, 0)
		assert.equal(result.cacheMisses, 2)
	})

	test("incremental run — unchanged file is served from mtime cache", async () => {
		await writeFile(path.join(root, "f.ts"), "content")
		const cache = createEmptyHashCache(cacheDir)

		// First run — populates cache.
		const r1 = await runHashEngine({ projectRoot: root, filePaths: [asPath("f.ts")], cache })
		await cache.flush()
		assert.equal(r1.cacheMisses, 1)
		assert.equal(r1.cacheHits, 0)

		// Second run — file unchanged, mtime matches → cache hit.
		const r2 = await runHashEngine({ projectRoot: root, filePaths: [asPath("f.ts")], cache })
		assert.equal(r2.cacheHits, 1)
		assert.equal(r2.cacheMisses, 0)
		assert.equal(r1.snapshot.get(asPath("f.ts")), r2.snapshot.get(asPath("f.ts")))
	})

	test("incremental run — file modification invalidates cache entry", async () => {
		const filePath = path.join(root, "g.ts")
		await writeFile(filePath, "original")
		const cache = createEmptyHashCache(cacheDir)

		const r1 = await runHashEngine({ projectRoot: root, filePaths: [asPath("g.ts")], cache })
		await cache.flush()

		// Write new content and advance mtime by 2 seconds to guarantee a cache miss.
		await writeFile(filePath, "modified content")
		const newTime = new Date(Date.now() + 2000)
		await utimes(filePath, newTime, newTime)

		const r2 = await runHashEngine({ projectRoot: root, filePaths: [asPath("g.ts")], cache })
		assert.equal(r2.cacheMisses, 1)
		assert.notEqual(r1.snapshot.get(asPath("g.ts")), r2.snapshot.get(asPath("g.ts")))
	})

	test("change set — first run (no prior cache) reports all files as added", async () => {
		await writeTree(root, { "a.ts": "a", "b.ts": "b" })
		const result = await runHashEngine({
			projectRoot: root,
			filePaths: [asPath("a.ts"), asPath("b.ts")],
		})
		assert.deepEqual(result.changeSet.added.sort(), ["a.ts", "b.ts"])
		assert.equal(result.changeSet.modified.length, 0)
		assert.equal(result.changeSet.removed.length, 0)
	})

	test("change set — second run with no changes reports all files as unchanged", async () => {
		await writeFile(path.join(root, "s.ts"), "stable")
		const cache = createEmptyHashCache(cacheDir)
		await runHashEngine({ projectRoot: root, filePaths: [asPath("s.ts")], cache })
		await cache.flush()

		const r2 = await runHashEngine({ projectRoot: root, filePaths: [asPath("s.ts")], cache })
		assert.equal(r2.changeSet.unchanged.length, 1)
		assert.equal(r2.changeSet.modified.length, 0)
		assert.equal(r2.changeSet.added.length, 0)
	})

	test("change set — file absent from new scan is reported as removed", async () => {
		await writeTree(root, { "a.ts": "a", "b.ts": "b" })
		const cache = createEmptyHashCache(cacheDir)
		await runHashEngine({ projectRoot: root, filePaths: [asPath("a.ts"), asPath("b.ts")], cache })
		await cache.flush()

		// b.ts is "deleted" — not in the new file list.
		const r2 = await runHashEngine({ projectRoot: root, filePaths: [asPath("a.ts")], cache })
		assert.ok(r2.changeSet.removed.includes(asPath("b.ts")))
	})

	test("unreadable file — emits warning diagnostic and continues with remaining files", async () => {
		await writeTree(root, { "ok.ts": "ok" })
		const result = await runHashEngine({
			projectRoot: root,
			filePaths: [asPath("ok.ts"), asPath("missing.ts")],
		})
		assert.equal(result.diagnostics.length, 1)
		assert.equal(result.diagnostics[0]!.severity, "warning")
		assert.ok(result.snapshot.has(asPath("ok.ts")))
		assert.ok(!result.snapshot.has(asPath("missing.ts")))
	})

	test("project fingerprint — different content produces different fingerprint", async () => {
		await writeFile(path.join(root, "fp.ts"), "v1")
		const r1 = await runHashEngine({ projectRoot: root, filePaths: [asPath("fp.ts")] })

		await writeFile(path.join(root, "fp.ts"), "v2")
		const r2 = await runHashEngine({ projectRoot: root, filePaths: [asPath("fp.ts")] })

		assert.notEqual(r1.fingerprint.hash, r2.fingerprint.hash)
	})

	test("progress callback — invoked exactly once per successfully hashed file", async () => {
		await writeTree(root, { "a.ts": "a", "b.ts": "b", "c.ts": "c" })
		let callCount = 0
		await runHashEngine({
			projectRoot: root,
			filePaths: [asPath("a.ts"), asPath("b.ts"), asPath("c.ts")],
			onProgress: () => { callCount++ },
		})
		assert.equal(callCount, 3)
	})

	test("concurrency option — results are identical for concurrency=1 and concurrency=8", async () => {
		await writeTree(root, { "a.ts": "a", "b.ts": "b", "c.ts": "c" })
		const paths = [asPath("a.ts"), asPath("b.ts"), asPath("c.ts")]

		const r1 = await runHashEngine({ projectRoot: root, filePaths: paths, concurrency: 1 })
		const r2 = await runHashEngine({ projectRoot: root, filePaths: paths, concurrency: 8 })
		assert.equal(r1.fingerprint.hash, r2.fingerprint.hash)
	})

	test("empty file list — returns empty snapshot and zero counts", async () => {
		const result = await runHashEngine({ projectRoot: root, filePaths: [] })
		assert.equal(result.snapshot.size, 0)
		assert.equal(result.files.length, 0)
		assert.equal(result.cacheHits, 0)
		assert.equal(result.cacheMisses, 0)
		assert.equal(result.changeSet.added.length, 0)
	})

	test("files array — order matches the input filePaths order", async () => {
		await writeTree(root, { "z.ts": "z", "a.ts": "a", "m.ts": "m" })
		const order = [asPath("z.ts"), asPath("a.ts"), asPath("m.ts")]
		const result = await runHashEngine({ projectRoot: root, filePaths: order })
		assert.deepEqual(
			result.files.map((f) => f.relativePath),
			order,
		)
	})
})
