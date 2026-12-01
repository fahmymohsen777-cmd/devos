/**
 * `devos scan <path>` — run a real, deterministic scan of a project.
 *
 * This command is a thin composition root: it translates CLI flags into a
 * {@link ScanOptions} object, drives the existing {@link Scanner} from
 * `@devos/scanner`, and renders the result. It contains **no** scanning,
 * parsing, or detection logic of its own — all substance lives in the engine.
 */

import path from "node:path"

import {
	Scanner,
	InvalidProjectPathError,
	ScanCancelledError,
} from "@devos/scanner"
import type {
	ScanOptions,
	ScanProgressEvent,
	ScannerResult,
} from "@devos/scanner"
import type { Command } from "commander"

import {
	CliError,
	EXIT,
	Logger,
	Spinner,
	box,
	color,
	formatDuration,
	formatInteger,
	symbols,
} from "../utils/index.js"

/** Flags accepted by `scan` (and reused by `analyze`). */
export interface ScanCommandOptions {
	readonly json?: boolean
	readonly incremental?: boolean
	readonly ignore?: readonly string[]
	readonly maxDepth?: string
	readonly cacheDir?: string
}

const STAGE_LABELS: Record<string, string> = {
	validate: "Validating project path",
	ignore: "Loading ignore rules",
	traversal: "Traversing files",
	hash: "Hashing files",
	classify: "Classifying files",
	detect: "Detecting languages & frameworks",
	dependencies: "Resolving dependencies",
	ast: "Parsing sources",
	symbols: "Extracting symbols",
	graph: "Building graphs",
	metadata: "Collecting metadata",
	git: "Reading version control",
	emit: "Finalizing",
	finalize: "Finalizing",
}

function stageLabel(stage: string): string {
	return STAGE_LABELS[stage] ?? stage
}

/** Register the `scan` command on the given program. */
export function registerScanCommand(program: Command, logger: Logger): void {
	program
		.command("scan")
		.description("Scan a project and print a deterministic snapshot of its facts")
		.argument("<path>", "path to the project root to scan")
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
			printDiagnosticsHint(result, logger)
		})
}

/**
 * Execute a scan and return its immutable result. Shared by `scan` and
 * `analyze` so both surfaces drive the engine identically.
 */
export async function runScan(
	targetPath: string,
	options: ScanCommandOptions,
	logger: Logger,
): Promise<ScannerResult> {
	const projectRoot = resolveProjectRoot(targetPath)
	const interactive = options.json !== true
	const spinner = new Spinner(interactive)

	const scanner = new Scanner({
		onProgress: (event: ScanProgressEvent) => {
			if (event.phase === "start") {
				spinner.update(`${stageLabel(event.stage)}\u2026`)
			} else if (
				event.phase === "progress" &&
				event.index !== undefined &&
				event.total !== undefined
			) {
				spinner.update(
					`${stageLabel(event.stage)}\u2026 ${event.index}/${event.total}`,
				)
			}
		},
	})

	if (interactive) {
		logger.info(`Scanning ${color.bold(projectRoot)}`)
		spinner.start("Starting scan\u2026")
	}

	try {
		const result = await scanner.scan(projectRoot, buildScanOptions(options))
		spinner.stop()
		return result
	} catch (error) {
		spinner.stop()
		throw toCliError(error)
	}
}

/** Resolve a user-supplied path against the current working directory. */
export function resolveProjectRoot(targetPath: string): string {
	return path.resolve(process.cwd(), targetPath)
}

/** Derive a display name for a project from its root path. */
export function projectName(targetPath: string): string {
	const resolved = resolveProjectRoot(targetPath)
	return path.basename(resolved) || resolved
}

function buildScanOptions(options: ScanCommandOptions): ScanOptions {
	const scanOptions: {
		-readonly [K in keyof ScanOptions]?: ScanOptions[K]
	} = {}

	if (options.incremental === true) scanOptions.incremental = true
	if (options.ignore !== undefined && options.ignore.length > 0) {
		scanOptions.extraIgnore = options.ignore
	}
	if (options.cacheDir !== undefined) {
		scanOptions.cacheLocation = resolveProjectRoot(options.cacheDir)
	}
	if (options.maxDepth !== undefined) {
		const depth = Number.parseInt(options.maxDepth, 10)
		if (!Number.isInteger(depth) || depth < 0) {
			throw new CliError(
				`Invalid --max-depth value: "${options.maxDepth}" (expected a non-negative integer)`,
				EXIT.INVALID_USAGE,
			)
		}
		scanOptions.maxDepth = depth
	}
	return scanOptions
}

/** Render the headline scan summary requested by the product spec. */
export function printScanSummary(
	targetPath: string,
	result: ScannerResult,
): void {
	const name = projectName(targetPath)
	const languages =
		result.languages.length > 0
			? result.languages.join(", ")
			: color.dim("none detected")
	const frameworks =
		result.frameworks.length > 0
			? result.frameworks.map((framework) => framework.name).join(", ")
			: color.dim("none detected")

	const labels = [
		"Project",
		"Files Scanned",
		"Languages",
		"Frameworks",
		"Package Manager",
		"Workspace Type",
		"Scan Duration",
		"Project Fingerprint",
	]
	const width = Math.max(...labels.map((label) => label.length))
	const rows = [
		row("Project", color.white(name), width),
		row("Files Scanned", formatInteger(result.metadata.fileCount), width),
		row("Languages", languages, width),
		row("Frameworks", frameworks, width),
		row("Package Manager", result.packageManager, width),
		row("Workspace Type", result.workspaceType, width),
		row("Scan Duration", formatDuration(result.scanDuration), width),
		row("Project Fingerprint", color.dim(String(result.projectFingerprint.hash)), width),
	]

	process.stdout.write(`${box(`DevOS \u00B7 ${name}`, rows)}\n`)
}

function row(label: string, value: string, width: number): string {
	return `${color.gray(label.padEnd(width))}  ${value}`
}

function printDiagnosticsHint(result: ScannerResult, logger: Logger): void {
	const errors = result.diagnostics.filter((d) => d.severity === "error").length
	const warnings = result.diagnostics.filter((d) => d.severity === "warning").length
	if (errors === 0 && warnings === 0) {
		logger.success("Scan completed with no diagnostics.")
		return
	}
	const parts: string[] = []
	if (errors > 0) parts.push(`${errors} error${errors === 1 ? "" : "s"}`)
	if (warnings > 0) parts.push(`${warnings} warning${warnings === 1 ? "" : "s"}`)
	logger.warn(
		`${parts.join(", ")} \u2014 run ${color.bold(`devos analyze ${symbols.arrow}`)} for details.`,
	)
}

/** Normalize any thrown value into a user-facing {@link CliError}. */
export function toCliError(error: unknown): CliError {
	if (error instanceof CliError) return error
	if (error instanceof InvalidProjectPathError) {
		return new CliError(error.message, EXIT.ERROR)
	}
	if (error instanceof ScanCancelledError) {
		return new CliError(error.message, EXIT.CANCELLED)
	}
	const message = error instanceof Error ? error.message : String(error)
	return new CliError(message, EXIT.ERROR)
}
