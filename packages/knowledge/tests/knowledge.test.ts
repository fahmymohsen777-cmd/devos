import assert from "node:assert/strict"
import { test } from "node:test"

import type { ScanReport } from "@devos/contracts"
import type { ProjectId } from "@devos/domain"

import { KnowledgeService } from "../src/index.js"

const PROJECT = "project_fixture" as ProjectId

const report: ScanReport = {
	project: { id: PROJECT, name: "fixture", root: "/fixture", kind: "application" },
	fileCount: 2,
	languages: ["typescript"],
	frameworks: [],
	fingerprint: "abc123",
	files: [
		{ path: "src/a.ts", language: "typescript" },
		{ path: "src/b.ts", language: "typescript" },
	],
	symbols: [
		{ name: "usedFn", kind: "function", file: "src/a.ts" },
		{ name: "real", kind: "variable", file: "src/b.ts" },
	],
	imports: [
		{ from: "src/a.ts", to: "src/b.ts", external: false },
		{ from: "src/a.ts", to: "commander", external: true },
	],
	dependencies: [{ name: "commander", kind: "runtime" }],
}

test("build derives file, symbol and dependency nodes", async () => {
	const knowledge = new KnowledgeService()
	const built = await knowledge.build(report)
	assert.equal(built.ok, true)
	if (!built.ok) return
	const kinds = built.value.nodes.map((n) => n.kind)
	assert.equal(kinds.filter((k) => k === "file").length, 2)
	assert.equal(kinds.filter((k) => k === "symbol").length, 2)
	assert.ok(kinds.includes("dependency"))
})

test("internal imports become file-to-file edges; external ones hit the package node", async () => {
	const knowledge = new KnowledgeService()
	const built = await knowledge.build(report)
	assert.equal(built.ok, true)
	if (!built.ok) return
	const byId = new Map(built.value.nodes.map((n) => [n.id, n]))
	const imports = built.value.relationships.filter((r) => r.kind === "imports")
	assert.equal(imports.length, 2)
	const labels = imports.map(
		(r) => `${byId.get(r.from)?.label} -> ${byId.get(r.to)?.label}`,
	)
	assert.ok(labels.includes("src/a.ts -> src/b.ts"))
	assert.ok(labels.includes("src/a.ts -> commander"))
})

test("build is deterministic: same report, same graph", async () => {
	const knowledge = new KnowledgeService()
	const first = await knowledge.build(report)
	const second = await knowledge.build(report)
	assert.equal(first.ok && second.ok, true)
	if (!first.ok || !second.ok) return
	assert.deepEqual(
		first.value.nodes.map((n) => n.id),
		second.value.nodes.map((n) => n.id),
	)
	assert.deepEqual(
		first.value.relationships.map((r) => r.id),
		second.value.relationships.map((r) => r.id),
	)
})

test("query returns the built graph for the project", async () => {
	const knowledge = new KnowledgeService()
	await knowledge.build(report)
	const queried = await knowledge.query({ projectId: PROJECT })
	assert.equal(queried.ok, true)
	assert.equal(queried.ok && queried.value.nodes.length > 0, true)
})
