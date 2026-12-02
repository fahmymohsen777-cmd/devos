/**
 * Claude Code hooks — survive auto-compaction (v1.4).
 *
 * Claude Code's auto-compact replaces the whole conversation with a summary;
 * fine detail from earlier in the session is lost, and the agent resumes from
 * the summary alone. DevOS keeps project memory on disk, outside the chat —
 * these commands wire the two together through Claude Code's hook events:
 *
 *  - `devos hook precompact` — the `PreCompact` hook. Claude Code runs it
 *    right before compaction (manual or auto). It saves a session snapshot —
 *    timestamp, trigger, session id, transcript path, and a short git state
 *    summary — into the project's DevOS store, through the same FileStorage
 *    boundary Project Memory persists through.
 *  - `devos hook sessionstart` — the `SessionStart` hook (installed for the
 *    `compact` and `startup` sources). It prints the hook JSON whose
 *    `additionalContext` is a compact recall briefing: the latest snapshot,
 *    the top project memories, and a one-line knowledge-graph summary — so a
 *    fresh or freshly-compacted session starts from facts, not amnesia.
 *  - `devos hooks install` — merge the two hook entries into
 *    `./.claude/settings.json` without clobbering existing settings or other
 *    hooks, idempotently. `devos hooks` with no argument prints the same
 *    snippet for manual installation.
 *
 * Hook entry points are fail-soft by contract: a hook must never break the
 * host tool, so both swallow every error, print nothing on failure, and
 * always exit 0.
 */

import { execFile } from "node:child_process"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"

import type { Command } from "commander"

import type { StoragePort } from "@devos/contracts"
import type { ProjectId } from "@devos/domain"
import { isErr } from "@devos/kernel"

import { buildEngine } from "../composition.js"
import type { CoreEngine } from "@devos/core"
import { CliError, EXIT, Logger, color } from "../utils/index.js"
import { resolveProjectId } from "./project-id.js"

const execFileAsync = promisify(execFile)

const PRECOMPACT_COMMAND = "npx -y devos-os hook precompact"
const SESSIONSTART_COMMAND = "npx -y devos-os hook sessionstart"

/** Snapshots retained per project (oldest dropped first). */
const MAX_SNAPSHOTS = 10
/** Memories shown in a SessionStart briefing. */
const MAX_MEMORIES = 8
/** Briefing caps: a briefing, not a data dump. */
const MAX_BRIEFING_LINES = 110
const MAX_BRIEFING_CHARS = 6000

// ---------------------------------------------------------------------------
// Session snapshots — stored through the shared storage boundary.
// ---------------------------------------------------------------------------

export interface SessionSnapshot {
	readonly savedAt: string
	/** What triggered compaction: "auto" | "manual" | "unknown". */
	readonly trigger: string
	readonly cwd: string
	readonly sessionId?: string
	readonly transcriptPath?: string
	readonly git?: {
		readonly branch: string
		readonly dirtyFiles: number
	}
}

function sessionsKey(projectId: ProjectId): string {
	return `sessions:${projectId}`
}

async function loadSnapshots(
	storage: StoragePort,
	projectId: ProjectId,
): Promise<SessionSnapshot[]> {
	try {
		const loaded = await storage.load<readonly SessionSnapshot[]>(sessionsKey(projectId))
		if (isErr(loaded) || !Array.isArray(loaded.value.value)) return []
		return loaded.value.value.filter(
			(s): s is SessionSnapshot =>
				typeof s === "object" && s !== null && typeof s.savedAt === "string",
		)
	} catch {
		return []
	}
}

// ---------------------------------------------------------------------------
// Hook payload handling — stdin JSON, tolerated in any shape.
// ---------------------------------------------------------------------------

type HookPayload = Readonly<Record<string, unknown>>

