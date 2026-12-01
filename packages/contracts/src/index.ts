/**
 * @devos/contracts — the physical home of API_CONTRACTS.md.
 *
 * Every boundary between DevOS modules is declared here as an interface (a
 * "port"): its inputs, outputs, and error contract. Capability packages
 * *implement* these ports; the core and apps *depend on* them. This is how
 * modules depend on contracts rather than on each other. It depends only on the
 * domain and the kernel.
 */

import type {
	ContextPack,
	KnowledgeGraph,
	MemoryRecord,
	Project,
	ProjectId,
	Provider,
	ProviderId,
} from "@devos/domain"
import type { Result } from "@devos/kernel"

// ---------------------------------------------------------------------------
// Production: Scanner — raw, read-only understanding produced from a project.
// ---------------------------------------------------------------------------

export interface ScanRequest {
	readonly projectRoot: string
	readonly incremental?: boolean
}

export interface ScanReport {
	readonly project: Project
	readonly fileCount: number
	readonly languages: readonly string[]
	readonly frameworks: readonly string[]
	readonly fingerprint: string
	/**
	 * Rich deterministic facts, when the scanner engine provides them. These
	 * feed the Knowledge Graph's file/symbol/import layer; adapters that only
	 * have the summary leave them undefined.
	 */
	readonly files?: readonly ScanFileFact[]
	readonly symbols?: readonly ScanSymbolFact[]
	readonly imports?: readonly ScanImportFact[]
	readonly dependencies?: readonly ScanDependencyFact[]
}

/** One scanned file, as a neutral fact for higher layers. */
export interface ScanFileFact {
	readonly path: string
	readonly language?: string
}

/** One declared symbol and the file that declares it. */
export interface ScanSymbolFact {
	readonly name: string
	readonly kind: string
	readonly file: string
}

/** One import edge: internal (to another project file) or external (a package specifier). */
export interface ScanImportFact {
	readonly from: string
	readonly to: string
	readonly external: boolean
}

/** One manifest dependency. */
export interface ScanDependencyFact {
	readonly name: string
	readonly kind: string
}

/** Produces raw understanding by observing a repository. Never generates. */
export interface ScannerPort {
	scan(request: ScanRequest): Promise<Result<ScanReport>>
}

// ---------------------------------------------------------------------------
// Understanding: Knowledge Graph.
// ---------------------------------------------------------------------------

export interface KnowledgeQuery {
	readonly projectId: ProjectId
	readonly kinds?: readonly KnowledgeGraph["nodes"][number]["kind"][]
}

/** Deterministically derives structured truth with provenance & confidence. */
export interface KnowledgePort {
	build(report: ScanReport): Promise<Result<KnowledgeGraph>>
	query(query: KnowledgeQuery): Promise<Result<KnowledgeGraph>>
}

// ---------------------------------------------------------------------------
// Understanding: Project Memory.
// ---------------------------------------------------------------------------

export interface RememberRequest {
	readonly projectId: ProjectId
	readonly record: Omit<MemoryRecord, "id" | "learnedAt">
}

export interface RecallRequest {
	readonly projectId: ProjectId
	readonly query?: string
}

/** Validated, confidence-scored learned experience, subordinate to knowledge. */
export interface MemoryPort {
	remember(request: RememberRequest): Promise<Result<MemoryRecord>>
	recall(request: RecallRequest): Promise<Result<readonly MemoryRecord[]>>
}

// ---------------------------------------------------------------------------
// Understanding: Context Compiler.
// ---------------------------------------------------------------------------

export interface CompileContextRequest {
	readonly projectId: ProjectId
	/** Natural-language description of the task the context is for. */
	readonly task: string
	/** Optional hard ceiling on the produced pack's token estimate. */
	readonly tokenBudget?: number
	/**
	 * Optional source reader (v1.1): given a project-relative file path,
	 * return its text. When present, the compiler weaves real code excerpts
	 * from the highest-ranked files — and their one-hop import neighbors —
	 * into the pack, instead of shipping names alone. Callers are
	 * responsible for confining reads to the project root.
	 */
	readonly readFile?: (relativePath: string) => Promise<string | undefined>
}

/** Produces minimal, secret-free Context Packs and the Context Score. */
export interface ContextPort {
	compile(request: CompileContextRequest): Promise<Result<ContextPack>>
}

// ---------------------------------------------------------------------------
// Mediation: Provider Router.
// ---------------------------------------------------------------------------

export type RoutePreference = "first" | "cheapest" | "fastest"

export interface RouteRequest {
	/** Capability the task requires (e.g. "completion", "embedding"). */
	readonly capability: string
	readonly pack: ContextPack
	/** Routing policy for this request; overrides the router's default policy. */
	readonly prefer?: RoutePreference
}

export interface RouteDecision {
	readonly providerId: ProviderId
	readonly rationale: string
}

/** Deterministic, policy-driven routing of requests to providers. */
export interface ProviderRouterPort {
	route(request: RouteRequest): Promise<Result<RouteDecision>>
	register(provider: Provider): void
}

// ---------------------------------------------------------------------------
// Cross-cutting: Security.
// ---------------------------------------------------------------------------

export type RiskLevel = "none" | "low" | "medium" | "high"

export interface RiskAssessment {
	readonly level: RiskLevel
	readonly reasons: readonly string[]
	readonly requiresApproval: boolean
}

/** Secret isolation, validation before execution, and risk gating. */
export interface SecurityPort {
	redactSecrets(text: string): Promise<Result<string>>
	assessRisk(action: string): Promise<Result<RiskAssessment>>
}

// ---------------------------------------------------------------------------
// Cross-cutting: Storage (the ONLY package that persists).
// ---------------------------------------------------------------------------

export interface Snapshot<T> {
	readonly key: string
	readonly value: T
	/** Content-integrity digest of the serialized value. */
	readonly digest: string
	readonly createdAt: string
}

/** Faithful, non-destructive persistence with immutable snapshots. */
export interface StoragePort {
	save<T>(key: string, value: T): Promise<Result<Snapshot<T>>>
	load<T>(key: string): Promise<Result<Snapshot<T>>>
	list(prefix?: string): Promise<Result<readonly string[]>>
}

// ---------------------------------------------------------------------------
// Cross-cutting: Configuration.
// ---------------------------------------------------------------------------

/** The developer's owned settings and policies, read through this contract. */
export interface ConfigPort {
	get(key: string): Promise<Result<string | undefined>>
	set(key: string, value: string): Promise<Result<void>>
	all(): Promise<Result<Readonly<Record<string, string>>>>
}

// ---------------------------------------------------------------------------
// Consumption: Diagnostics.
// ---------------------------------------------------------------------------

export type HealthStatus = "pass" | "warn" | "fail"

export interface HealthCheck {
	readonly name: string
	readonly status: HealthStatus
	readonly detail: string
}

export interface DiagnosticReport {
	readonly checks: readonly HealthCheck[]
	readonly healthy: boolean
}

/** Developer-owned health, integrity, confidence, and performance signals. */
export interface DiagnosticsPort {
	inspect(): Promise<Result<DiagnosticReport>>
}
