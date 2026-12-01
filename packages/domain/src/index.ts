/**
 * @devos/domain — the heart of DevOS and the physical home of DOMAIN_MODEL.md.
 *
 * This package contains the entities, value objects, and ubiquitous language of
 * DevOS as pure domain concepts. Following Clean Architecture, it is the
 * innermost circle: **it depends on nothing**. Every other package may depend
 * on it; it may depend on no other package.
 *
 * Nothing here performs I/O, talks to a provider, or knows about a delivery
 * surface. These are meanings, not mechanisms.
 */

// ---------------------------------------------------------------------------
// Branded primitives — identity is a type, not a bare string.
// ---------------------------------------------------------------------------

/** Nominal typing helper: a `Base` value tagged with a unique brand. */
export type Brand<Base, Tag extends string> = Base & { readonly __brand: Tag }

export type ProjectId = Brand<string, "ProjectId">
export type NodeId = Brand<string, "NodeId">
export type RelationshipId = Brand<string, "RelationshipId">
export type MemoryId = Brand<string, "MemoryId">
export type ContextPackId = Brand<string, "ContextPackId">
export type ProviderId = Brand<string, "ProviderId">

// ---------------------------------------------------------------------------
// Confidence — a value object in [0, 1]. Knowledge is never blindly certain.
// ---------------------------------------------------------------------------

export type Confidence = Brand<number, "Confidence">

/** Construct a {@link Confidence}, rejecting values outside the unit interval. */
export function confidence(value: number): Confidence {
	if (!Number.isFinite(value) || value < 0 || value > 1) {
		throw new RangeError(`Confidence must be within [0, 1], received ${value}`)
	}
	return value as Confidence
}

/** The lowest meaningful confidence — present but unproven. */
export const MIN_CONFIDENCE: Confidence = 0 as Confidence
/** Full confidence — deterministically derived, not inferred. */
export const MAX_CONFIDENCE: Confidence = 1 as Confidence

// ---------------------------------------------------------------------------
// Provenance — every fact must be able to say where it came from.
// ---------------------------------------------------------------------------

/** Where a piece of knowledge came from, so every fact is auditable. */
export interface Provenance {
	/** A stable identifier of the origin (e.g. a file path or analyzer name). */
	readonly source: string
	/** Optional human-readable detail about the derivation. */
	readonly detail?: string
}

// ---------------------------------------------------------------------------
// Project & Repository
// ---------------------------------------------------------------------------

export type ProjectKind =
	| "application"
	| "library"
	| "cli"
	| "monorepo"
	| "unknown"

/** The unit of understanding DevOS reasons about. */
export interface Project {
	readonly id: ProjectId
	readonly name: string
	/** Absolute path to the repository root on the developer's machine. */
	readonly root: string
	readonly kind: ProjectKind
}

// ---------------------------------------------------------------------------
// Knowledge Graph — deterministic, provenance-bearing, confidence-scored truth.
// ---------------------------------------------------------------------------

export type NodeKind =
	| "file"
	| "module"
	| "symbol"
	| "dependency"
	| "concept"
	| "decision"

export interface KnowledgeNode {
	readonly id: NodeId
	readonly kind: NodeKind
	readonly label: string
	readonly confidence: Confidence
	readonly provenance: Provenance
}

export type RelationshipKind =
	| "imports"
	| "exports"
	| "depends-on"
	| "documents"
	| "defines"
	| "relates-to"

export interface KnowledgeRelationship {
	readonly id: RelationshipId
	readonly kind: RelationshipKind
	readonly from: NodeId
	readonly to: NodeId
	readonly confidence: Confidence
	readonly provenance: Provenance
}

/** An immutable, acyclic graph of what DevOS knows about a project. */
export interface KnowledgeGraph {
	readonly projectId: ProjectId
	readonly nodes: readonly KnowledgeNode[]
	readonly relationships: readonly KnowledgeRelationship[]
}

// ---------------------------------------------------------------------------
// Project Memory — validated, confidence-scored learned experience.
// ---------------------------------------------------------------------------

export type MemoryKind = "convention" | "decision" | "correction" | "preference"

export interface MemoryRecord {
	readonly id: MemoryId
	readonly projectId: ProjectId
	readonly kind: MemoryKind
	readonly summary: string
	readonly confidence: Confidence
	readonly provenance: Provenance
	/** ISO-8601 timestamp of when this experience was learned. */
	readonly learnedAt: string
}

// ---------------------------------------------------------------------------
// Context Pack — the minimal, secret-free unit of context sent outward.
// ---------------------------------------------------------------------------

export interface ContextPack {
	readonly id: ContextPackId
	readonly projectId: ProjectId
	/** The assembled, minimal context body. */
	readonly content: string
	/** Estimated token cost of {@link content}. */
	readonly tokenEstimate: number
	/** Quality/sufficiency score in [0, 1] for the selected context. */
	readonly contextScore: number
	/** Invariant: a Context Pack has always had secrets removed. */
	readonly secretsRedacted: true
}

// ---------------------------------------------------------------------------
// Provider — a replaceable consumer of context at the edge of the system.
// ---------------------------------------------------------------------------

export interface Provider {
	readonly id: ProviderId
	readonly displayName: string
	/** Capabilities the provider advertises, used by routing policy. */
	readonly capabilities: readonly string[]
	/** Rough blended USD cost per 1k tokens, when known. Routing metadata only. */
	readonly costPer1kTokens?: number
	/** Typical end-to-end latency in ms, when known. Routing metadata only. */
	readonly typicalLatencyMs?: number
}
