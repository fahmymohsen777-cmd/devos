import assert from "node:assert/strict"
import { test } from "node:test"

import type { KnowledgePort, MemoryPort } from "@devos/contracts"
import type { KnowledgeGraph, ProjectId } from "@devos/domain"
import { ok } from "@devos/kernel"

import { SecurityEngine } from "@devos/security"

import { ContextCompiler } from "../src/index.js"

const PROJECT = "project_fixture" as ProjectId

const graph: KnowledgeGraph = {
	projectId: PROJECT,
	nodes: [
		{ id: "n-project", kind: "concept", label: "fixture", confidence: 1, provenance: { source: "test" } },
		{ id: "n-a", kind: "file", label: "src/a.ts", confidence: 1, provenance: { source: "test" } },
		{ id: "n-b", kind: "file", label: "src/b.ts", confidence: 1, provenance: { source: "test" } },
		{
			id: "n-sym",
			kind: "symbol",
			label: "usedFn (function) in src/a.ts",
			confidence: 0.95,
			provenance: { source: "test" },
		},
	],
	relationships: [
		{
			id: "r-1",
			kind: "imports",
			from: "n-a",
			to: "n-b",
			confidence: 1,
			provenance: { source: "test" },
		},
	],
} as unknown as KnowledgeGraph

const knowledge: KnowledgePort = {
	build: async () => ok(graph),
	query: async () => ok(graph),
}
const memory: MemoryPort = {
	remember: async () => {
		throw new Error("unused")
	},
	recall: async () => ok([]),
}

const files: Record<string, string> = {
	"src/a.ts": 'import { real } from "./b.js"\nexport function usedFn() { return real }\n',
	"src/b.ts": "export const real = 1\n",
}
const readFile = async (relativePath: string) => files[relativePath]

test("pack contains the task and the knowledge listing", async () => {
	const compiler = new ContextCompiler({ knowledge, memory })
	const pack = await compiler.compile({ projectId: PROJECT, task: "explain the fixture" })
	assert.equal(pack.ok, true)
	if (!pack.ok) return
	assert.ok(pack.value.content.includes("# Task"))
	assert.ok(pack.value.content.includes("usedFn (function) in src/a.ts"))
	assert.ok(!pack.value.content.includes("## Code excerpts"))
})

test("with a reader, the pack carries real code from the top file and its import neighbor", async () => {
	const compiler = new ContextCompiler({ knowledge, memory })
	const pack = await compiler.compile({
		projectId: PROJECT,
		task: "how does usedFn work",
		readFile,
	})
	assert.equal(pack.ok, true)
	if (!pack.ok) return
	assert.ok(pack.value.content.includes("## Code excerpts"))
	assert.ok(pack.value.content.includes("export function usedFn() { return real }"))
	// src/b.ts is excerpted too: it is one import hop away from src/a.ts.
	assert.ok(pack.value.content.includes("export const real = 1"))
})

test("an oversized fragment is trimmed to the budget, not dropped whole", async () => {
	const compiler = new ContextCompiler({ knowledge, memory })
	const pack = await compiler.compile({
		projectId: PROJECT,
		task: "how does usedFn work",
		tokenBudget: 130,
		readFile,
	})
	assert.equal(pack.ok, true)
	if (!pack.ok) return
	assert.ok(pack.value.content.includes("trimmed to the token budget"))
	assert.ok(pack.value.tokenEstimate <= 130)
})

// Assembled from pieces so the fixture holds no literal token-shaped string.
const SECRET = "sk-" + "proj-FAKEFAKEFAKEFAKEFAKEFAKEFAKE1234"
const secretGraph: KnowledgeGraph = {
	projectId: PROJECT,
	nodes: [
		...graph.nodes,
		{ id: "n-auth", kind: "file", label: "src/auth.ts", confidence: 1, provenance: { source: "test" } },
		{
			id: "n-auth-sym",
			kind: "symbol",
			label: "authenticateUser (function) in src/auth.ts",
			confidence: 0.95,
			provenance: { source: "test" },
		},
	],
	relationships: graph.relationships,
} as unknown as KnowledgeGraph
const secretKnowledge: KnowledgePort = {
	build: async () => ok(secretGraph),
	query: async () => ok(secretGraph),
}
const secretFiles: Record<string, string> = {
	...files,
	"src/auth.ts":
		`const config = { apiKey: "${SECRET}" }\n` +
		"export function authenticateUser(token: string): boolean { return token.length > 0 }\n",
}