/** Read and parse the hook JSON Claude Code pipes on stdin. Never throws. */
async function readHookPayload(): Promise<HookPayload> {
	try {
		if (process.stdin.isTTY === true) return {}
		const chunks: Buffer[] = []
		for await (const chunk of process.stdin) {
			chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)))
		}
		const raw = Buffer.concat(chunks).toString("utf8").trim()
		if (raw.length === 0) return {}
		const parsed: unknown = JSON.parse(raw)
		if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
			return parsed as HookPayload
		}
		return {}
	} catch {
		return {}
	}
}

function payloadString(payload: HookPayload, key: string): string | undefined {
	const value = payload[key]
	return typeof value === "string" && value.length > 0 ? value : undefined
}

/**
 * Enter the project directory the hook fired for. Claude Code runs hooks
 * with the project root as cwd and also reports it in the payload; entering
 * it explicitly makes the storage directory (cwd-relative by composition)
 * resolve inside the project even when the caller's cwd differs.
 */
function enterProject(payload: HookPayload): string {
	const cwd = payloadString(payload, "cwd") ?? process.cwd()
	try {
		process.chdir(cwd)
	} catch {
		// Not a readable directory — stay where we are; everything downstream
		// is fail-soft.
	}
	return cwd
}

/** Short git state (branch + dirty file count), or undefined outside a repo. */
async function gitState(cwd: string): Promise<SessionSnapshot["git"]> {
	try {
		const branch = await execFileAsync("git", ["-C", cwd, "rev-parse", "--abbrev-ref", "HEAD"], {
			timeout: 2000,
		})
		const status = await execFileAsync("git", ["-C", cwd, "status", "--porcelain"], {
			timeout: 2000,
		})
		const dirtyFiles = status.stdout
			.split("\n")
			.filter((line) => line.trim().length > 0).length
		return { branch: branch.stdout.trim() || "HEAD", dirtyFiles }
	} catch {
		return undefined
	}
}

// ---------------------------------------------------------------------------
// `devos hook precompact`
// ---------------------------------------------------------------------------

async function runPreCompact(): Promise<void> {
	try {
		const payload = await readHookPayload()
		const cwd = enterProject(payload)
		const engine = buildEngine()
		const projectId = await resolveProjectId(cwd)
		const git = await gitState(cwd)
		const sessionId = payloadString(payload, "session_id")
		const transcriptPath = payloadString(payload, "transcript_path")
		const snapshot: SessionSnapshot = {
			savedAt: new Date().toISOString(),
			trigger: payloadString(payload, "trigger") ?? "unknown",
			cwd,
			...(sessionId !== undefined ? { sessionId } : {}),
			...(transcriptPath !== undefined ? { transcriptPath } : {}),
			...(git !== undefined ? { git } : {}),
		}
		const storage = engine.dependencies.storage
		const existing = await loadSnapshots(storage, projectId)
		await storage.save(sessionsKey(projectId), [...existing, snapshot].slice(-MAX_SNAPSHOTS))
	} catch {
		// A hook must never break the host tool: fail soft, stay silent.
	}
}

// ---------------------------------------------------------------------------
// `devos hook sessionstart`
// ---------------------------------------------------------------------------

/** One-line knowledge-graph summary, or undefined when it cannot be built. */
async function graphSummaryLine(
	engine: CoreEngine,
	cwd: string,
	projectId: ProjectId,
): Promise<string | undefined> {
	try {
		const understood = await engine.understand(cwd)
		if (isErr(understood)) return undefined
		const report = understood.value
		const stableReport = { ...report, project: { ...report.project, id: projectId } }
		const built = await engine.dependencies.knowledge.build(stableReport)
		if (isErr(built)) return undefined
		const graph = built.value
		const count = (kind: string): number => graph.nodes.filter((n) => n.kind === kind).length
		return (
			`Knowledge graph: ${count("file")} files, ${count("symbol")} symbols, ` +
			`${count("dependency")} dependencies, ${graph.relationships.length} relationships. ` +
			`Query it with \`devos ask\` or the DevOS MCP tools.`
		)
	} catch {
		return undefined
	}
}

