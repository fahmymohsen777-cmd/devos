/**
 * @devos/scanner — Package manager detection
 *
 * Determines which package manager governs the project from characteristic
 * lockfiles and manifests, with a well-defined precedence when multiple
 * signals appear (pnpm > yarn > bun > npm).
 */

import type { FileRecord, PackageManager } from "../types.js"

export interface PackageManagerDetector {
	/** Detect the package manager from authoritative file signals. */
	detect(files: readonly FileRecord[]): PackageManager
}

/** Factory for the package-manager detector. */
export function createPackageManagerDetector(): PackageManagerDetector {
	return {
		detect(files: readonly FileRecord[]): PackageManager {
			const names = new Set(files.map((f) => (f.path.split("/").pop() ?? "").toLowerCase()))
			if (names.has("pnpm-lock.yaml") || names.has("pnpm-lock.yml")) return "pnpm"
			if (names.has("yarn.lock")) return "yarn"
			if (names.has("bun.lockb") || names.has("bun.lock")) return "bun"
			if (names.has("package-lock.json")) return "npm"
			if (names.has("package.json")) return "npm"
			return "unknown"
		},
	}
}
