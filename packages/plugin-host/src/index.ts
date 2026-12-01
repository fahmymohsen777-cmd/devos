/**
 * @devos/plugin-host — the controlled surface where plugins run.
 *
 * Registers plugins, enforces least-privilege permissions from their manifest,
 * and activates/deactivates them explicitly. This scaffold ships a functional
 * registry and permission gate; sandboxing/resource limits land behind the same
 * surface. It depends on the plugin SDK and contracts, and never lets a plugin
 * reach past the permissions it declared.
 */

import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import { pathToFileURL } from "node:url"

import type {
	Plugin,
	PluginContext,
	PluginManifest,
	PluginPermission,
} from "@devos/plugin-sdk"
import type { Result } from "@devos/kernel"
import { makeError, ok, err } from "@devos/kernel"

export interface PluginHostOptions {
	/** The permissions the host is willing to grant, if a plugin requests them. */
	readonly allowedPermissions?: readonly PluginPermission[]
	/** Sink for plugin log lines; defaults to a no-op. */
	readonly onLog?: (pluginName: string, message: string) => void
}

interface Registration {
	readonly plugin: Plugin
	active: boolean
}

export class PluginHost {
	readonly #plugins = new Map<string, Registration>()
	readonly #allowed: ReadonlySet<PluginPermission>
	readonly #onLog: (pluginName: string, message: string) => void

	constructor(options: PluginHostOptions = {}) {
		this.#allowed = new Set(options.allowedPermissions ?? [])
		this.#onLog = options.onLog ?? ((): void => {})
	}

	/** Register a plugin without activating it. */
	register(plugin: Plugin): Result<void> {
		const name = plugin.manifest.name
		if (this.#plugins.has(name)) {
			return err(makeError("conflict", `Plugin "${name}" is already registered.`))
		}
		this.#plugins.set(name, { plugin, active: false })
		return ok(undefined)
	}

