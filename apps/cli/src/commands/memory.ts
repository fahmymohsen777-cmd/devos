/**
 * `devos remember <path> "<note>"` and `devos recall <path> [query]` — the
 * persistent Project Memory surface.
 *
 * Both commands identify the project by its stable id (persisted in
 * `.devos/project.json` since v1.1 — never by content fingerprint, so edits
 * cannot orphan memory), and MemoryService persists through the FileStorage
 * boundary wired in the composition root.
 */

import type { Command } from "commander"

import { confidence } from "@devos/domain"
import type { MemoryKind } from "@devos/domain"
import { isErr } from "@devos/kernel"

import { buildEngine } from "../composition.js"
import { CliError, EXIT, Logger, color } from "../utils/index.js"
import { runScan } from "./scan.js"
import { resolveProjectIdWithMigration } from "./project-id.js"

const KINDS: readonly MemoryKind[] = ["decision", "convention", "correction", "preference"]

interface RememberOptions {
	readonly kind?: string
	readonly confidence?: string
}

/** Register the `remember` and `recall` commands on the given program. */
export function registerMemoryCommands(program: Command, logger: Logger): void {
	program
		.command("remember")
		.description("Store a note in the project's persistent memory")
		.argument("<path>", "path to the project root")
		.argument("<note>", "the decision / convention / correction to remember")
		.option("--kind <kind>", "decision | convention | correction | preference", "decision")
		.option("--confidence <n>", "confidence in [0, 1]", "0.9")
		.action(async (targetPath: string, note: string, options: RememberOptions) => {
			const kind = (KINDS as readonly string[]).includes(options.kind ?? "")
				? (options.kind as MemoryKind)
				: "decision"
			const parsed = Number.parseFloat(options.confidence ?? "0.9")
			const level = Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0.9

			const result = await runScan(targetPath, {}, logger)
			const engine = buildEngine()
			const projectId = await resolveProjectIdWithMigration(
				targetPath,
				String(result.projectFingerprint.hash),
				engine.dependencies.storage,
			)
			const saved = await engine.dependencies.memory.remember({
				projectId,
				record: {
					projectId,
					kind,
					summary: note,
					confidence: confidence(level),
					provenance: { source: "cli", detail: "devos remember" },
				},
			})
			if (isErr(saved)) {
				throw new CliError(saved.error.message, EXIT.ERROR)
			}
			logger.success(`Remembered (${kind}) for ${result.project ? "this project" : "project"}: ${note}`)
			process.stdout.write(`${color.dim(`id: ${saved.value.id}`)}\n`)
		})

	program
		.command("recall")
		.description("Recall notes from the project's persistent memory")
		.argument("<path>", "path to the project root")
		.argument("[query]", "optional search words")
		.option("--json", "emit the records as JSON on stdout")
		.action(async (targetPath: string, query: string | undefined, options: { json?: boolean }) => {
			const result = await runScan(targetPath, {}, logger)
			const engine = buildEngine()
			const projectId = await resolveProjectIdWithMigration(
				targetPath,
				String(result.projectFingerprint.hash),
				engine.dependencies.storage,
			)
			const recalled = await engine.dependencies.memory.recall({
				projectId,
				...(query !== undefined ? { query } : {}),
			})
			if (isErr(recalled)) {
				throw new CliError(recalled.error.message, EXIT.ERROR)
			}
			if (options.json === true) {
				process.stdout.write(`${JSON.stringify(recalled.value, null, 2)}\n`)
				return
			}
			if (recalled.value.length === 0) {
				// v1.5 (live-demo issue #1): never claim "no memory stored"
				// when the store has records and only the query missed.
				// Count the project's memories with an unfiltered recall so
				// the two situations read differently.
				if (query !== undefined && query.trim().length > 0) {
					const all = await engine.dependencies.memory.recall({ projectId })
					const total = isErr(all) ? 0 : all.value.length
					if (total > 0) {
						logger.info(
							`No memory matched "${query}" — this project has ${total} stored ${total === 1 ? "memory" : "memories"}. Try a single distinctive word, or run recall without a query to list them all.`,
						)
						return
					}
				}
				logger.info("No memory stored for this project yet. Add some with: devos remember <path> \"<note>\"")
				return
			}
			for (const record of recalled.value) {
				process.stdout.write(
					`${color.bold(`[${record.kind}]`)} ${record.summary} ${color.dim(`(confidence ${record.confidence.toFixed(2)}, ${record.learnedAt.slice(0, 10)})`)}\n`,
				)
			}
		})
}
