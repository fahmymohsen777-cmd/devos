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
