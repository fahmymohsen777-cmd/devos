import assert from "node:assert/strict"
import { test } from "node:test"

import { err, makeError, ok } from "@devos/kernel"
import type { Result } from "@devos/kernel"
import type { ProviderAdapter, ProviderResponse } from "@devos/provider-sdk"

import {
	isTransientProviderError,
	routingMetaFor,
	sendWithRetry,
} from "../src/composition.js"

const PACK = { content: "x" } as never

function fakeAdapter(
	behavior: Array<Result<ProviderResponse>>,
	id = "fake-1",
): { adapter: ProviderAdapter; calls: () => number } {
	let calls = 0
	const adapter = {
		describe: () => ({
			id,
			displayName: "Fake",
			vendor: "fake",
			capabilities: ["completion"],
			models: [],
		}),
		supports: () => true,
		send: () => {
			const result = behavior[Math.min(calls, behavior.length - 1)] as Result<ProviderResponse>
			calls++
			return Promise.resolve(result)
		},
	} as unknown as ProviderAdapter
	return { adapter, calls: () => calls }
}

const transient = err(makeError("unavailable", "Provider responded with HTTP 503."))
const network = err(makeError("unavailable", "Failed to reach the provider endpoint."))
const denied = err(makeError("permission", "Provider responded with HTTP 401."))
const good = ok({ content: "done", tokensPrompt: 1, tokensCompletion: 2 })

test("sendWithRetry retries transient failures and then succeeds", async () => {
	const { adapter, calls } = fakeAdapter([transient, network, good])
	const result = await sendWithRetry(adapter, { capability: "completion", pack: PACK }, [1, 1])
	assert.equal(calls(), 3)
	assert.equal(result.ok, true)
})

test("sendWithRetry does not retry non-transient failures", async () => {
	const { adapter, calls } = fakeAdapter([denied, good])
	const result = await sendWithRetry(adapter, { capability: "completion", pack: PACK }, [1, 1])
	assert.equal(calls(), 1)
	assert.equal(result.ok, false)
})

test("isTransientProviderError classifies by kind and HTTP status", () => {
	assert.equal(isTransientProviderError({ kind: "unavailable", message: "HTTP 429" }), true)
	assert.equal(isTransientProviderError({ kind: "unavailable", message: "HTTP 500" }), true)
	assert.equal(isTransientProviderError({ kind: "unavailable", message: "HTTP 400" }), false)
	assert.equal(isTransientProviderError({ kind: "unavailable", message: "socket hangup" }), true)
	assert.equal(isTransientProviderError({ kind: "permission", message: "HTTP 503" }), false)
})

test("routingMetaFor honors DEVOS_ROUTING_META overrides and ignores bad JSON", () => {
	const { adapter } = fakeAdapter([good], "anthropic-claude")
	const base = routingMetaFor(adapter)
	process.env["DEVOS_ROUTING_META"] = JSON.stringify({
		anthropic: { costPer1kTokens: 0.001 },
	})
	try {
		const overridden = routingMetaFor(adapter)
		assert.equal(overridden.costPer1kTokens, 0.001)
		assert.equal(overridden.typicalLatencyMs, base.typicalLatencyMs)
		process.env["DEVOS_ROUTING_META"] = "{not json"
		assert.deepEqual(routingMetaFor(adapter), base)
	} finally {
		delete process.env["DEVOS_ROUTING_META"]
	}
})
