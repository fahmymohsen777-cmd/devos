/**
 * @devos/scanner — Shared type contracts
 *
 * Type-only declarations describing the facts the scanner produces and the
 * contracts its stages satisfy. This file contains NO runtime logic and emits
 * nothing at build time.
 *
 * Authoritative design: docs/scanner-architecture.md
 */

/* ------------------------------------------------------------------ *
 * Primitives
 * ------------------------------------------------------------------ */

/** A path relative to the scanned project root. */
export type FilePath = string & { readonly __brand: "FilePath" }

/** A stable, content-based fingerprint (see the hashing strategy). */
export type ContentHash = string & { readonly __brand: "ContentHash" }

/** A detected programming language identifier (e.g. an ISO-like short id). */
export type LanguageId = string & { readonly __brand: "LanguageId" }

/** A location within a source file. */
export interface SourceLocation {
	readonly line: number
	readonly column: number
}

/** The ordered, named stages of the deterministic pipeline. */
export type PipelineStageName =
	| "traversal"
	| "classify"
	| "detect"
	| "git"
	| "dependencies"
	| "ast"
	| "symbols"
	| "graph"
	| "metadata"
	| "hash"
	| "emit"

/** Every derived fact traces back to its source via provenance. */
export interface Provenance {
	readonly file: FilePath
	readonly stage: PipelineStageName
	readonly location?: SourceLocation
}

/* ------------------------------------------------------------------ *
 * Classification & detection
 * ------------------------------------------------------------------ */

export type FileClassification =
	| "source"
	| "test"
	| "manifest"
	| "lockfile"
	| "config"
	| "documentation"
	| "asset"
	| "binary"
	| "unknown"

export type ProjectType =
	| "application"
	| "library"
	| "cli"
	| "monorepo"
	| "unknown"

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun" | "unknown"

export interface FrameworkFact {
	readonly name: string
	readonly evidence: Provenance
}

/* ------------------------------------------------------------------ *
 * Records emitted by the pipeline
 * ------------------------------------------------------------------ */

export interface FileRecord {
	readonly path: FilePath
	readonly classification: FileClassification
	readonly language?: LanguageId
	readonly hash: ContentHash
	readonly size: number
}

export type SymbolKind =
	| "function"
	| "class"
	| "interface"
	| "type"
	| "variable"
	| "enum"
	| "unknown"

export interface SymbolRecord {
	readonly name: string
	readonly kind: SymbolKind
	readonly provenance: Provenance
}

/** A module reference resolved to an internal path or an external specifier. */
export type ModuleReference =
	| { readonly kind: "internal"; readonly path: FilePath }
	| { readonly kind: "external"; readonly specifier: string }

export interface ImportEdge {
	readonly from: FilePath
	readonly to: ModuleReference
	readonly provenance: Provenance
}

export interface ExportRecord {
	readonly module: FilePath
	readonly name: string
	readonly provenance: Provenance
}

export type DependencyKind =
	| "runtime"
	| "development"
	| "peer"
	| "optional"
	| "workspace"

export interface DependencyRecord {
	readonly name: string
	readonly kind: DependencyKind
	readonly provenance: Provenance
}

export interface ProjectFacts {
	readonly type: ProjectType
	readonly packageManager: PackageManager
	readonly languages: readonly LanguageId[]
	readonly frameworks: readonly FrameworkFact[]
}

/** Read-only version-control signals. */
export interface GitFacts {
	readonly isRepository: boolean
	readonly tracked: readonly FilePath[]
}

/* ------------------------------------------------------------------ *
 * Change detection & results
 * ------------------------------------------------------------------ */

export interface ChangeSet {
	readonly added: readonly FilePath[]
	readonly modified: readonly FilePath[]
	readonly removed: readonly FilePath[]
	readonly unchanged: readonly FilePath[]
}

export type DiagnosticSeverity = "info" | "warning" | "error"

export interface ScannerDiagnostic {
	readonly severity: DiagnosticSeverity
	readonly code: string
	readonly message: string
	readonly provenance?: Provenance
}

/** The complete set of deterministic facts the scanner emits. */
export interface ScanFacts {
	readonly files: readonly FileRecord[]
	readonly symbols: readonly SymbolRecord[]
	readonly imports: readonly ImportEdge[]
	readonly exports: readonly ExportRecord[]
	readonly dependencies: readonly DependencyRecord[]
	readonly project: ProjectFacts
	readonly git: GitFacts
}

export interface ScanResult {
	readonly facts: ScanFacts
	readonly changeSet: ChangeSet
	readonly diagnostics: readonly ScannerDiagnostic[]
}

/* ------------------------------------------------------------------ *
 * Public entry contract
 * ------------------------------------------------------------------ *
 *
 * The concrete `Scanner` class, its `ScannerResult`, the dependency-injection
 * seams, progress/logging hooks, and options types live in `scanner.ts` — the
 * orchestrator module. Keeping them there leaves `types.ts` free of runtime
 * concerns while `ScanResult`/`ScanFacts` above remain the shared fact shapes.
 */
