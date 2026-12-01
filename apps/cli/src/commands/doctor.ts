/**
 * `devos doctor` — environment health checks and guided diagnosis.
 *
 * Doctor never mutates anything: it inspects the runtime, verifies that the
 * scanner engine is wired correctly, and reports a scannable pass/warn/fail
 * checklist. A failing hard check produces a non-zero exit code so CI can gate
 * on it; soft checks only warn.
 */

import { access, constants } from "node:fs/promises"
import { execFile } from "node:child_process"
import { promisify } from "node:util"

import { Scanner } from "@devos/scanner"
import type { Command } from "commander"

import {
	CliError,
	EXIT,
	Logger,
	color,
	symbols,
} from "../utils/index.js"
import { readScannerVersion } from "../meta.js"
import { buildEngine } from "../composition.js"

const execFileAsync = promisify(execFile)

const MINIMUM_NODE_MAJOR = 20

type CheckStatus = "pass" | "warn" | "fail"

interface CheckResult {
	readonly status: CheckStatus
	readonly detail: string
}

interface Check {
	readonly name: string
	/** Whether a failure is fatal (affects the exit code). Soft checks only warn. */
	readonly hard: boolean
	run(): Promise<CheckResult>
}

/** Register the `doctor` command on the given program. */
export function registerDoctorCommand(program: Command, logger: Logger): void {
	program
		.command("doctor")
		.description("Run environment health checks and report DevOS readiness")
		.option("--json", "emit the health report as JSON on stdout")
		.action(async (options: { json?: boolean }) => {
			const checks = buildChecks()
			const results = await Promise.all(
				checks.map(async (check) => ({ check, result: await runCheck(check) })),
			)

			if (options.json === true) {
				process.stdout.write(
					`${JSON.stringify(
						{
							checks: results.map(({ check, result }) => ({
								name: check.name,
								hard: check.hard,
								...result,
							})),
						},
						null,
						2,
					)}\n`,
				)
			} else {
				process.stdout.write(`${color.bold(color.cyan("DevOS Doctor"))}\n`)
				for (const { check, result } of results) {
					process.stdout.write(`${renderCheck(check, result)}\n`)
				}
			}

			const hardFailure = results.some(
				({ check, result }) => check.hard && result.status === "fail",
			)
			if (hardFailure) {
				throw new CliError(
					"One or more required health checks failed.",
					EXIT.ERROR,
				)
			}
			if (options.json !== true) {
				logger.success("All required checks passed.")
			}
		})
}

async function runCheck(check: Check): Promise<CheckResult> {
	try {
		return await check.run()
	} catch (error) {
		const message = error instanceof Error ? error.message : String(error)
		return { status: check.hard ? "fail" : "warn", detail: message }
	}
}

function buildChecks(): Check[] {
	return [
		{
			name: "Node.js runtime",
			hard: true,
			run: () => Promise.resolve(checkNodeVersion()),
		},
		{
			name: "Scanner engine",
			hard: true,
			run: () => Promise.resolve(checkScannerEngine()),
		},
		{
			name: "Core Engine",
			hard: true,
			run: () => Promise.resolve(checkCoreEngine()),
		},
		{
			name: "Core diagnostics",
			hard: false,
			run: checkCoreDiagnostics,
		},
		{
			name: "Scanner version",
			hard: false,
			run: checkScannerVersion,
		},
		{
			name: "Working directory access",
			hard: true,
			run: checkWorkingDirectory,
		},
		{
			name: "Git availability",
			hard: false,
			run: checkGit,
		},
	]
}

function checkNodeVersion(): CheckResult {
	const raw = process.versions.node
	const major = Number.parseInt(raw.split(".")[0] ?? "0", 10)
	if (major >= MINIMUM_NODE_MAJOR) {
		return { status: "pass", detail: `v${raw}` }
	}
	return {
		status: "fail",
		detail: `v${raw} (requires >= ${MINIMUM_NODE_MAJOR})`,
	}
}

function checkScannerEngine(): CheckResult {
	const scanner = new Scanner()
	if (typeof scanner.scan !== "function") {
		return { status: "fail", detail: "Scanner.scan is not callable" }
	}
	return { status: "pass", detail: "@devos/scanner instantiated" }
}

function checkCoreEngine(): CheckResult {
	const engine = buildEngine()
	if (typeof engine.understand !== "function") {
		return { status: "fail", detail: "CoreEngine.understand is not callable" }
	}
	return {
		status: "pass",
		detail: "@devos/core composed with all capabilities",
	}
}

async function checkCoreDiagnostics(): Promise<CheckResult> {
	const report = await buildEngine().inspect()
	if (!report.ok) {
		return { status: "warn", detail: report.error.message }
	}
	const failed = report.value.checks.filter((check) => check.status === "fail")
	if (failed.length > 0) {
		return { status: "warn", detail: `${failed.length} internal check(s) failing` }
	}
	return {
		status: "pass",
		detail: `${report.value.checks.length} internal checks healthy`,
	}
}

async function checkScannerVersion(): Promise<CheckResult> {
	const version = await readScannerVersion()
	if (version === "unknown") {
		return { status: "warn", detail: "could not resolve @devos/scanner version" }
	}
	return { status: "pass", detail: `v${version}` }
}

async function checkWorkingDirectory(): Promise<CheckResult> {
	const cwd = process.cwd()
	await access(cwd, constants.R_OK | constants.W_OK)
	return { status: "pass", detail: cwd }
}

async function checkGit(): Promise<CheckResult> {
	const { stdout } = await execFileAsync("git", ["--version"])
	return { status: "pass", detail: stdout.trim() }
}

function renderCheck(check: Check, result: CheckResult): string {
	const marker =
		result.status === "pass"
			? color.green(symbols.success)
			: result.status === "warn"
				? color.yellow(symbols.warning)
				: color.red(symbols.error)
	return `  ${marker} ${check.name.padEnd(26)} ${color.gray(result.detail)}`
}
