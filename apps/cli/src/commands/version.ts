/**
 * `devos version` — print version and environment information.
 *
 * Complements Commander's built-in `--version` flag with a richer, scannable
 * report that also surfaces the linked scanner engine version and the host
 * runtime, which is invaluable in bug reports.
 */

import type { Command } from "commander"

import { color, formatInteger, table } from "../utils/index.js"
import { readCliMeta, readScannerVersion } from "../meta.js"

/** Register the `version` command on the given program. */
export function registerVersionCommand(program: Command): void {
	program
		.command("version")
		.description("Print DevOS CLI, engine and runtime versions")
		.option("--json", "emit version information as JSON on stdout")
		.action(async (options: { json?: boolean }) => {
			const [meta, scannerVersion] = await Promise.all([
				readCliMeta(),
				readScannerVersion(),
			])
			const info = {
				cli: meta.version,
				scanner: scannerVersion,
				node: process.versions.node,
				v8: process.versions.v8,
				platform: `${process.platform} ${process.arch}`,
			}
			if (options.json === true) {
				process.stdout.write(`${JSON.stringify(info, null, 2)}\n`)
				return
			}
			process.stdout.write(
				`${color.bold(color.cyan("DevOS"))} ${color.bold(info.cli)}\n`,
			)
			process.stdout.write(
				`${table([
					["CLI", info.cli],
					["Scanner engine", info.scanner],
					["Node.js", info.node],
					["V8", info.v8],
					["Platform", info.platform],
				])}\n`,
			)
		})
}

/** Exported for reuse by other surfaces (kept intentionally trivial). */
export function formatCount(value: number): string {
	return formatInteger(value)
}
