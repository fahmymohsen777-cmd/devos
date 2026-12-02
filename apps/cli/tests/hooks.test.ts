import assert from "node:assert/strict"
import { spawn } from "node:child_process"
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const CLI = fileURLToPath(new URL("../dist/index.js", import.meta.url))

/**
 * v1.4 — Claude Code hooks, end-to-end against the built CLI.
 *
 * The hook commands are exercised exactly as Claude Code runs them: the
 * hook JSON arrives on stdin, the process cwd is the project root, and the
 * contract is fail-soft (always exit 0; stdout carries only the hook JSON).
 */

async function fixture(files: Record<string, string>): Promise<string> {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-hooks-"))
	for (const [name, content] of Object.entries(files)) {
		await writeFile(path.join(dir, name), content, "utf8")
	}
	return dir
}

async function storageDir(): Promise<string> {
	return mkdtemp(path.join(tmpdir(), "devos-hooks-storage-"))
}

/**
 * Spawn the built CLI and feed stdin by hand, the way a shell (and Claude
 * Code) invokes a hook. Deliberately not execFile's `input` option: in some
 * environments it never delivers the payload to the child's stdin, which
 * would hang a hook command that reads stdin to EOF.
 */
async function devos(
	args: string[],
	options: { cwd: string; storage: string; stdin?: string },
): Promise<{ code: number; out: string; err: string }> {
	return new Promise((resolve) => {
		const child = spawn("node", [CLI, ...args], {
			cwd: options.cwd,
			env: { ...process.env, DEVOS_STORAGE_DIR: options.storage },
		})
		let out = ""
		let err = ""
		child.stdout.on("data", (chunk) => {
			out += String(chunk)
		})
		child.stderr.on("data", (chunk) => {
			err += String(chunk)
		})
		const timer = setTimeout(() => child.kill("SIGTERM"), 60_000)
		child.on("error", () => {
			clearTimeout(timer)
			resolve({ code: 1, out, err })
		})
		child.on("close", (code) => {
			clearTimeout(timer)
			resolve({ code: code ?? 1, out, err })
		})
		child.stdin.end(options.stdin ?? "")
	})
}

const PROJECT_FILES = {
	"package.json": JSON.stringify({ name: "hooks-fixture", version: "1.0.0" }),
	"index.ts": "export const answer = 42\n",
}

const PRECOMPACT_PAYLOAD = JSON.stringify({
	session_id: "sess-hooks-1",
	transcript_path: "/tmp/transcripts/sess-hooks-1.jsonl",
	hook_event_name: "PreCompact",
	trigger: "auto",
	custom_instructions: "",
})

function sessionStartPayload(cwd: string): string {
	return JSON.stringify({
		session_id: "sess-hooks-2",
		transcript_path: "/tmp/transcripts/sess-hooks-2.jsonl",
		cwd,
		source: "compact",
		hook_event_name: "SessionStart",
	})
}

test("precompact with valid stdin saves a snapshot and exits 0, silently", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const payload = JSON.stringify({ ...JSON.parse(PRECOMPACT_PAYLOAD), cwd: dir })
	const result = await devos(["hook", "precompact"], { cwd: dir, storage, stdin: payload })
	assert.equal(result.code, 0)
	assert.equal(result.out, "")

	// The snapshot is really persisted: a SessionStart briefing surfaces it.
	const started = await devos(["hook", "sessionstart"], {
		cwd: dir,
		storage,
		stdin: sessionStartPayload(dir),
	})
	assert.equal(started.code, 0)
	const parsed = JSON.parse(started.out) as {
		hookSpecificOutput: { hookEventName: string; additionalContext: string }
	}
	assert.ok(parsed.hookSpecificOutput.additionalContext.includes("trigger: auto"))
})

test("precompact with garbage stdin still exits 0 and prints nothing", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const result = await devos(["hook", "precompact"], {
		cwd: dir,
		storage,
		stdin: "this is not json {{{",
	})
	assert.equal(result.code, 0)
	assert.equal(result.out, "")
})

test("precompact with no stdin at all still exits 0", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const result = await devos(["hook", "precompact"], { cwd: dir, storage, stdin: "" })
	assert.equal(result.code, 0)
	assert.equal(result.out, "")
})

