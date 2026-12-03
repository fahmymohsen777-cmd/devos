/**
 * `devos analyze <path>` — a deeper, human-readable report over a real scan.
 *
 * Like `scan`, this command owns no analysis logic: it runs the existing
 * {@link Scanner} once (via {@link runScan}) and presents the facts the engine
 * already produced — composition, graphs, dependencies, version control,
 * per-stage performance and diagnostics.
 */

import type { ScannerResult } from "@devos/scanner"
import type { Command } from "commander"

import {
	Logger,
	color,
	formatBytes,
	formatDuration,
	formatInteger,
	section,
	symbols,
	table,
} from "../utils/index.js"
import {
	printScanSummary,
	runScan,
	type ScanCommandOptions,
} from "./scan.js"

/** Register the `analyze` command on the given program. */
export function registerAnalyzeCommand(program: Command, logger: Logger): void {
	program
		.command("analyze")
		.description("Scan a project and print an in-depth analytical report")
		.argument("<path>", "path to the project root to analyze")
		.option("--json", "emit the full scan result as JSON on stdout")
		.option("--incremental", "reuse caches and analyse only changed files")
		.option(
			"--ignore <glob...>",
			"extra ignore patterns layered on the project's own ignore rules",
		)
		.option("--max-depth <n>", "maximum traversal depth (default: unlimited)")
		.option("--cache-dir <dir>", "directory for persistent scan caches")
		.action(async (targetPath: string, options: ScanCommandOptions) => {
			const result = await runScan(targetPath, options, logger)
			if (options.json === true) {
				process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
				return
			}
			printScanSummary(targetPath, result)
			printAnalysis(result)
		})
}

function printAnalysis(result: ScannerResult): void {
	const out = process.stdout

	out.write(`${section("Composition")}\n`)
	out.write(`${table(compositionRows(result))}\n`)

	out.write(`${section("Languages")}\n`)
	out.write(`${table(countRows(result.metadata.languageCounts))}\n`)

	out.write(`${section("Graph")}\n`)
	out.write(`${table(graphRows(result))}\n`)

	out.write(`${section("Dependencies")}\n`)
	out.write(`${table(dependencyRows(result))}\n`)

	out.write(`${section("Version Control")}\n`)
	out.write(`${table(gitRows(result))}\n`)

	out.write(`${section("Performance")}\n`)
	out.write(`${table(performanceRows(result))}\n`)

	out.write(`${section("Diagnostics")}\n`)
	out.write(`${renderDiagnostics(result)}\n`)
}

function compositionRows(result: ScannerResult): Array<[string, string]> {
	const rows: Array<[string, string]> = [
		["Files", formatInteger(result.metadata.fileCount)],
		["Directories", formatInteger(result.metadata.directoryCount)],
		["Total size", formatBytes(result.metadata.totalSizeBytes)],
	]
	for (const [kind, count] of sortedEntries(result.metadata.classificationCounts)) {
		rows.push([`  ${kind}`, formatInteger(count)])
	}
	return rows
}

function countRows(counts: Readonly<Record<string, number>>): Array<[string, string]> {
	const entries = sortedEntries(counts)
	if (entries.length === 0) return [[color.dim("none detected"), ""]]
	return entries.map(([key, value]) => [key, formatInteger(value)])
}

function graphRows(result: ScannerResult): Array<[string, string]> {
	const internalImports = result.imports.filter((edge) => edge.to.kind === "internal").length
	const externalImports = result.imports.length - internalImports
	// v1.5 (live-demo issue #3): the raw scan counts every occurrence,
	// while the Knowledge Graph (and therefore `pack` / `ask`) counts
	// unique symbols (by file#name) and unique import edges (by
	// from->to). Show both, labelled, so the commands can never appear
	// to contradict each other.
	const uniqueSymbols = new Set(
		result.symbols.map((symbol) => `${String(symbol.provenance.file)}#${symbol.name}`),
	).size
	const uniqueImports = new Set(
		result.imports.map(
			(edge) =>
				`${String(edge.from)}->${edge.to.kind === "internal" ? String(edge.to.path) : edge.to.specifier}`,
		),
	).size
	return [
		["Symbols (raw occurrences)", formatInteger(result.symbols.length)],
		["Symbols (unique, as in pack/ask)", formatInteger(uniqueSymbols)],
		["Imports (raw edges)", formatInteger(result.imports.length)],
		["  internal", formatInteger(internalImports)],
		["  external", formatInteger(externalImports)],
		["Imports (unique edges, as in pack/ask)", formatInteger(uniqueImports)],
		["Exports", formatInteger(result.exports.length)],
	]
}

function dependencyRows(result: ScannerResult): Array<[string, string]> {
	const dependencies = result.dependencyGraph.dependencies
	if (dependencies.length === 0) return [[color.dim("none discovered"), ""]]
	const byKind = new Map<string, number>()
	for (const dependency of dependencies) {
		byKind.set(dependency.kind, (byKind.get(dependency.kind) ?? 0) + 1)
	}
	const rows: Array<[string, string]> = [["Total", formatInteger(dependencies.length)]]
	for (const [kind, count] of [...byKind.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
		rows.push([`  ${kind}`, formatInteger(count)])
	}
	return rows
}

function gitRows(result: ScannerResult): Array<[string, string]> {
	return [
		["Repository", result.git.isRepository ? color.green("yes") : color.dim("no")],
		["Tracked files", formatInteger(result.git.tracked.length)],
	]
}

function performanceRows(result: ScannerResult): Array<[string, string]> {
	const rows: Array<[string, string]> = []
	for (const [stage, ms] of sortedEntries(result.performanceMetrics.stages)) {
		rows.push([stage, formatDuration(ms)])
	}
	rows.push([color.bold("total"), color.bold(formatDuration(result.performanceMetrics.totalMs))])
	return rows
}

function renderDiagnostics(result: ScannerResult): string {
	if (result.diagnostics.length === 0) {
		return `  ${color.green(symbols.success)} no diagnostics`
	}
	return result.diagnostics
		.map((diagnostic) => {
			const marker =
				diagnostic.severity === "error"
					? color.red(symbols.error)
					: diagnostic.severity === "warning"
						? color.yellow(symbols.warning)
						: color.blue(symbols.info)
			return `  ${marker} ${color.gray(`[${diagnostic.code}]`)} ${diagnostic.message}`
		})
		.join("\n")
}

function sortedEntries(
	record: Readonly<Record<string, number>>,
): Array<[string, number]> {
	return Object.entries(record).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}
