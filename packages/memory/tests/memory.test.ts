import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"

import { confidence } from "@devos/domain"
import type { ProjectId } from "@devos/domain"
import { FileStorage } from "@devos/storage"

import { MemoryService } from "../src/index.js"

const PROJECT = "project_test" as ProjectId

function note(summary: string) {
	return {
		projectId: PROJECT,
		record: {
			projectId: PROJECT,
			kind: "convention" as const,
			summary,
			confidence: confidence(0.9),
			provenance: { source: "test", detail: "memory.test" },
		},
	}
}

test("remember then recall returns the note", async () => {
	const memory = new MemoryService()
	const saved = await memory.remember(note("Always run tests before shipping"))
	assert.equal(saved.ok, true)
	const recalled = await memory.recall({ projectId: PROJECT })
	assert.equal(recalled.ok, true)
	assert.equal(recalled.ok && recalled.value.length, 1)
	assert.equal(recalled.ok && recalled.value[0]?.summary, "Always run tests before shipping")
})

test("recall with a query ranks the matching note first", async () => {
	const memory = new MemoryService()
	await memory.remember(note("Use tabs in the scanner package"))
	await memory.remember(note("Releases are published on Fridays"))
	const recalled = await memory.recall({ projectId: PROJECT, query: "scanner tabs" })
	assert.equal(recalled.ok, true)
	assert.equal(recalled.ok && recalled.value[0]?.summary, "Use tabs in the scanner package")
})

test("rejects an empty summary", async () => {
	const memory = new MemoryService()
	const saved = await memory.remember(note("   "))
	assert.equal(saved.ok, false)
})

test("memory persists through storage across service instances", async () => {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-memory-test-"))
	try {
		const first = new MemoryService({ storage: new FileStorage(dir) })
		await first.remember(note("The graph is keyed by the stable project id"))
		const second = new MemoryService({ storage: new FileStorage(dir) })
		const recalled = await second.recall({ projectId: PROJECT })
		assert.equal(recalled.ok, true)
		assert.equal(recalled.ok && recalled.value.length, 1)
	} finally {
		await rm(dir, { recursive: true, force: true })
	}
})

test("v1.5 regression: a multi-word query finds the memory (no dilution)", async () => {
	// Live-demo issue #1 (2026-12-04): the stored Wazafly decision was
	// missed by the three-word query "payment deploy prices" while the
	// single word "payment" found it. Extra terms must never push a
	// matching memory below the threshold.
	const memory = new MemoryService()
	await memory.remember(
		note(
			"Wazafly live DB is Supabase project cvbank. Plan prices in DB are 0/850/2050 EGP and are NOT final yet. Payment is manual transfer with receipt approval. Deploy rule: always use build-vercel-output.sh --deploy.",
		),
	)
	const recalled = await memory.recall({ projectId: PROJECT, query: "payment deploy prices" })
	assert.equal(recalled.ok, true)
	assert.equal(recalled.ok && recalled.value.length, 1)
})

test("v1.5 regression: a memory matching only one of several query terms is still recalled", async () => {
	const memory = new MemoryService()
	await memory.remember(note("Releases are published on Fridays"))
	const recalled = await memory.recall({
		projectId: PROJECT,
		query: "fridays zanzibar quokka",
	})
	assert.equal(recalled.ok, true)
	assert.equal(recalled.ok && recalled.value.length, 1)
})

test("v1.5 regression: query terms tolerate surrounding punctuation", async () => {
	const memory = new MemoryService()
	await memory.remember(note("Payment is manual transfer with receipt approval"))
	const recalled = await memory.recall({ projectId: PROJECT, query: '"payment?" transfer,' })
	assert.equal(recalled.ok, true)
	assert.equal(recalled.ok && recalled.value.length, 1)
})

test("a query with no match returns empty while the project still has memories", async () => {
	// The service-level distinction the CLI message fix relies on:
	// "no match for this query" (empty here, non-empty unfiltered) vs
	// "no memory stored at all" (empty either way).
	const memory = new MemoryService()
	await memory.remember(note("Always run tests before shipping"))
	const missed = await memory.recall({ projectId: PROJECT, query: "zanzibar" })
	assert.equal(missed.ok, true)
	assert.equal(missed.ok && missed.value.length, 0)
	const all = await memory.recall({ projectId: PROJECT })
	assert.equal(all.ok, true)
	assert.equal(all.ok && all.value.length, 1)
})

test("projects are isolated from each other", async () => {
	const memory = new MemoryService()
	await memory.remember(note("Note for project A"))
	const other = await memory.recall({ projectId: "project_other" as ProjectId })
	assert.equal(other.ok, true)
	assert.equal(other.ok && other.value.length, 0)
})