test("sessionstart after a snapshot emits hook JSON containing the snapshot", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const payload = JSON.stringify({ ...JSON.parse(PRECOMPACT_PAYLOAD), cwd: dir })
	await devos(["hook", "precompact"], { cwd: dir, storage, stdin: payload })

	const started = await devos(["hook", "sessionstart"], {
		cwd: dir,
		storage,
		stdin: sessionStartPayload(dir),
	})
	assert.equal(started.code, 0)
	const parsed = JSON.parse(started.out) as {
		hookSpecificOutput: { hookEventName: string; additionalContext: string }
	}
	assert.equal(parsed.hookSpecificOutput.hookEventName, "SessionStart")
	const context = parsed.hookSpecificOutput.additionalContext
	assert.ok(context.includes("Last session snapshot"))
	assert.ok(context.includes("trigger: auto"))
	assert.ok(context.includes("/tmp/transcripts/sess-hooks-1.jsonl"))
	assert.ok(context.includes("Knowledge graph:"))
})

test("sessionstart with no memory prints nothing and exits 0", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const started = await devos(["hook", "sessionstart"], {
		cwd: dir,
		storage,
		stdin: sessionStartPayload(dir),
	})
	assert.equal(started.code, 0)
	assert.equal(started.out, "")
})

test("sessionstart surfaces remembered project notes alongside the snapshot", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const remembered = await devos(["remember", dir, "deploys happen on Fridays"], {
		cwd: dir,
		storage,
	})
	assert.equal(remembered.code, 0)
	const payload = JSON.stringify({ ...JSON.parse(PRECOMPACT_PAYLOAD), cwd: dir })
	await devos(["hook", "precompact"], { cwd: dir, storage, stdin: payload })

	const started = await devos(["hook", "sessionstart"], {
		cwd: dir,
		storage,
		stdin: sessionStartPayload(dir),
	})
	assert.equal(started.code, 0)
	const parsed = JSON.parse(started.out) as {
		hookSpecificOutput: { additionalContext: string }
	}
	assert.ok(parsed.hookSpecificOutput.additionalContext.includes("deploys happen on Fridays"))
})

test("hooks prints the manual-install snippet", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const result = await devos(["hooks"], { cwd: dir, storage })
	assert.equal(result.code, 0)
	assert.ok(result.out.includes("npx -y devos-os hook precompact"))
	assert.ok(result.out.includes("npx -y devos-os hook sessionstart"))
	assert.ok(result.out.includes('"matcher": "compact"'))
	assert.ok(result.out.includes('"matcher": "startup"'))
})

test("hooks install creates settings, preserves unrelated settings, and is idempotent", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const claudeDir = path.join(dir, ".claude")
	await mkdir(claudeDir, { recursive: true })
	const settingsPath = path.join(claudeDir, "settings.json")
	await writeFile(
		settingsPath,
		`${JSON.stringify(
			{
				permissions: { allow: ["Bash(npm test)"] },
				hooks: {
					Notification: [
						{ hooks: [{ type: "command", command: "echo notify" }] },
					],
				},
			},
			null,
			2,
		)}\n`,
		"utf8",
	)

	const first = await devos(["hooks", "install"], { cwd: dir, storage })
	assert.equal(first.code, 0)
	const afterFirst = await readFile(settingsPath, "utf8")
	const settings = JSON.parse(afterFirst) as {
		permissions: { allow: string[] }
		hooks: Record<
			string,
			Array<{ matcher?: string; hooks: Array<{ type: string; command: string }> }>
		>
	}
	// Unrelated settings and other hooks survive untouched.
	assert.deepEqual(settings.permissions, { allow: ["Bash(npm test)"] })
	assert.equal(settings.hooks["Notification"]?.[0]?.hooks[0]?.command, "echo notify")
	// Both DevOS events are wired.
	assert.equal(settings.hooks["PreCompact"]?.length, 1)
	assert.equal(
		settings.hooks["PreCompact"]?.[0]?.hooks[0]?.command,
		"npx -y devos-os hook precompact",
	)
	const matchers = (settings.hooks["SessionStart"] ?? []).map((entry) => entry.matcher)
	assert.deepEqual(matchers, ["compact", "startup"])
	for (const entry of settings.hooks["SessionStart"] ?? []) {
		assert.equal(entry.hooks[0]?.command, "npx -y devos-os hook sessionstart")
	}

	// Second run: byte-identical file, no duplicates.
	const second = await devos(["hooks", "install"], { cwd: dir, storage })
	assert.equal(second.code, 0)
	const afterSecond = await readFile(settingsPath, "utf8")
	assert.equal(afterSecond, afterFirst)
})

test("hooks install creates .claude/settings.json from scratch", async () => {
	const dir = await fixture(PROJECT_FILES)
	const storage = await storageDir()
	const result = await devos(["hooks", "install"], { cwd: dir, storage })
	assert.equal(result.code, 0)
	const settings = JSON.parse(
		await readFile(path.join(dir, ".claude", "settings.json"), "utf8"),
	) as { hooks: Record<string, unknown[]> }
	assert.equal(settings.hooks["PreCompact"]?.length, 1)
	assert.equal(settings.hooks["SessionStart"]?.length, 2)
})