test("excerpts are redacted by the compiler, not rejected downstream (v1.1.1 regression)", async () => {
	const compiler = new ContextCompiler({
		knowledge: secretKnowledge,
		memory,
		security: new SecurityEngine(),
	})
	const pack = await compiler.compile({
		projectId: PROJECT,
		task: "how does authenticateUser work",
		readFile: async (relativePath: string) => secretFiles[relativePath],
	})
	// v1.1.0 stamped secretsRedacted without redacting, and the core then
	// failed the whole compile when its verification pass found the secret.
	assert.equal(pack.ok, true)
	if (!pack.ok) return
	assert.equal(pack.value.secretsRedacted, true)
	assert.ok(!pack.value.content.includes(SECRET), "raw secret must not reach the pack")
	assert.ok(pack.value.content.includes("[REDACTED]"))
	// The excerpt itself survives — only the secret is cleaned out of it.
	assert.ok(pack.value.content.includes("export function authenticateUser"))
})

const evalGraph: KnowledgeGraph = {
	projectId: PROJECT,
	nodes: [
		{ id: "e-user", kind: "file", label: "src/user.ts", confidence: 1, provenance: { source: "test" } },
		{ id: "e-auth", kind: "file", label: "src/auth.ts", confidence: 1, provenance: { source: "test" } },
		{ id: "e-s1", kind: "symbol", label: "getUser (function) in src/user.ts", confidence: 0.95, provenance: { source: "test" } },
		{ id: "e-s2", kind: "symbol", label: "updateUser (function) in src/user.ts", confidence: 0.95, provenance: { source: "test" } },
		{ id: "e-s3", kind: "symbol", label: "deleteUser (function) in src/user.ts", confidence: 0.95, provenance: { source: "test" } },
		{ id: "e-s4", kind: "symbol", label: "authenticateUser (function) in src/auth.ts", confidence: 0.95, provenance: { source: "test" } },
	],
	relationships: [],
} as unknown as KnowledgeGraph
const evalKnowledge: KnowledgePort = {
	build: async () => ok(evalGraph),
	query: async () => ok(evalGraph),
}
const evalFiles: Record<string, string> = {
	"src/user.ts":
		"export function getUser() { return 1 }\nexport function updateUser() { return 2 }\nexport function deleteUser() { return 3 }\n",
	"src/auth.ts":
		"export function authenticateUser(token: string) { return token.length > 0 }\n",
}

test("ranking v2: the file the task is about beats a file stuffed with a common term", async () => {
	// The v1.1 includes-counter scored src/user.ts higher here: its path
	// and three symbol names all contain "user", while authenticateUser
	// matched only two task words. Identifier splitting + IDF weighting
	// must put src/auth.ts first instead.
	const compiler = new ContextCompiler({ knowledge: evalKnowledge, memory })
	const pack = await compiler.compile({
		projectId: PROJECT,
		task: "authenticate user session",
		readFile: async (relativePath: string) => evalFiles[relativePath],
	})
	assert.equal(pack.ok, true)
	if (!pack.ok) return
	const authSymbolAt = pack.value.content.indexOf("authenticateUser (function)")
	const getUserAt = pack.value.content.indexOf("getUser (function)")
	assert.ok(authSymbolAt !== -1 && getUserAt !== -1)
	assert.ok(authSymbolAt < getUserAt, "authenticateUser must be listed before getUser")
	const excerptsAt = pack.value.content.indexOf("## Code excerpts")
	const authFileAt = pack.value.content.indexOf("### src/auth.ts")
	const userFileAt = pack.value.content.indexOf("### src/user.ts")
	assert.ok(excerptsAt !== -1 && authFileAt > excerptsAt)
	assert.ok(userFileAt === -1 || authFileAt < userFileAt, "auth.ts excerpt must come first")
	assert.ok(pack.value.content.includes("export function authenticateUser"))
})
