import assert from "node:assert/strict"
import { mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"

import { FileStorage, MemoryStorage } from "../src/index.js"

test("FileStorage saves and loads a snapshot with its value intact", async () => {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-storage-"))
	const storage = new FileStorage(dir)
	const saved = await storage.save("scan:demo", { files: 3, name: "demo" })
	assert.equal(saved.ok, true)
	const loaded = await storage.load<{ files: number; name: string }>("scan:demo")
	assert.equal(loaded.ok, true)
	if (!loaded.ok) return
	assert.deepEqual(loaded.value.value, { files: 3, name: "demo" })
	assert.equal(loaded.value.key, "scan:demo")
})

test("FileStorage reports a missing key instead of inventing data", async () => {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-storage-"))
	const storage = new FileStorage(dir)
	const loaded = await storage.load("nope")
	assert.equal(loaded.ok, false)
})

test("FileStorage refuses a tampered snapshot (digest integrity)", async () => {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-storage-"))
	const storage = new FileStorage(dir)
	await storage.save("memory:demo", { notes: ["original"] })
	const file = path.join(dir, `${encodeURIComponent("memory:demo")}.json`)
	const snapshot = JSON.parse(await readFile(file, "utf8")) as {
		value: { notes: string[] }
	}
	snapshot.value.notes = ["tampered"]
	await writeFile(file, JSON.stringify(snapshot), "utf8")
	const loaded = await storage.load("memory:demo")
	assert.equal(loaded.ok, false)
})

test("FileStorage lists keys, honoring a prefix", async () => {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-storage-"))
	const storage = new FileStorage(dir)
	await storage.save("memory:a", 1)
	await storage.save("memory:b", 2)
	await storage.save("scan:c", 3)
	const all = await storage.list()
	assert.equal(all.ok, true)
	if (all.ok) assert.deepEqual(all.value, ["memory:a", "memory:b", "scan:c"])
	const memoryOnly = await storage.list("memory:")
	assert.equal(memoryOnly.ok, true)
	if (memoryOnly.ok) assert.deepEqual(memoryOnly.value, ["memory:a", "memory:b"])
})

test("MemoryStorage round-trips without touching disk", async () => {
	const storage = new MemoryStorage()
	await storage.save("k", { v: 1 })
	const loaded = await storage.load<{ v: number }>("k")
	assert.equal(loaded.ok, true)
	if (loaded.ok) assert.equal(loaded.value.value.v, 1)
})

test("concurrent saves to one key serialize: the last writer wins intact (v1.3)", async () => {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-storage-"))
	const storage = new FileStorage(dir)
	const saves = Array.from({ length: 12 }, (_, i) => storage.save("k", { n: i }))
	const results = await Promise.all(saves)
	assert.ok(results.every((r) => r.ok))
	const loaded = await storage.load<{ n: number }>("k")
	assert.ok(loaded.ok)
	if (loaded.ok) assert.equal(loaded.value.value.n, 11)
})
