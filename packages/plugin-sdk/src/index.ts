/**
 * @devos/plugin-sdk — the plugin contract surface.
 *
 * Third-party extensions are written against {@link Plugin} and declare a
 * {@link PluginManifest} describing exactly the capabilities and permissions
 * they require. Foreign code reaches DevOS only through this isolated,
 * permissioned surface (PLUGIN_SYSTEM_SPECIFICATION). It depends only on the
 * kernel and contracts.
 */

import type { Result } from "@devos/kernel"

/** A permission a plugin must explicitly request to be granted. */
export type PluginPermission =
	| "read:knowledge"
	| "read:memory"
	| "read:context"
	| "write:memory"
	| "invoke:provider"

/** The Plugin Capability Manifest — the plugin's declared, auditable surface. */
export interface PluginManifest {
	readonly name: string
	readonly version: string
	readonly description: string
	/** Capability names this plugin contributes (noun-verb, e.g. "lint:run"). */
	readonly capabilities: readonly string[]
	/** Exactly the permissions this plugin requires — least privilege. */
	readonly permissions: readonly PluginPermission[]
}

/** The read-only services the host exposes to an activated plugin. */
export interface PluginContext {
	/** The permissions actually granted to this plugin at activation. */
	readonly grantedPermissions: readonly PluginPermission[]
	/** Structured, secret-free logging channel provided by the host. */
	log(message: string): void
}

/** The contract a plugin implements. Activation is explicit and revocable. */
export interface Plugin {
	readonly manifest: PluginManifest
	activate(context: PluginContext): Promise<Result<void>>
	deactivate(): Promise<Result<void>>
}
