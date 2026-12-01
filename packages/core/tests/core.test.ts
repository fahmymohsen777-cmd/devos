import assert from "node:assert/strict"
import { test } from "node:test"

import type { ContextPort } from "@devos/contracts"

import { CoreEngine, type CoreDependencies } from "../src/index.js"
import { SecurityEngine } from "@devos/security"
import { err, makeError, ok } from "@devos/kernel"

// Assembled from pieces so the fixture holds no literal token-shaped string.
const SECRET = "sk-" + "proj-FAKEFAKEFAKEFAKEFAKEFAKEFAKE1234"

const unused = async (): Promise<never> => {
	throw new Error("unused port method")
}

function engineWith(context: ContextPort): CoreEngine {
	const deps = {
		scanner: { scan: unused },
		knowledge: { build: unused, query: unused },
		memory: { remember: unused, recall: unused },
		context,
		providerRouter: { register: () => undefined, route: unused },
		security: new SecurityEngine(),
		storage: { save: unused, load: unused, list: unused },
		config: { get: unused, set: unused },
		diagnostics: { inspect: unused },
	} as unknown as CoreDependencies
	return new CoreEngine(deps)
}

const packWith = (content: string) => ({
	id: "ctxpack_test",
	projectId: "project_test",
	content,
	tokenEstimate: 10,
	contextScore: 1,
	secretsRedacted: true as const,
})

test("compileContext substitutes redacted content instead of failing (v1.1.1)", async () => {
	const engine = engineWith({
		compile: async () => ok(packWith(`const key = "${SECRET}"`)),
	})
	const result = await engine.compileContext({ projectId: "project_test" as never, task: "x" })
	assert.equal(result.ok, true)
	if (!result.ok) return
	assert.ok(!result.value.content.includes(SECRET))
	assert.ok(result.value.content.includes("[REDACTED]"))
})

test("compileContext passes a clean pack through untouched", async () => {
	const engine = engineWith({
		compile: async () => ok(packWith("perfectly clean content")),
	})
	const result = await engine.compileContext({ projectId: "project_test" as never, task: "x" })
	assert.equal(result.ok, true)
	if (result.ok) assert.equal(result.value.content, "perfectly clean content")
})

test("compileContext propagates a compiler error", async () => {
	const engine = engineWith({
		compile: async () => err(makeError("internal", "boom")),
	})
	const result = await engine.compileContext({ projectId: "project_test" as never, task: "x" })
	assert.equal(result.ok, false)
})

test("understand rejects an empty project root", async () => {
	const engine = engineWith({ compile: unused })
	const result = await engine.understand("   ")
	assert.equal(result.ok, false)
})
