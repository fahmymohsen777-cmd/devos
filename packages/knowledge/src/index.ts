/**
 * @devos/knowledge — the deterministic Knowledge Graph.
 *
 * Implements {@link KnowledgePort}. Given a {@link ScanReport}, it derives a
 * provenance-bearing, confidence-scored graph: a project concept node, one node
 * per detected language, one per framework, and the relationships between them.
 * The derivation is fully deterministic — the same report always yields the same
 * graph, with stable ids and no invented facts. Derived graphs are held in
 * memory so {@link query} can serve them back, optionally filtered by node kind.
 */

import type {
	KnowledgePort,
	KnowledgeQuery,
	ScanReport,
} from "@devos/contracts"
import type {
	Confidence,
	KnowledgeGraph,
	KnowledgeNode,
	KnowledgeRelationship,
	NodeId,
	ProjectId,
	Provenance,
	RelationshipId,
} from "@devos/domain"
import { MAX_CONFIDENCE, confidence } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { makeError, err, ok } from "@devos/kernel"

export interface KnowledgeServiceOptions {
	/** When true, derivation must remain fully deterministic (default true). */
	readonly deterministic?: boolean
}

/** Frameworks are detected heuristically, so they earn high — not full — trust. */
const FRAMEWORK_CONFIDENCE: Confidence = confidence(0.9)

export class KnowledgeService implements KnowledgePort {
	readonly #deterministic: boolean
	/** Derived graphs, keyed by project id, so `query` can serve them back. */
	readonly #graphs = new Map<string, KnowledgeGraph>()

	constructor(options: KnowledgeServiceOptions = {}) {
		this.#deterministic = options.deterministic ?? true
	}

	/** Whether this service enforces deterministic derivation. */
	get deterministic(): boolean {
		return this.#deterministic
	}

	build(report: ScanReport): Promise<Result<KnowledgeGraph>> {
		const projectId = report.project.id
		const provenance: Provenance = {
			source: "scanner",
			detail: `fingerprint ${report.fingerprint}`,
		}

		const nodes: KnowledgeNode[] = []
		const relationships: KnowledgeRelationship[] = []

		// The project itself is the root concept every fact hangs from.
		const projectNodeId = nodeId(projectId, "project")
		nodes.push({
			id: projectNodeId,
			kind: "concept",
			label: report.project.name,
			confidence: MAX_CONFIDENCE,
			provenance,
		})

		// Languages are detected deterministically — full confidence. De-duplicate
		// and sort so the derived graph is stable regardless of scan ordering.
		for (const language of unique(report.languages)) {
			const id = nodeId(projectId, `lang:${language}`)
			nodes.push({
				id,
				kind: "concept",
				label: language,
				confidence: MAX_CONFIDENCE,
				provenance,
			})
			relationships.push({
				id: relId(projectId, `defines:lang:${language}`),
				kind: "defines",
				from: projectNodeId,
				to: id,
				confidence: MAX_CONFIDENCE,
				provenance,
			})
		}

		// Frameworks are dependencies the project relies on.
		for (const framework of unique(report.frameworks)) {
			const id = nodeId(projectId, `framework:${framework}`)
			nodes.push({
				id,
				kind: "dependency",
				label: framework,
				confidence: FRAMEWORK_CONFIDENCE,
				provenance,
			})
			relationships.push({
				id: relId(projectId, `depends-on:framework:${framework}`),
				kind: "depends-on",
				from: projectNodeId,
				to: id,
				confidence: FRAMEWORK_CONFIDENCE,
				provenance,
			})
		}

		// ---- Graph v2: files, symbols, imports, manifest dependencies. ----
		// Regex-extracted facts are near-certain but mechanical, so they earn
		// high — not full — confidence. Everything stays deterministic: inputs
		// are sorted before derivation and node ids are stable.
		const factConfidence = confidence(0.95)

		const fileNodeId = (path: string): NodeId => nodeId(projectId, `file:${path}`)
		if (report.files !== undefined) {
			for (const file of [...report.files].sort((a, b) => a.path.localeCompare(b.path))) {
				const id = fileNodeId(file.path)
				nodes.push({
					id,
					kind: "file",
					label: file.path,
					confidence: MAX_CONFIDENCE,
					provenance,
				})
				relationships.push({
					id: relId(projectId, `defines:file:${file.path}`),
					kind: "defines",
					from: projectNodeId,
					to: id,
					confidence: MAX_CONFIDENCE,
					provenance,
				})
			}
		}

		if (report.symbols !== undefined) {
			const seen = new Set<string>()
			const sorted = [...report.symbols].sort(
				(a, b) =>
					a.file.localeCompare(b.file) || a.name.localeCompare(b.name),
			)
			for (const symbol of sorted) {
				const key = `${symbol.file}#${symbol.name}`
				if (seen.has(key)) continue
				seen.add(key)
				const id = nodeId(projectId, `symbol:${key}`)
				nodes.push({
					id,
					kind: "symbol",
					label: `${symbol.name} (${symbol.kind}) in ${symbol.file}`,
					confidence: factConfidence,
					provenance,
				})
				relationships.push({
					id: relId(projectId, `defines:symbol:${key}`),
					kind: "defines",
					from: fileNodeId(symbol.file),
					to: id,
					confidence: factConfidence,
					provenance,
				})
			}
		}

		if (report.imports !== undefined) {
			const seen = new Set<string>()
			const sorted = [...report.imports].sort(
				(a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to),
			)
			for (const edge of sorted) {
				const key = `${edge.from}->${edge.to}`
				if (seen.has(key)) continue
				seen.add(key)
				if (edge.external) {
					// External specifiers hang off a dependency node named by the
					// package root (@scope/pkg/sub -> @scope/pkg, pkg/sub -> pkg).
					const pkg = packageRoot(edge.to)
					const depId = nodeId(projectId, `dep:${pkg}`)
					if (!nodes.some((n) => n.id === depId)) {
						nodes.push({
							id: depId,
							kind: "dependency",
							label: pkg,
							confidence: factConfidence,
							provenance,
						})
					}
					relationships.push({
						id: relId(projectId, `imports:${key}`),
						kind: "imports",
						from: fileNodeId(edge.from),
						to: depId,
						confidence: factConfidence,
						provenance,
					})
				} else {
					relationships.push({
						id: relId(projectId, `imports:${key}`),
						kind: "imports",
						from: fileNodeId(edge.from),
						to: fileNodeId(edge.to),
						confidence: factConfidence,
						provenance,
					})
				}
			}
		}

		if (report.dependencies !== undefined) {
			for (const dep of unique(report.dependencies.map((d) => d.name))) {
				const depId = nodeId(projectId, `dep:${dep}`)
				if (!nodes.some((n) => n.id === depId)) {
					nodes.push({
						id: depId,
						kind: "dependency",
						label: dep,
						confidence: factConfidence,
						provenance,
					})
				}
				const relKey = `depends-on:dep:${dep}`
				if (!relationships.some((r) => r.id === relId(projectId, relKey))) {
					relationships.push({
						id: relId(projectId, relKey),
						kind: "depends-on",
						from: projectNodeId,
						to: depId,
						confidence: factConfidence,
						provenance,
					})
				}
			}
		}

		const graph: KnowledgeGraph = { projectId, nodes, relationships }
		this.#graphs.set(projectId, graph)
		return Promise.resolve(ok(graph))
	}

