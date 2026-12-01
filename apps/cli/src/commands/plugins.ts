/**
 * `devos plugins <path>` — discover, load and activate local plugins.
 *
 * Plugins live in `<path>/.devos/plugins/<name>/` (override with --dir), each
 * with a plugin.json manifest and an ESM entry module. The host grants only
 * the permissions listed in DEVOS_PLUGIN_PERMISSIONS (comma-separated);
 * anything a plugin declares beyond that fails activation, loudly.
 */

import path from "node:path"

import type { Command } from "commander"

import { PluginHost, loadPluginsFromDirectory } from "@devos/plugin-host"
import type { PluginPermission } from "@devos/plugin-sdk"
import { isErr } from "@devos/kernel"

import { CliError, EXIT, Logger, color } from "../utils/index.js"

interface PluginsOptions {
	readonly dir?: string
}

/** Register the `plugins` command on the given program. */
export function registerPluginsCommand(program: Command, logger: Logger): void {
	program
		.command("plugins")
		.description("Discover, load and activate local plugins for a project")
		.argument("<path>", "path to the project root")
		.option("--dir <dir>", "plugin directory (default: <path>/.devos/plugins)")
		.action(async (targetPath: string, options: PluginsOptions) => {
			const dir = options.dir ?? path.join(targetPath, ".devos", "plugins")
			const allowed = (process.env["DEVOS_PLUGIN_PERMISSIONS"] ?? "")
				.split(",")
				.map((p) => p.trim())
				.filter((p) => p.length > 0) as PluginPermission[]

			const host = new PluginHost({
				allowedPermissions: allowed,
				onLog: (name, message) => logger.info(`[${name}] ${message}`),
			})

			const loaded = await loadPluginsFromDirectory(host, dir)
			if (isErr(loaded)) throw new CliError(loaded.error.message, EXIT.ERROR)

			if (loaded.value.length === 0) {
				logger.info(`No plugins found in ${dir}`)
				return
			}
			for (const name of loaded.value) {
				const activated = await host.activate(name)
				if (isErr(activated)) {
					throw new CliError(activated.error.message, EXIT.ERROR)
				}
				logger.info(`${color.bold(name)} loaded and active`)
				await host.deactivate(name)
			}
		})
}