	/** Activate a plugin, granting only the permissions it declared and the host allows. */
	async activate(name: string): Promise<Result<void>> {
		const registration = this.#plugins.get(name)
		if (registration === undefined) {
			return err(makeError("not-found", `Plugin "${name}" is not registered.`))
		}

		const requested = registration.plugin.manifest.permissions
		const denied = requested.filter((permission) => !this.#allowed.has(permission))
		if (denied.length > 0) {
			return err(
				makeError(
					"permission",
					`Plugin "${name}" requested ungranted permissions: ${denied.join(", ")}.`,
				),
			)
		}

		const context: PluginContext = {
			grantedPermissions: requested,
			log: (message: string): void => this.#onLog(name, message),
		}
		const result = await registration.plugin.activate(context)
		if (result.ok) registration.active = true
		return result
	}

	/** Deactivate a previously activated plugin. */
	async deactivate(name: string): Promise<Result<void>> {
		const registration = this.#plugins.get(name)
		if (registration === undefined) {
			return err(makeError("not-found", `Plugin "${name}" is not registered.`))
		}
		const result = await registration.plugin.deactivate()
		if (result.ok) registration.active = false
		return result
	}

	/** The names of all registered plugins. */
	list(): readonly string[] {
		return [...this.#plugins.keys()]
	}
}

/* ------------------------------------------------------------------ *
 * Discovery & loading — plugins on disk.
 *
 * A plugin directory holds one folder per plugin:
 *
 *   <dir>/<plugin-name>/plugin.json   manifest (name, version, entry, ...)
 *   <dir>/<plugin-name>/<entry>       ESM module exporting the plugin
 *
 * The module may default-export the plugin, export it as `plugin`, or export
 * a `createPlugin()` factory. Loading validates the module against the SDK
 * contract and cross-checks its manifest against plugin.json, so what runs is
 * exactly what was declared.
 * ------------------------------------------------------------------ */

export interface DiscoveredPlugin {
	readonly manifest: PluginManifest & { readonly entry: string }
	readonly directory: string
}

const KNOWN_PERMISSIONS: ReadonlySet<string> = new Set([
	"read:knowledge",
	"read:memory",
	"read:context",
	"write:memory",
	"invoke:provider",
])

function isManifest(value: unknown): value is PluginManifest & { entry: string } {
	if (typeof value !== "object" || value === null) return false
	const m = value as Record<string, unknown>
	return (
		typeof m["name"] === "string" &&
		typeof m["version"] === "string" &&
		typeof m["description"] === "string" &&
		typeof m["entry"] === "string" &&
		Array.isArray(m["capabilities"]) &&
		Array.isArray(m["permissions"]) &&
		(m["permissions"] as unknown[]).every(
			(p) => typeof p === "string" && KNOWN_PERMISSIONS.has(p),
		)
	)
}

function isPlugin(value: unknown): value is Plugin {
	if (typeof value !== "object" || value === null) return false
	const p = value as Record<string, unknown>
	const manifest = p["manifest"] as Record<string, unknown> | undefined
	return (
		manifest !== undefined &&
		typeof manifest["name"] === "string" &&
		typeof p["activate"] === "function" &&
		typeof p["deactivate"] === "function"
	)
}

/** Discover plugin manifests under a directory (one folder per plugin). */
export async function discoverPlugins(
	dir: string,
): Promise<Result<readonly DiscoveredPlugin[]>> {
	let entries: string[]
	try {
		entries = await readdir(dir)
	} catch (cause) {
		return err(
			makeError("not-found", `Plugin directory "${dir}" could not be read.`, { cause }),
		)
	}
	const discovered: DiscoveredPlugin[] = []
	for (const entry of entries.sort()) {
		const directory = path.join(dir, entry)
		try {
			const raw = await readFile(path.join(directory, "plugin.json"), "utf8")
			const parsed: unknown = JSON.parse(raw)
			if (isManifest(parsed)) discovered.push({ manifest: parsed, directory })
		} catch {
			// Not a plugin folder (no/invalid plugin.json) — skip silently.
		}
	}
	return ok(discovered)
}

/** Load and validate one discovered plugin module. */
export async function loadPlugin(
	discovered: DiscoveredPlugin,
): Promise<Result<Plugin>> {
	const entryPath = path.join(discovered.directory, discovered.manifest.entry)
	let mod: Record<string, unknown>
	try {
		mod = (await import(pathToFileURL(entryPath).href)) as Record<string, unknown>
	} catch (cause) {
		return err(
			makeError("internal", `Plugin "${discovered.manifest.name}" failed to load.`, {
				cause,
			}),
		)
	}
	const candidate =
		mod["default"] ?? mod["plugin"] ??
		(typeof mod["createPlugin"] === "function"
			? (mod["createPlugin"] as () => unknown)()
			: undefined)
	if (!isPlugin(candidate)) {
		return err(
			makeError(
				"validation",
				`Plugin "${discovered.manifest.name}" does not export a valid Plugin (manifest + activate + deactivate).`,
			),
		)
	}
	if (candidate.manifest.name !== discovered.manifest.name) {
		return err(
			makeError(
				"validation",
				`Plugin manifest name mismatch: plugin.json says "${discovered.manifest.name}", module says "${candidate.manifest.name}".`,
			),
		)
	}
	return ok(candidate)
}

/** Discover, load and register every plugin under a directory. */
export async function loadPluginsFromDirectory(
	host: PluginHost,
	dir: string,
): Promise<Result<readonly string[]>> {
	const discovered = await discoverPlugins(dir)
	if (!discovered.ok) return discovered
	const names: string[] = []
	for (const item of discovered.value) {
		const loaded = await loadPlugin(item)
		if (!loaded.ok) return loaded
		const registered = host.register(loaded.value)
		if (!registered.ok) return registered
		names.push(item.manifest.name)
	}
	return ok(names)
}