	query(query: KnowledgeQuery): Promise<Result<KnowledgeGraph>> {
		const graph = this.#graphs.get(query.projectId)
		if (graph === undefined) {
			return Promise.resolve(
				err(
					makeError(
						"not-found",
						`No knowledge graph has been built for project "${query.projectId}". Call build() first.`,
					),
				),
			)
		}
		if (query.kinds === undefined || query.kinds.length === 0) {
			return Promise.resolve(ok(graph))
		}

		const allowed = new Set<string>(query.kinds)
		const nodes = graph.nodes.filter((node) => allowed.has(node.kind))
		const keptIds = new Set<string>(nodes.map((node) => node.id))
		// Keep only relationships whose endpoints both survive the node filter,
		// so the returned subgraph stays internally consistent.
		const relationships = graph.relationships.filter(
			(relationship) =>
				keptIds.has(relationship.from) && keptIds.has(relationship.to),
		)
		return Promise.resolve(
			ok({ projectId: graph.projectId, nodes, relationships }),
		)
	}
}

/** Stable, deterministic node id derived from the project and a discriminator. */
function nodeId(projectId: ProjectId, discriminator: string): NodeId {
	return `kn_${projectId}#${discriminator}` as NodeId
}

/** Stable, deterministic relationship id. */
function relId(projectId: ProjectId, discriminator: string): RelationshipId {
	return `kr_${projectId}#${discriminator}` as RelationshipId
}

/** De-duplicate while sorting, so derived structure never depends on input order. */
function unique(values: readonly string[]): readonly string[] {
	return [...new Set(values)].sort()
}

/** Root package name of an import specifier: `@scope/pkg/sub` -> `@scope/pkg`, `pkg/sub` -> `pkg`. */
function packageRoot(specifier: string): string {
	const parts = specifier.split("/")
	if (specifier.startsWith("@") && parts.length >= 2) return `${parts[0]}/${parts[1]}`
	return parts[0] ?? specifier
}
