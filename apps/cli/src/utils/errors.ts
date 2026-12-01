/**
 * Error and exit-code contracts for the CLI.
 *
 * The CLI communicates outcome through process exit codes so it composes
 * cleanly in scripts and pipelines. Recoverable, user-facing failures are
 * expressed as {@link CliError}, which carries the exit code to use.
 */

/** Canonical process exit codes. */
export const EXIT = {
	/** Success. */
	OK: 0,
	/** A generic, handled runtime failure. */
	ERROR: 1,
	/** The user invoked a command incorrectly (bad arguments/flags). */
	INVALID_USAGE: 2,
	/** The operation was cancelled (e.g. SIGINT). */
	CANCELLED: 130,
} as const

/** The set of valid exit codes. */
export type ExitCode = (typeof EXIT)[keyof typeof EXIT]

/**
 * A user-facing error whose message is safe to print and whose {@link exitCode}
 * determines the process exit status. Throw this from commands for expected
 * failure paths; unexpected errors are caught and reported generically.
 */
export class CliError extends Error {
	readonly exitCode: ExitCode

	constructor(message: string, exitCode: ExitCode = EXIT.ERROR) {
		super(message)
		this.name = "CliError"
		this.exitCode = exitCode
	}
}
