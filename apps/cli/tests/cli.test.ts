import assert from "node:assert/strict"
import { execFile } from "node:child_process"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import { promisify } from "node:util"

const run = promisify(execFile)
const CLI = fileURLToPath(new URL("../dist/index.js", import.meta.url))

// Assembled from pieces so the fixture holds no literal token-shaped string.
const SECRET = "sk-" + "proj-FAKEFAKEFAKEFAKEFAKEFAKEFAKE1234"

async function fixture(files: Record<string, string>): Promise<string> {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-cli-"))
	for (const [name, content] of Object.entries(files)) {
		await writeFile(path.join(dir, name), content, "utf8")
	}
	return dir
}

async function devos(args: string[], storageDir: string) {
	try {
		const { stdout, stderr } = await run("node", [CLI, ...args], {
			env: { ...process.env, DEVOS_STORAGE_DIR: storageDir },
			timeout: 60_000,
		})
		return { code: 0, out: stdout + stderr }
	} catch (cause) {
		const e = cause as { code?: number; stdout?: string; stderr?: string }
		return { code: e.code ?? 1, out: (e.stdout ?? "") + (e.stderr ?? "") }
	}
}

test("doctor passes on a healthy machine", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const result = await devos(["doctor"], storage)
	assert.equal(result.code, 0)
	assert.ok(result.out.includes("All required checks passed"))
})

test("scan --json reports the fixture project", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "cli-fixture", version: "1.0.0" }),
		"index.ts": "export const answer = 42\n",
	})
	const result = await devos(["scan", dir, "--json"], storage)
	assert.equal(result.code, 0)
	const report = JSON.parse(result.out) as {
		project: { packageManager?: string; languages: string[] }
		files: Array<{ path: string }>
	}
	assert.equal(report.project.packageManager, "npm")
	assert.ok(report.project.languages.includes("typescript"))
	assert.ok(report.files.some((file) => file.path.endsWith("index.ts")))
})

test("memory survives an edit to the project (stable identity, e2e)", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "mem-fixture", version: "1.0.0" }),
		"main.ts": "export const v = 1\n",
	})
	const remembered = await devos(["remember", dir, "the deploy key rotates monthly"], storage)
	assert.equal(remembered.code, 0)
	await writeFile(path.join(dir, "main.ts"), "export const v = 2\n", "utf8")
	const recalled = await devos(["recall", dir], storage)
	assert.equal(recalled.code, 0)
	assert.ok(recalled.out.includes("the deploy key rotates monthly"))
})

async function devosEnv(
	args: string[],
	env: NodeJS.ProcessEnv,
	cwd?: string,
) {
	try {
		const { stdout, stderr } = await run("node", [CLI, ...args], {
			env,
			timeout: 60_000,
			...(cwd !== undefined ? { cwd } : {}),
		})
		return { code: 0, out: stdout + stderr }
	} catch (cause) {
		const e = cause as { code?: number; stdout?: string; stderr?: string }
		return { code: e.code ?? 1, out: (e.stdout ?? "") + (e.stderr ?? "") }
	}
}

test("v1.5 regression: memory is found from any working directory (issue #1 root cause)", async () => {
	// Up to v1.4 the store lived under <cwd>/.devos/storage, so recall
	// run from another directory reported "No memory stored" for a
	// project that had memory. The store is now anchored to the user
	// home (simulated here with a temp HOME and no DEVOS_STORAGE_DIR).
	const home = await mkdtemp(path.join(tmpdir(), "devos-cli-home-"))
	const elsewhere = await mkdtemp(path.join(tmpdir(), "devos-cli-elsewhere-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "cwd-fixture", version: "1.0.0" }),
		"main.ts": "export const v = 1\n",
	})
	const env: NodeJS.ProcessEnv = { ...process.env, HOME: home }
	delete env["DEVOS_STORAGE_DIR"]
	const remembered = await devosEnv(
		["remember", dir, "Payment is manual transfer; deploy with the release script"],
		env,
		dir,
	)
	assert.equal(remembered.code, 0)
	const recalled = await devosEnv(["recall", dir, "payment deploy prices"], env, elsewhere)
	assert.equal(recalled.code, 0)
	assert.ok(
		recalled.out.includes("Payment is manual transfer"),
		`three-word recall from another cwd must find the memory; got: ${recalled.out}`,
	)
})

