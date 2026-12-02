/**
 * Command registry.
 *
 * The single place that knows the full command surface. `registerCommands`
 * wires every command onto the program, keeping the entry point (`index.ts`)
 * free of per-command detail and making the surface trivial to extend
 * (Open/Closed): a new command is a new file plus one line here.
 */

import type { Command } from "commander"

import type { Logger } from "../utils/index.js"
import { registerScanCommand } from "./scan.js"
import { registerAnalyzeCommand } from "./analyze.js"
import { registerDoctorCommand } from "./doctor.js"
import { registerVersionCommand } from "./version.js"
import { registerAskCommand } from "./ask.js"
import { registerMemoryCommands } from "./memory.js"
import { registerPackCommand } from "./pack.js"
import { registerWatchCommand } from "./watch.js"
import { registerMcpCommand } from "./mcp.js"
import { registerPluginsCommand } from "./plugins.js"
import { registerHookCommands } from "./hooks.js"

export { registerScanCommand } from "./scan.js"
export { registerAnalyzeCommand } from "./analyze.js"
export { registerDoctorCommand } from "./doctor.js"
export { registerVersionCommand } from "./version.js"
export { registerAskCommand } from "./ask.js"
export { registerMemoryCommands } from "./memory.js"
export { registerPackCommand } from "./pack.js"
export { registerWatchCommand } from "./watch.js"
export { registerMcpCommand } from "./mcp.js"
export { registerPluginsCommand } from "./plugins.js"
export { registerHookCommands } from "./hooks.js"

/** Register every DevOS command on the given program. */
export function registerCommands(program: Command, logger: Logger): void {
	registerScanCommand(program, logger)
	registerAnalyzeCommand(program, logger)
	registerDoctorCommand(program, logger)
	registerVersionCommand(program)
	registerAskCommand(program, logger)
	registerMemoryCommands(program, logger)
	registerPackCommand(program, logger)
	registerWatchCommand(program, logger)
	registerMcpCommand(program, logger)
	registerPluginsCommand(program, logger)
	registerHookCommands(program, logger)
}