async function runSessionStart(): Promise<void> {
	try {
		const payload = await readHookPayload()
		const cwd = enterProject(payload)
		const engine = buildEngine()
		const projectId = await resolveProjectId(cwd)
		const storage = engine.dependencies.storage

		const snapshots = await loadSnapshots(storage, projectId)
		const latest = snapshots[snapshots.length - 1]
		const recalled = await engine.dependencies.memory.recall({ projectId })
		const memories = isErr(recalled) ? [] : recalled.value

		// Nothing worth injecting: stay silent (and skip the graph scan).
		if (latest === undefined && memories.length === 0) return

		const lines: string[] = [
			"## DevOS — project memory restored",
			"",
			"This briefing comes from the project's on-disk DevOS memory, which survives compaction and new sessions.",
		]
		if (latest !== undefined) {
			lines.push("", "Last session snapshot (saved by the PreCompact hook):")
			lines.push(`- saved at ${latest.savedAt} — compaction trigger: ${latest.trigger}`)
			if (latest.git !== undefined) {
				lines.push(
					`- git: branch ${latest.git.branch}, ${latest.git.dirtyFiles} uncommitted file(s) at snapshot time`,
				)
			}
			if (latest.transcriptPath !== undefined) {
				lines.push(`- previous transcript: ${latest.transcriptPath}`)
			}
		}
		if (memories.length > 0) {
			lines.push("", "Project memory (top notes):")
			for (const record of memories.slice(0, MAX_MEMORIES)) {
				lines.push(`- [${record.kind}] ${record.summary}`)
			}
			if (memories.length > MAX_MEMORIES) {
				lines.push(`- …and ${memories.length - MAX_MEMORIES} more (see \`devos recall\`)`)
			}
		}
		const graphLine = await graphSummaryLine(engine, cwd, projectId)
		if (graphLine !== undefined) lines.push("", graphLine)

		// Keep the briefing a briefing: cap lines, then characters.
		let briefing = lines.slice(0, MAX_BRIEFING_LINES).join("\n")
		if (briefing.length > MAX_BRIEFING_CHARS) {
			briefing = `${briefing.slice(0, MAX_BRIEFING_CHARS)}\n… (briefing trimmed by DevOS)`
		}
		if (briefing.trim().length === 0) return

		process.stdout.write(
			`${JSON.stringify({
				hookSpecificOutput: {
					hookEventName: "SessionStart",
					additionalContext: briefing,
				},
			})}\n`,
		)
	} catch {
		// Fail soft: print nothing, exit 0.
	}
}

// ---------------------------------------------------------------------------
// `devos hooks [install]` — .claude/settings.json management.
// ---------------------------------------------------------------------------

interface ClaudeHookCommand {
	readonly type: "command"
	readonly command: string
}

interface ClaudeHookEntry {
	readonly matcher?: string
	readonly hooks: readonly ClaudeHookCommand[]
}

/** The hook entries DevOS manages, keyed by Claude Code event name. */
function desiredHookEntries(): Readonly<Record<string, readonly ClaudeHookEntry[]>> {
	return {
		PreCompact: [{ hooks: [{ type: "command", command: PRECOMPACT_COMMAND }] }],
		SessionStart: [
			{ matcher: "compact", hooks: [{ type: "command", command: SESSIONSTART_COMMAND }] },
			{ matcher: "startup", hooks: [{ type: "command", command: SESSIONSTART_COMMAND }] },
		],
	}
}

/** True when an existing settings entry already runs the given command. */
function entryRunsCommand(entry: unknown, command: string): boolean {
	if (typeof entry !== "object" || entry === null) return false
	const hooks = (entry as { hooks?: unknown }).hooks
	if (!Array.isArray(hooks)) return false
	return hooks.some(
		(hook) =>
			typeof hook === "object" &&
			hook !== null &&
			(hook as { command?: unknown }).command === command,
	)
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value)
}