test("v1.5 regression: recall distinguishes 'no match' from 'no memory' (issue #1)", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "msg-fixture", version: "1.0.0" }),
		"main.ts": "export const v = 1\n",
	})
	// A project with no memories at all says so.
	const empty = await devos(["recall", dir, "anything"], storage)
	assert.equal(empty.code, 0)
	assert.ok(empty.out.includes("No memory stored for this project yet"))
	// A project with memories whose query misses says THAT instead.
	const remembered = await devos(["remember", dir, "the deploy key rotates monthly"], storage)
	assert.equal(remembered.code, 0)
	const missed = await devos(["recall", dir, "zanzibar"], storage)
	assert.equal(missed.code, 0)
	assert.ok(missed.out.includes('No memory matched "zanzibar"'))
	assert.ok(missed.out.includes("1 stored memory"))
	assert.ok(!missed.out.includes("No memory stored for this project yet"))
})

test("v1.5 regression: ask without a provider explains itself (issue #4)", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "ask-fixture", version: "1.0.0" }),
		"main.ts": "export function greet() { return 'hi' }\n",
	})
	const env: NodeJS.ProcessEnv = { ...process.env, DEVOS_STORAGE_DIR: storage }
	delete env["OPENAI_API_KEY"]
	delete env["ANTHROPIC_API_KEY"]
	delete env["GEMINI_API_KEY"]
	delete env["GOOGLE_API_KEY"]
	const result = await devosEnv(["ask", dir, "how does greet work"], env)
	assert.equal(result.code, 0)
	assert.ok(result.out.includes("No AI provider is configured"))
	assert.ok(result.out.includes("nothing failed"))
	assert.ok(result.out.includes("GEMINI_API_KEY"))
	assert.ok(result.out.includes("ANTHROPIC_API_KEY"))
})

test("v1.5 regression: analyze and pack report reconcilable counts (issue #3)", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "count-fixture", version: "1.0.0" }),
		"main.ts":
			"export function alpha() { return 1 }\nexport function beta() { return alpha() }\n",
	})
	const analyzed = await devos(["analyze", dir], storage)
	assert.equal(analyzed.code, 0)
	assert.ok(analyzed.out.includes("Symbols (raw occurrences)"))
	const uniqueLine = /Symbols \(unique, as in pack\/ask\)\s+([\d,]+)/.exec(analyzed.out)
	assert.ok(uniqueLine !== null, `analyze must label unique symbols; got: ${analyzed.out}`)
	const packed = await devos(["pack", dir, "--out", path.join(dir, "pack.md")], storage)
	assert.equal(packed.code, 0)
	const packLine = /(\d[\d,]*) unique symbols \((\d[\d,]*) raw occurrences\)/.exec(packed.out)
	assert.ok(packLine !== null, `pack must label unique + raw symbols; got: ${packed.out}`)
	assert.equal(packLine[1]?.replace(/,/g, ""), uniqueLine[1]?.replace(/,/g, ""))
})

test("ask redacts secrets in excerpts instead of failing (v1.1.1, e2e)", async () => {
	const storage = await mkdtemp(path.join(tmpdir(), "devos-cli-storage-"))
	const dir = await fixture({
		"package.json": JSON.stringify({ name: "secret-fixture", version: "1.0.0" }),
		"auth.ts":
			`const config = { apiKey: "${SECRET}" }\n` +
			"export function authenticateUser(token: string): boolean { return token.length > 0 && config.apiKey.length > 0 }\n",
	})
	const result = await devos(["ask", dir, "how does authenticateUser work"], storage)
	assert.equal(result.code, 0)
	assert.ok(!result.out.includes(SECRET))
	assert.ok(result.out.includes("[REDACTED]"))
})
