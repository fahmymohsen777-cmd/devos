/**
 * Stable project identity for the AI-facing commands.
 *
 * The scanner's fingerprint is a content hash of the whole tree, so it is the
 * one identity that survives across runs and processes (unlike the random id
 * the scanner port mints per scan). Knowledge, Memory and Context are all
 * keyed by it, which is what makes project memory persistent in practice.
 */

import type { ProjectId } from "@devos/domain"

/** Derive the stable, fingerprint-based project id. */
export function stableProjectId(fingerprint: string): ProjectId {
	const clean = fingerprint.replace(/[^A-Za-z0-9]/g, "").slice(0, 24)
	return `project_${clean}` as ProjectId
}
