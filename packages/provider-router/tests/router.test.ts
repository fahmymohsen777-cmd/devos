import assert from "node:assert/strict"
import { test } from "node:test"

import type { Provider } from "@devos/domain"

import { ProviderRouter } from "../src/index.js"

const provider = (partial: Partial<Provider> & { id: string }): Provider =>
	({
		displayName: partial.id,
		capabilities: ["completion"],
		...partial,
	}) as Provider

test("routing fails cleanly when no provider offers the capability", async () => {
	const router = new ProviderRouter()
	router.register(provider({ id: "chatty", capabilities: ["completion"] as never }))
	const decision = await router.route({ capability: "embedding" as never })
	assert.equal(decision.ok, false)
})

test("default policy picks the cheapest capable provider", async () => {
	const router = new ProviderRouter()
	router.register(provider({ id: "pricey", costPer1kTokens: 0.03 }))
	router.register(provider({ id: "cheap", costPer1kTokens: 0.002 }))
	router.register(provider({ id: "mid", costPer1kTokens: 0.01 }))
	const decision = await router.route({ capability: "completion" })
	assert.equal(decision.ok, true)
	if (decision.ok) assert.equal(decision.value.providerId, "cheap")
})

test("fastest preference picks the lowest-latency provider", async () => {
	const router = new ProviderRouter()
	router.register(provider({ id: "slow", typicalLatencyMs: 2400, costPer1kTokens: 0.001 }))
	router.register(provider({ id: "fast", typicalLatencyMs: 300, costPer1kTokens: 0.05 }))
	const decision = await router.route({ capability: "completion", prefer: "fastest" })
	assert.equal(decision.ok, true)
	if (decision.ok) assert.equal(decision.value.providerId, "fast")
})

test("first preference keeps registration order, and duplicates register once", async () => {
	const router = new ProviderRouter()
	router.register(provider({ id: "a", costPer1kTokens: 0.5 }))
	router.register(provider({ id: "a", costPer1kTokens: 0.5 }))
	router.register(provider({ id: "b", costPer1kTokens: 0.001 }))
	const decision = await router.route({ capability: "completion", prefer: "first" })
	assert.equal(decision.ok, true)
	if (decision.ok) assert.equal(decision.value.providerId, "a")
})

test("providers without cost metadata sort last under the cheapest policy", async () => {
	const router = new ProviderRouter()
	router.register(provider({ id: "unknown-cost" }))
	router.register(provider({ id: "known-cost", costPer1kTokens: 0.02 }))
	const decision = await router.route({ capability: "completion" })
	assert.equal(decision.ok, true)
	if (decision.ok) assert.equal(decision.value.providerId, "known-cost")
})
