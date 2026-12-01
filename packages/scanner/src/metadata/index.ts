/**
 * @devos/scanner — Metadata collection (pipeline stage 9)
 *
 * Gathers the aggregate project-level picture from per-file records. All
 * metadata is mechanical, deterministic, provenance-bearing, and excludes
 * anything sensitive — it records ABOUT files, never secrets WITHIN them.
 */

import type { FileRecord, ProjectFacts } from "../types.js"
import { createPackageManagerDetector } from "../detect/package-manager.js"
import { createProjectTypeDetector } from "../detect/project-type.js"

export interface MetadataCollector {
	/** Derive the aggregate project-level facts from per-file records. */
	projectMetadata(files: readonly FileRecord[]): ProjectFacts
}

/** Factory for the metadata collector. */
export function createMetadataCollector(): MetadataCollector {
	const packageManager = createPackageManagerDetector()
	const projectType = createProjectTypeDetector()
	return {
		projectMetadata(files: readonly FileRecord[]): ProjectFacts {
			const languages = Array.from(
				new Set(files.map((f) => f.language).filter((l) => l !== undefined)),
			).sort((a, b) => a.localeCompare(b))
			return {
				type: projectType.detect(files),
				packageManager: packageManager.detect(files),
				languages,
				frameworks: [],
			}
		},
	}
}
