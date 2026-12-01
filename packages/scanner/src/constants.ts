/**
 * @devos/scanner — Constants
 *
 * Deterministic, declarative constants shared across stages. Data only — no
 * logic and no algorithms live here.
 *
 * Authoritative design: docs/scanner-architecture.md
 */

/** Package identity. */
export const PACKAGE_NAME = "@devos/scanner" as const
export const SCANNER_VERSION = "1.0.0" as const

/**
 * The deterministic pipeline stage order. The orchestrator runs these in
 * exactly this sequence; cheap broad stages precede expensive deep ones.
 */
export const PIPELINE_STAGES = [
	"traversal",
	"classify",
	"detect",
	"git",
	"dependencies",
	"ast",
	"symbols",
	"graph",
	"metadata",
	"hash",
	"emit",
] as const

/**
 * Well-known derived / installed / transient directories that are never source
 * of record and are pruned during traversal. Project ignore files (.gitignore
 * and friends) are layered on top of this baseline by the ignore stage.
 */
export const DEFAULT_IGNORED_DIRECTORIES = [
	"node_modules",
	"dist",
	"build",
	"out",
	"coverage",
	".cache",
	".turbo",
	".next",
	".git",
	".devos",
] as const

/** Well-known package-manager lockfiles used as authoritative detection signals. */
export const WELL_KNOWN_LOCKFILES = [
	"package-lock.json",
	"pnpm-lock.yaml",
	"yarn.lock",
	"bun.lockb",
] as const

/** Well-known manifest files read for project, dependency, and framework signals. */
export const MANIFEST_FILES = ["package.json"] as const

/**
 * Secret-sensitive path fragments treated with special caution so their
 * contents are never read into scanner output (see Security Considerations).
 */
export const SECRET_SENSITIVE_PATTERNS = [
	".env",
	".env.local",
	".pem",
	".key",
	"credentials",
] as const
