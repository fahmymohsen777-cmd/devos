#!/usr/bin/env node
/**
 * DevOS CLI — composition root.
 *
 * This is the deployable surface for DevOS Version 1. It contains no domain,
 * knowledge, memory or security logic of its own: it constructs the Commander
 * program, wires in the command surface, applies global flags, and routes
 * failures to a single, predictable error handler. All substance lives in
 * `@devos/scanner` and the other packages the commands compose.
 */

import { Command } from "commander"

import { registerCommands } from "./commands/index.js"
import { readCliMeta } from "./meta.js"
import {
	CliError,
	EXIT,
	Logger,
	color,
	setColorEnabled,
	symbols,
} from "./utils/index.js"

async function main(): Promise<void> {
	const meta = await readCliMeta()
	const program = new Command()

	program
		.name("devos")
		.description(
			"DevOS \u2014 an AI operating system for software development.\n" +
				"The deterministic scanner that turns a repository into facts.",
		)
		.version(meta.version, "-v, --version", "output the DevOS version")
		.option("--no-color", "disable colored output")
		.option("-q, --quiet", "only print errors")
		.option("--verbose", "print verbose diagnostic output")
		.showHelpAfterError("(add --help for usage)")
		.showSuggestionAfterError()

	const globals = program.opts<{
		color?: boolean
		quiet?: boolean
		verbose?: boolean
	}>()

	// Global flags are read up-front so they apply uniformly, including to help.
	program.hook("preAction", (thisCommand) => {
		const opts = thisCommand.opts<{ color?: boolean }>()
		if (opts.color === false) setColorEnabled(false)
	})

	program.addHelpText(
		"after",
		`\nExamples:\n` +
			`  $ devos scan .\n` +
			`  $ devos scan ./my-app --json\n` +
			`  $ devos analyze . --incremental\n` +
			`  $ devos doctor\n` +
			`  $ devos version\n`,
	)

	if (globals.color === false) setColorEnabled(false)
	const logger = Logger.fromFlags(globals)

	registerCommands(program, logger)

	await program.parseAsync(process.argv)
}

main().catch((error: unknown) => {
	const message = error instanceof Error ? error.message : String(error)
	const exitCode = error instanceof CliError ? error.exitCode : EXIT.ERROR
	process.stderr.write(`${color.red(symbols.error)} ${message}\n`)
	process.exitCode = exitCode
})