async function installHooks(logger: Logger): Promise<void> {
	const settingsPath = path.join(process.cwd(), ".claude", "settings.json")
	let settings: Record<string, unknown> = {}
	let existed = false
	try {
		const raw = await readFile(settingsPath, "utf8")
		existed = true
		const parsed: unknown = JSON.parse(raw)
		if (!isPlainObject(parsed)) {
			throw new CliError(
				`${settingsPath} does not contain a JSON object; refusing to overwrite it.`,
				EXIT.ERROR,
			)
		}
		settings = parsed
	} catch (cause) {
		if (cause instanceof CliError) throw cause
		if ((cause as NodeJS.ErrnoException).code !== "ENOENT") {
			throw new CliError(
				`${settingsPath} exists but is not valid JSON; refusing to overwrite it. Fix it by hand, then re-run.`,
				EXIT.ERROR,
			)
		}
	}

	const hooksObject: Record<string, unknown> = isPlainObject(settings["hooks"])
		? { ...(settings["hooks"] as Record<string, unknown>) }
		: {}

	const added: string[] = []
	const already: string[] = []
	for (const [event, entries] of Object.entries(desiredHookEntries())) {
		const command = event === "PreCompact" ? PRECOMPACT_COMMAND : SESSIONSTART_COMMAND
		const existing: unknown[] = Array.isArray(hooksObject[event])
			? [...(hooksObject[event] as unknown[])]
			: []
		const present = existing.some((entry) => entryRunsCommand(entry, command))
		// Drop any of our previous entries, then append the canonical ones:
		// the result is stable, so re-running changes nothing (idempotent).
		const kept = existing.filter((entry) => !entryRunsCommand(entry, command))
		hooksObject[event] = [...kept, ...entries]
		if (present) already.push(event)
		else added.push(event)
	}
	settings["hooks"] = hooksObject

	await mkdir(path.dirname(settingsPath), { recursive: true })
	await writeFile(settingsPath, `${JSON.stringify(settings, null, 2)}\n`, "utf8")

	logger.success(
		`${existed ? "Updated" : "Created"} ${color.bold(".claude/settings.json")} with the DevOS hooks:`,
	)
	for (const event of added) process.stdout.write(`  added:    ${event} -> ${eventCommand(event)}\n`)
	for (const event of already) {
		process.stdout.write(`  present:  ${event} -> ${eventCommand(event)} (unchanged)\n`)
	}
	process.stdout.write(
		`${color.dim("PreCompact saves a session snapshot to DevOS memory; SessionStart (compact/startup) restores a recall briefing.")}\n`,
	)
}

function eventCommand(event: string): string {
	return event === "PreCompact" ? PRECOMPACT_COMMAND : SESSIONSTART_COMMAND
}

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

/** Register the `hook` entry points and the `hooks` installer on the program. */
export function registerHookCommands(program: Command, logger: Logger): void {
	const hook = program
		.command("hook")
		.description("Claude Code hook entry points (invoked by Claude Code, not by hand)")
	hook
		.command("precompact")
		.description("PreCompact hook: snapshot the session into DevOS memory (always exits 0)")
		.action(async () => {
			await runPreCompact()
		})
	hook
		.command("sessionstart")
		.description("SessionStart hook: print a DevOS recall briefing as hook JSON (always exits 0)")
		.action(async () => {
			await runSessionStart()
		})

	const hooks = program
		.command("hooks")
		.description("Wire DevOS into Claude Code via .claude/settings.json hooks")
	hooks
		.command("install")
		.description("Create/merge the DevOS PreCompact + SessionStart hooks into ./.claude/settings.json")
		.action(async () => {
			await installHooks(logger)
		})
	hooks.action(() => {
		process.stdout.write(
			`${JSON.stringify({ hooks: desiredHookEntries() }, null, 2)}\n` +
				`${color.dim("Add this to .claude/settings.json — or run: devos hooks install")}\n`,
		)
	})
}
