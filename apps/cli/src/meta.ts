/**
 * Package metadata access.
 *
 * The CLI reports its own version and the version of the `@devos/scanner`
 * engine it is built against. Versions are read from `package.json` at runtime
 * rather than hardcoded, so there is a single source of truth. Resolution is
 * relative to this module, which keeps it correct whether the CLI runs from
 * source (via tsx) or from the compiled `dist/` output — both sit one level
 * under the package root.
 */

import { readFile } from "node:fs/promises"

export interface CliMeta {
	readonly name: string
	readonly version: string
}

async function readJson(url: URL): Promise<Record<string, unknown>> {
	const raw = await readFile(url, "utf8")
	return JSON.parse(raw) as Record<string, unknown>
}

/** Read this CLI's own name and version from its `package.json`. */
export async function readCliMeta(): Promise<CliMeta> {
	try {
		const pkg = await readJson(new URL("../package.json", import.meta.url))
		return {
			name: typeof pkg["name"] === "string" ? pkg["name"] : "@devos/cli",
			version: typeof pkg["version"] === "string" ? pkg["version"] : "0.0.0",
		}
	} catch {
		return { name: "@devos/cli", version: "0.0.0" }
	}
}

/** Best-effort read of the linked `@devos/scanner` package version. */
export async function readScannerVersion(): Promise<string> {
	const candidates = [
		new URL("../node_modules/@devos/scanner/package.json", import.meta.url),
		new URL("../../packages/scanner/package.json", import.meta.url),
		new URL("../../../packages/scanner/package.json", import.meta.url),
	]
	for (const url of candidates) {
		try {
			const pkg = await readJson(url)
			if (typeof pkg["version"] === "string") return pkg["version"]
		} catch {
			/* try the next candidate */
		}
	}
	return "unknown"
}
