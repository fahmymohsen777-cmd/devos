/**
 * @devos/scanner — Project type detection
 *
 * Determines the project's shape (application, library, cli, monorepo, ...)
 * from authoritative declared signals and structural layout.
 */

import type { FileRecord, ProjectType } from "../types.js"

export interface ProjectTypeDetector {
	/** Infer the project type from deterministic structural evidence. */
	detect(files: readonly FileRecord[]): ProjectType
}

/** Factory for the project-type detector. */
export function createProjectTypeDetector(): ProjectTypeDetector {
	return {
		detect(files: readonly FileRecord[]): ProjectType {
			const paths = files.map((f) => f.path)
			const hasPackages = paths.some((p) => p.startsWith("packages/") || p.includes("/packages/"))
			const hasApps = paths.some((p) => p.startsWith("apps/") || p.includes("/apps/"))
			if (hasPackages && hasApps) return "monorepo"
			if (hasPackages && paths.filter((p) => p.endsWith("package.json")).length > 1) return "monorepo"
			if (paths.some((p) => p === "package.json" || p.endsWith("/package.json"))) return "application"
			return "unknown"
		},
	}
}
