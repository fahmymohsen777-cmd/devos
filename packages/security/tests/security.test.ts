import assert from "node:assert/strict"
import { test } from "node:test"

import { SecurityEngine } from "../src/index.js"

const engine = new SecurityEngine()

async function redacted(text: string): Promise<string> {
	const result = await engine.redactSecrets(text)
	assert.equal(result.ok, true)
	return result.ok ? result.value : ""
}

test("redacts a PEM private key block whole", async () => {
	const text = [
		"-----BEGIN RSA " + "PRIVATE KEY-----",
		"MIIEowIBAAKCAQEA7",
		"-----END RSA " + "PRIVATE KEY-----",
	].join("\n")
	const out = await redacted(text)
	assert.ok(!out.includes("MIIEowIBAAKCAQEA7"))
	assert.ok(out.includes("[REDACTED]"))
})

test("redacts JSON Web Tokens", async () => {
	const jwt =
		"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9" +
		".eyJzdWIiOiIxMjM0NTY3ODkwIn0" +
		".SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"
	const out = await redacted(`token: ${jwt}`)
	assert.ok(!out.includes("SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV"))
})

test("redacts connection strings with embedded passwords", async () => {
	const out = await redacted("db = postgres://app:s3cr3t-pw@db.internal:5432/prod")
	assert.ok(!out.includes("s3cr3t-pw"))
})

test("redacts the major provider token shapes", async () => {
	// Samples are assembled from pieces so this fixture never contains a
	// literal token-shaped string (GitHub push protection would block it).
	const samples = [
		"github" + "_pat_11ABCDEFG0abcdefghijklmnopqrstuvwxyz0123456789abcd",
		"xox" + "b-123456789012-1234567890123-AbCdEfGhIjKlMnOpQrStUv",
		"AIza" + "SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q",
		"npm" + "_abcdefghijklmnopqrstuvwxyz0123456789",
		"gl" + "pat-abcdefghijklmnopqrst",
		"AKIA" + "IOSFODNN7EXAMPLE",
	]
	for (const sample of samples) {
		const out = await redacted(`key is ${sample} ok`)
		assert.ok(!out.includes(sample), `leaked: ${sample.slice(0, 8)}`)
	}
})

test("redacts Authorization bearer values and key assignments", async () => {
	const bearer = await redacted("Authorization: Bearer abcdef0123456789ABCDEF")
	assert.ok(!bearer.includes("abcdef0123456789ABCDEF"))
	const assigned = await redacted('password = "hunter2secret"')
	assert.ok(!assigned.includes("hunter2secret"))
})

test("entropy pass redacts long random quoted tokens but not prose", async () => {
	const secret = await redacted('const t = "kX9$mQ2!vR8#zL4&nB7*wT3y"')
	assert.ok(!secret.includes("kX9$mQ2!vR8"))
	const prose = await redacted('const label = "the quick brown fox jumps over"')
	assert.ok(prose.includes("the quick brown fox"))
})

test("leaves ordinary code untouched", async () => {
	const code = "export function add(a: number, b: number) { return a + b }"
	assert.equal(await redacted(code), code)
})

test("risk assessment flags destructive actions as high", async () => {
	const high = await engine.assessRisk("delete the production database")
	assert.equal(high.ok && high.value.level, "high")
	const low = await engine.assessRisk("read the readme file")
	assert.equal(low.ok && low.value.level, "low")
})

test("assessRisk: text work is low, state mutations are medium (v1.3)", async () => {
	const engine = new SecurityEngine()
	const summary = await engine.assessRisk("write a summary of the meeting")
	assert.equal(summary.ok ? summary.value.level : "?", "low")
	assert.equal(summary.ok ? summary.value.requiresApproval : true, false)
	const file = await engine.assessRisk("write the config file")
	assert.equal(file.ok ? file.value.level : "?", "medium")
	assert.equal(file.ok ? file.value.requiresApproval : false, true)
	const publish = await engine.assessRisk("publish the release")
	assert.equal(publish.ok ? publish.value.level : "?", "medium")
})
