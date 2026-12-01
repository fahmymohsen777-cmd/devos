/**
 * `devos watch <path>` — live understanding.
 *
 * Watches the project tree and re-runs the deterministic scan (debounced)
 * whenever files change, printing the fresh summary and the scan change-set
 * size each round. Ctrl+C stops. Storage/memory stay durable, so anything
 * learned during the session persists for later `ask`/`pack` calls.
 */

import { watch } from "node:fs"

import type { Command } from "commander"

import { isErr } from "@devos/kernel"

import { buildEngine } from "../composition.js"
import { CliError, EXIT, Logger, color } from "../utils/index.js"

interface WatchOptions {
	readonly debounce?: string
}

/** Register the `watch` command on the given program. */
export function registerWatchCommand(program: Command, logger: Logger): void {
	program
		.command("watch")
		.description("Watch a project and re-scan on every change (debounced)")
		.argument("<path>", "path to the project root")
		.option("--debounce <ms>", "quiet period before re-scanning", "400")
		.action(async (targetPath: string, options: WatchOptions) => {
			const engine = buildEngine()
			const debounceMs = Number.parseInt(options.debounce ?? "400", 10) || 400

			const runScan = async (label: string): Promise<void> => {
				const understood = await engine.understand(targetPath)
				if (isErr(understood)) {
					logger.error(`${label}: ${understood.error.message}`)
					return
				}
				const report = understood.value
				logger.info(
					`${label}: ${color.bold(report.project.name)} — ${report.fileCount} files, languages ${report.languages.join(", ") || "none"}, fingerprint ${report.fingerprint.slice(0, 12)}…`,
				)
			}

			await runScan("Initial scan")
			logger.info("Watching for changes… (Ctrl+C to stop)")

			let timer: NodeJS.Timeout | undefined
			let running = false
			let pending = false
			const schedule = (): void => {
				if (timer !== undefined) clearTimeout(timer)
				timer = setTimeout(() => {
					void (async () => {
						if (running) {
							pending = true
							return
						}
						running = true
						await runScan("Change detected")
						running = false
						if (pending) {
							pending = false
							schedule()
						}
					})()
				}, debounceMs)
			}

			const watcher = watch(targetPath, { recursive: true }, (_event, filename) => {
				if (filename !== null && shouldIgnore(String(filename))) return
				schedule()
			})
			watcher.on("error", (cause) => {
				throw new CliError(`Watcher failed: ${cause.message}`, EXIT.ERROR)
			})

			await new Promise<void>((resolvePromise) => {
				const stop = (): void => {
					watcher.close()
					resolvePromise()
				}
				process.once("SIGINT", stop)
				process.once("SIGTERM", stop)
			})
			logger.info("Watch stopped.")
		})
}

function shouldIgnore(filename: string): boolean {
	const parts = filename.split(/[\\/]/)
	return parts.some(
		(part) =>
			part === "node_modules" || part === ".git" || part === ".devos" || part === "dist",
	)
}
