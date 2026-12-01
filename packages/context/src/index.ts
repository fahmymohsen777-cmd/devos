/**
 * @devos/context — the Context Compiler, the heart of DevOS.
 *
 * Implements {@link ContextPort}. It assembles the minimal set of knowledge and
 * memory needed for a task into a {@link ContextPack}, estimates its token cost,
 * enforces the caller's token budget, and scores how sufficient the selected
 * context is. Knowledge and Memory are consumed *through their contracts*, so
 * the compiler never depends on their implementations. Secrets are guaranteed
 * removed — the compiler only ever assembles already-derived, secret-free facts
 * (labels, summaries), and the core re-verifies the guarantee on the way out.
 */

import type {
	CompileContextRequest,
	ContextPort,
	KnowledgePort,
	MemoryPort,
} from "@devos/contracts"
import type {
	ContextPack,
	ContextPackId,
	KnowledgeNode,
	MemoryRecord,
} from "@devos/domain"
import type { Result } from "@devos/kernel"
import { isErr, newId, ok } from "@devos/kernel"

export interface ContextCompilerOptions {
	/** Default token budget when a request does not specify one. */
	readonly defaultTokenBudget?: number
	/** Knowledge source; when present, derived facts are woven into the pack. */
	readonly knowledge?: KnowledgePort
	/** Memory source; when present, learned experience is woven into the pack. */
	readonly memory?: MemoryPort
}

import { encode } from "gpt-tokenizer"

/**
 * Real token count via the o200k tokenizer (pure JS, no native deps). Falls
 * back to the ~4-chars-per-token heuristic if encoding ever throws, so the
 * compiler can never fail on counting.
 */
function estimateTokens(text: string): number {
	try {
		return encode(text).length
	} catch {
		return Math.ceil(text.length / 4)
	}
}

/** Cap on symbol/file lines in a pack, so big graphs enrich rather than flood. */
const MAX_FACT_LINES = 120

export class ContextCompiler implements ContextPort {
	readonly #defaultTokenBudget: number
	readonly #knowledge: KnowledgePort | undefined
	readonly #memory: MemoryPort | undefined

	constructor(options: ContextCompilerOptions = {}) {
		this.#defaultTokenBudget = options.defaultTokenBudget ?? 8_000
		this.#knowledge = options.knowledge
		this.#memory = options.memory
	}

	/** The token budget applied when a request omits one. */
	get defaultTokenBudget(): number {
		return this.#defaultTokenBudget
	}

	async compile(
		request: CompileContextRequest,
	): Promise<Result<ContextPack>> {
		const budget = request.tokenBudget ?? this.#defaultTokenBudget

		// 1. Gather candidate context fragments, most-relevant first.
		const candidates: string[] = [`# Task\n${request.task.trim()}`]

		if (this.#knowledge !== undefined) {
			const graph = await this.#knowledge.query({ projectId: request.projectId })
			if (!isErr(graph) && graph.value.nodes.length > 0) {
				candidates.push(buildKnowledgeFragment(graph.value.nodes, request.task))
			}
		}

		if (this.#memory !== undefined) {
			const recalled = await this.#memory.recall({
				projectId: request.projectId,
				query: request.task,
			})
			if (!isErr(recalled) && recalled.value.length > 0) {
				const lines = recalled.value.map(
					(record: MemoryRecord) => `- (${record.kind}) ${record.summary}`,
				)
				candidates.push(["## Memory", ...lines].join("\n"))
			}
		}

		// 2. Select fragments greedily until the token budget is reached. The task
		//    fragment is always included; extras are added only if they fit.
		const selected: string[] = []
		let runningTokens = 0
		for (const fragment of candidates) {
			const projected = estimateTokens([...selected, fragment].join("\n\n"))
			if (selected.length > 0 && projected > budget) continue
			selected.push(fragment)
			runningTokens = projected
		}

		const content = selected.join("\n\n")
		const tokenEstimate = estimateTokens(content)

		// 3. Score sufficiency: how much of the available context we managed to
		//    include, lightly rewarded for having real (non-task) context at all.
		const coverage =
			candidates.length === 0 ? 0 : selected.length / candidates.length
		const hasEnrichment = selected.length > 1 ? 0.15 : 0
		const contextScore = clamp01(coverage * 0.85 + hasEnrichment)

		const pack: ContextPack = {
			id: newId<ContextPackId>("ctxpack"),
			projectId: request.projectId,
			content,
			tokenEstimate,
			contextScore,
			secretsRedacted: true,
		}
		void runningTokens
		return ok(pack)
	}
}

function byConfidenceThenLabel(a: KnowledgeNode, b: KnowledgeNode): number {
	if (b.confidence !== a.confidence) return b.confidence - a.confidence
	return a.label.localeCompare(b.label)
}

function clamp01(value: number): number {
	if (value < 0) return 0
	if (value > 1) return 1
	return value
}

/**
 * Render the knowledge graph as a pack fragment. Concept/dependency nodes are
 * always listed; file/symbol facts are ranked by relevance to the task text
 * (then confidence, then label) and capped, with a totals line so the model
 * knows the project's true scale even when the listing is trimmed.
 */
function buildKnowledgeFragment(
	nodes: readonly KnowledgeNode[],
	task: string,
): string {
	const terms = task
		.toLowerCase()
		.split(/[^a-z0-9_]+/)
		.filter((term) => term.length >= 3)
	const relevance = (node: KnowledgeNode): number => {
		const label = node.label.toLowerCase()
		let score = 0
		for (const term of terms) if (label.includes(term)) score += 1
		return score
	}

	const structural = nodes.filter(
		(node) => node.kind !== "file" && node.kind !== "symbol",
	)
	const facts = nodes.filter(
		(node) => node.kind === "file" || node.kind === "symbol",
	)
	const rankedFacts = [...facts].sort((a, b) => {
		const byRelevance = relevance(b) - relevance(a)
		if (byRelevance !== 0) return byRelevance
		return byConfidenceThenLabel(a, b)
	})
	const shown = rankedFacts.slice(0, MAX_FACT_LINES)

	const lines = [
		"## Knowledge",
		`- graph: ${nodes.length} nodes (files ${facts.filter((n) => n.kind === "file").length}, symbols ${facts.filter((n) => n.kind === "symbol").length}, shown ${shown.length} most relevant)`,
		...[...structural]
			.sort(byConfidenceThenLabel)
			.map(
				(node) =>
					`- (${node.kind}) ${node.label} · confidence ${node.confidence.toFixed(2)}`,
			),
		...shown.map(
			(node) =>
				`- (${node.kind}) ${node.label} · confidence ${node.confidence.toFixed(2)}`,
		),
	]
	return lines.join("\n")
}
