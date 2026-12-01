/**
 * A tiny, level-aware logger.
 *
 * Diagnostic output (progress, warnings, info) is written to `stderr` so it
 * never contaminates the primary result on `stdout` — this is what keeps
 * `--json` and Unix-style piping honest. Levels let the user turn the volume
 * up (`--verbose`) or down (`--quiet`) without changing any call sites.
 */

import { color } from "./colors.js"
import { symbols } from "./format.js"

export type LogLevel = "silent" | "error" | "warn" | "info" | "debug"

const LEVEL_WEIGHT: Record<LogLevel, number> = {
	silent: 0,
	error: 1,
	warn: 2,
	info: 3,
	debug: 4,
}

export class Logger {
	private readonly level: LogLevel

	constructor(level: LogLevel = "info") {
		this.level = level
	}

	/** Derive a new logger from CLI verbosity flags. */
	static fromFlags(flags: { quiet?: boolean; verbose?: boolean }): Logger {
		if (flags.quiet === true) return new Logger("error")
		if (flags.verbose === true) return new Logger("debug")
		return new Logger("info")
	}

	private enabled(level: Exclude<LogLevel, "silent">): boolean {
		return LEVEL_WEIGHT[level] <= LEVEL_WEIGHT[this.level]
	}

	private write(line: string): void {
		process.stderr.write(`${line}\n`)
	}

	debug(message: string): void {
		if (this.enabled("debug")) this.write(color.gray(`${symbols.bullet} ${message}`))
	}

	info(message: string): void {
		if (this.enabled("info")) this.write(`${color.blue(symbols.info)} ${message}`)
	}

	success(message: string): void {
		if (this.enabled("info")) this.write(`${color.green(symbols.success)} ${message}`)
	}

	warn(message: string): void {
		if (this.enabled("warn")) this.write(`${color.yellow(symbols.warning)} ${message}`)
	}

	error(message: string): void {
		if (this.enabled("error")) this.write(`${color.red(symbols.error)} ${message}`)
	}
}
