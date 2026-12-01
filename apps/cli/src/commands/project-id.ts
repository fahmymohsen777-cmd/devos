/**
 * Stable project identity for the AI-facing commands.
 *
 * v1.0 keyed Knowledge and Memory by the scan fingerprint — a SHA-256 of
 * every file's content. That made memory "persistent" only until the next
 * edit: change one line and the project id changed with it, orphaning every
 * remembered note. v1.1 fixes the identity model:
 *
 *  - The project id lives in `<root>/.devos/project.json`, created once and
 *    read back forever after. It never depends on file contents.
 *  - On first run (no file yet) the id is derived deterministically from the
 *    git remote URL + the absolute path, then persisted. The derivation is
 *    stable even if the file cannot be written.
 *  - The fingerprint keeps its proper job: detecting that content changed.
 *
 * Memory written by v1.0 under a fingerprint-derived id is migrated on first
 * contact: if a snapshot exists under the legacy id for the *current*
 * fingerprint and none exists under the stable id yet, it is copied across.
 */

import { execFile } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdir, readFile, writeFile } from "node:fs/promises"
import path from "node:path"
import { promisify } from "node:util"

import type { StoragePort } from "@devos/contracts"
import type { MemoryRecord, ProjectId } from "@devos/domain"
import { isErr } from "@devos/kernel"

const execFileAsync = promisify(execFile)

/** The legacy (v1.0) fingerprint-derived project id, kept for migration. */
export function stableProjectId(fingerprint: string): ProjectId {
	const clean = fingerprint.replace(/[^A-Za-z0-9]/g, "").slice(0, 24)
	return `project_${clean}` as ProjectId
}

function idFromSeed(seed: string): ProjectId {
	const digest = createHash("sha256").update(seed).digest("hex").slice(0, 24)
	return `project_${digest}` as ProjectId
}

async function gitRemote(rootPath: string): Promise<string | undefined> {
	try {
		const { stdout } = await execFileAsync(
			"git",
			["-C", rootPath, "remote", "get-url", "origin"],
			{ timeout: 3000 },
		)
		const url = stdout.trim()
		return url.length > 0 ? url : undefined
	} catch {
		return undefined
	}
}

interface ProjectIdFile {
	readonly id: string
	readonly version: 1
	readonly createdAt: string
}

/**
 * Resolve the stable project id for the repo at `rootPath`, creating and
 * persisting `.devos/project.json` on first contact. Never throws: identity
 * resolution is fail-soft and falls back to the deterministic derivation.
 */
export async function resolveProjectId(rootPath: string): Promise<ProjectId> {
	const idFile = path.join(rootPath, ".devos", "project.json")
	try {
		const parsed = JSON.parse(await readFile(idFile, "utf8")) as Partial<ProjectIdFile>
		if (typeof parsed.id === "string" && parsed.id.startsWith("project_")) {
			return parsed.id as ProjectId
		}
	} catch {
		// No (readable) id file yet — derive and persist below.
	}

	const remote = await gitRemote(rootPath)
	const seed = remote !== undefined ? `remote:${remote}` : `path:${path.resolve(rootPath)}`
	const id = idFromSeed(seed)

	try {
		await mkdir(path.dirname(idFile), { recursive: true })
		const record: ProjectIdFile = { id, version: 1, createdAt: new Date().toISOString() }
		await writeFile(idFile, `${JSON.stringify(record, null, 2)}\n`, "utf8")
	} catch {
		// Read-only tree: the derivation above is deterministic, so the id is
		// still stable across runs from the same path / remote.
	}
	return id
}

/**
 * One-time migration of v1.0 memory: copy the snapshot stored under the
 * legacy fingerprint-derived id to the stable id, rewriting each record's
 * projectId. No-op when the legacy id equals the stable id, when a stable
 * snapshot already exists, or when there is nothing to migrate.
 */
export async function migrateLegacyMemory(
	storage: StoragePort,
	legacyId: ProjectId,
	stableId: ProjectId,
): Promise<void> {
	if (legacyId === stableId) return
	try {
		const existing = await storage.load<readonly MemoryRecord[]>(`memory:${stableId}`)
		if (!isErr(existing) && existing.value.value.length > 0) return
		const legacy = await storage.load<readonly MemoryRecord[]>(`memory:${legacyId}`)
		if (isErr(legacy) || legacy.value.value.length === 0) return
		const moved = legacy.value.value.map((record) => ({ ...record, projectId: stableId }))
		await storage.save(`memory:${stableId}`, moved)
	} catch {
		// Migration is best-effort; a failure must never break the command.
	}
}

/** Resolve the stable id and migrate any v1.0 memory for this project. */
export async function resolveProjectIdWithMigration(
	rootPath: string,
	fingerprint: string,
	storage: StoragePort,
): Promise<ProjectId> {
	const id = await resolveProjectId(rootPath)
	await migrateLegacyMemory(storage, stableProjectId(fingerprint), id)
	return id
}
