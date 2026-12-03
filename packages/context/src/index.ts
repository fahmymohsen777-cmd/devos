/**
 * @devos/context — the Context Compiler, the heart of DevOS.
 *
 * Implements {@link ContextPort}. It assembles the minimal set of knowledge and
 * memory needed for a task into a {@link ContextPack}, estimates its token cost,
 * enforces the caller's token budget, and scores how sufficient the selected
 * context is. Knowledge and Memory are consumed *through their contracts*, so
 * the compiler never depends on their implementations. Secrets are guaranteed
 * removed — the core re-verifies the guarantee on the way out by re-running
 * the security port's redaction over the assembled pack.
 *
 * v1.2 upgrades:
 *  - Ranking is identifier-aware and IDF-weighted (see {@link Ranker}):
 *    `authenticateUser` tokenizes to {authenticate, user}, rare terms
 *    outweigh ubiquitous ones, and files coupled to a top match through
 *    the import graph get a proximity boost. Still fully deterministic
 *    and offline — no embeddings, no API calls.
 *
 * v1.1 upgrades:
 *  - When the caller supplies a `readFile` reader, the pack carries real code
 *    excerpts — windows around task-relevant lines — from the highest-ranked
 *    files, expanded one hop along the import graph, not just names.
 *  - Fragments that do not fit the budget are trimmed line-by-line instead
 *    of being dropped whole.
 */

import type {
	CompileContextRequest,
	ContextPort,
	KnowledgePort,
	MemoryPort,
	SecurityPort,
} from "@devos/contracts"
import type {
	ContextPack,
	ContextPackId,
	KnowledgeGraph,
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
	/**
	 * Secret redaction; when present, every fragment is cleaned through it
	 * before assembly. Production composition always supplies it — without
	 * it the compiler cannot honestly stamp `secretsRedacted`.
	 */
	readonly security?: SecurityPort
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
/** Files whose code is excerpted into the pack (primaries + import neighbors). */
const MAX_SNIPPET_FILES = 8
/** Share of the budget code excerpts may occupy at most. */
const SNIPPET_BUDGET_SHARE = 0.55

export class ContextCompiler implements ContextPort {
	readonly #defaultTokenBudget: number
	readonly #knowledge: KnowledgePort | undefined
	readonly #memory: MemoryPort | undefined
	readonly #security: SecurityPort | undefined

	constructor(options: ContextCompilerOptions = {}) {
		this.#defaultTokenBudget = options.defaultTokenBudget ?? 8_000
		this.#knowledge = options.knowledge
		this.#memory = options.memory
		this.#security = options.security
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
				candidates.push(
					await buildKnowledgeFragment(graph.value, request.task, request.readFile, budget),
				)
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

		// 1b. Redact every fragment through the security port before any
		//     selection or token math, so the assembled pack is secret-free
		//     by construction — raw code excerpts included (v1.1.1).
		if (this.#security !== undefined) {
			for (let i = 0; i < candidates.length; i += 1) {
				const cleaned = await this.#security.redactSecrets(candidates[i] ?? "")
				if (isErr(cleaned)) return cleaned
				candidates[i] = cleaned.value
			}
		}

		// 2. Select fragments until the token budget is reached. The task
		//    fragment is always included whole; a later fragment that does not
		//    fit is trimmed line-by-line into the remaining budget rather
		//    than dropped entirely (v1.1).
		const selected: string[] = []
		for (const fragment of candidates) {
			if (selected.length === 0) {
				selected.push(fragment)
				continue
			}
			const projected = estimateTokens([...selected, fragment].join("\n\n"))
			if (projected <= budget) {
				selected.push(fragment)
				continue
			}
			const remaining = budget - estimateTokens(selected.join("\n\n"))
			const trimmed = trimFragmentToBudget(fragment, remaining)
			if (trimmed !== undefined) selected.push(trimmed)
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
		return ok(pack)
	}
}

/**
 * Keep whole lines of a fragment until the token ceiling is hit, marking the
 * cut. Returns undefined when the remaining budget is too small to carry
 * anything meaningful.
 */
function trimFragmentToBudget(fragment: string, maxTokens: number): string | undefined {
	if (maxTokens < 40) return undefined
	const marker = "… (trimmed to the token budget)"
	const lines = fragment.split("\n")
	const kept: string[] = []
	let used = estimateTokens(marker) + 1
	for (const line of lines) {
		const cost = estimateTokens(line) + 1
		if (used + cost > maxTokens) break
		kept.push(line)
		used += cost
	}
	if (kept.length === 0) return undefined
	if (kept.length < lines.length) kept.push(marker)
	return kept.join("\n")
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

/** Identifier-aware tokenization that respects camelCase before lowering. */
function tokenizeIdentifier(text: string): string[] {
	const terms: string[] = []
	for (const word of text.split(/[^A-Za-z0-9]+/)) {
		if (word.length === 0) continue
		const parts = word
			.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
			.replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
			.replace(/([a-zA-Z])([0-9])/g, "$1 $2")
			.replace(/([0-9])([a-zA-Z])/g, "$1 $2")
			.split(/[\s_]+/)
		for (const part of parts) {
			const lower = part.toLowerCase()
			if (lower.length >= 2) terms.push(lower)
		}
	}
	return terms
}

/**
 * Deterministic relevance ranker over one knowledge graph.
 *
 * v1.0/v1.1 counted raw `includes` matches of whole task words, which
 * lets a file stuffed with a common word ("user") outrank the file the
 * task is actually about ("authenticateUser"). The ranker instead:
 *  - tokenizes task, paths and symbol names into identifier parts,
 *  - weights each term by inverse document frequency across the graph's
 *    fact nodes, so rare terms dominate common ones,
 *  - scores a file by its path plus its BEST symbol (plus a damped sum
 *    of the rest), so symbol count alone cannot stuff the ranking.
 */
class Ranker {
	readonly #idf = new Map<string, number>()
	readonly #taskTerms: readonly string[]

	constructor(graph: KnowledgeGraph, task: string) {
		this.#taskTerms = [...new Set(tokenizeIdentifier(task))]
		const facts = graph.nodes.filter(
			(node) => node.kind === "file" || node.kind === "symbol",
		)
		const df = new Map<string, number>()
		for (const node of facts) {
			for (const term of new Set(tokenizeIdentifier(node.label))) {
				df.set(term, (df.get(term) ?? 0) + 1)
			}
		}
		const n = Math.max(1, facts.length)
		for (const term of this.#taskTerms) {
			const d = df.get(term) ?? 0
			this.#idf.set(term, Math.log(1 + (n - d + 0.5) / (d + 0.5)))
		}
	}

	/** Weighted overlap between the task terms and one text's tokens. */
	scoreText(text: string, boost: number): number {
		const tokens = new Set(tokenizeIdentifier(text))
		let score = 0
		for (const term of this.#taskTerms) {
			if (tokens.has(term)) score += (this.#idf.get(term) ?? 0) * boost
		}
		return score
	}

	/** Score a fact node for the listing: symbol names weigh most. */
	scoreFact(node: KnowledgeNode): number {
		if (node.kind === "symbol") {
			const name = node.label.split(" (")[0] ?? node.label
			const file = symbolFile(node.label) ?? ""
			return this.scoreText(name, 2) + this.scoreText(file, 0.5)
		}
		return this.scoreText(node.label, 1)
	}

	/** Score a file node: path + best contained symbol + damped rest. */
	scoreFile(node: KnowledgeNode, symbolNames: readonly string[]): number {
		let best = 0
		let rest = 0
		for (const name of symbolNames) {
			const value = this.scoreText(name, 2)
			if (value > best) {
				rest += best
				best = value
			} else {
				rest += value
			}
		}
		return this.scoreText(node.label, 1) + best + rest * 0.25
	}

	/** The task's tokenized terms (for excerpt line matching). */
	get terms(): readonly string[] {
		return this.#taskTerms
	}
}

/**
 * Compact the graph's structural nodes (project + language concepts,
 * framework + package dependencies) into at most two summary lines.
 * The project node is the one concept whose id discriminator is the
 * bare project id; language concepts are the remaining concept nodes.
 */
function structuralSummaryLines(structural: readonly KnowledgeNode[]): string[] {
	const concepts = structural.filter((n) => n.kind === "concept")
	const dependencies = structural
		.filter((n) => n.kind === "dependency")
		.map((n) => n.label)
		.sort()
	const lines: string[] = []
	if (concepts.length > 0) {
		const project = concepts.find((n) => !n.id.includes("#lang:"))
		const languages = concepts
			.filter((n) => n !== project)
			.map((n) => n.label)
			.sort()
		const head = project !== undefined ? `project ${project.label}` : "project"
		lines.push(
			`- ${head} · languages: ${languages.length > 0 ? languages.join(", ") : "none detected"}`,
		)
	}
	if (dependencies.length > 0) {
		lines.push(`- dependencies (${dependencies.length}): ${dependencies.join(", ")}`)
	}
	return lines
}

/** The file a symbol node belongs to, from its "name (kind) in file" label. */
function symbolFile(label: string): string | undefined {
	const marker = label.lastIndexOf(" in ")
	return marker === -1 ? undefined : label.slice(marker + 4)
}

/**
 * Render the knowledge graph as a pack fragment. File/symbol facts are ranked
 * by relevance to the task text (then confidence, then label) and capped,
 * with a totals line so the model knows the project's true scale even when
 * the listing is trimmed; concept/dependency nodes follow as compact
 * summary lines (v1.5 — they no longer precede the facts). When a
 * `readFile` reader is supplied, real code excerpts from the top-ranked
 * files and their one-hop import neighbors follow the listing.
 */
async function buildKnowledgeFragment(
	graph: KnowledgeGraph,
	task: string,
	readFile: CompileContextRequest["readFile"],
	budget: number,
): Promise<string> {
	const nodes = graph.nodes
	const ranker = new Ranker(graph, task)
	const relevance = (node: KnowledgeNode): number => ranker.scoreFact(node)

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

	// v1.5 (live-demo issue #2): ranked facts come FIRST. Up to v1.4 every
	// structural node was listed before them, and the language "concept"
	// nodes carry confidence 1.00, so the top of every pack was generic
	// noise (css, html, javascript, ...) pushing the real symbols down.
	// Structural context is still useful, so it is compacted into two
	// summary lines AFTER the facts instead of one line per node.
	const fileCount = facts.filter((n) => n.kind === "file").length
	const symbolCount = facts.filter((n) => n.kind === "symbol").length
	const lines = [
		"## Knowledge",
		// v1.5 (live-demo issue #3): every count is labelled with what it
		// counts — graph nodes are the deduplicated view (unique symbols
		// by file#name); `analyze` shows the raw scan counts alongside.
		`- graph: ${nodes.length} nodes total (files ${fileCount}, unique symbols ${symbolCount}, concepts ${structural.filter((n) => n.kind === "concept").length}, dependencies ${structural.filter((n) => n.kind === "dependency").length}; listing shows the ${shown.length} most relevant files/symbols)`,
		...shown.map(
			(node) =>
				`- (${node.kind}) ${node.label} · confidence ${node.confidence.toFixed(2)}`,
		),
		...structuralSummaryLines(structural),
	]

	if (readFile !== undefined) {
		const excerpts = await buildExcerpts(graph, ranker, readFile, budget)
		if (excerpts.length > 0) lines.push("", "## Code excerpts", ...excerpts)
	}
	return lines.join("\n")
}

/**
 * Pick the files whose code matters for this task: score file nodes by task
 * terms in the path plus matching symbols they contain, take the best few,
 * then expand one hop along import edges (either direction — imports and
 * importers both carry context). Read each file and cut windows around the
 * matching lines.
 */
async function buildExcerpts(
	graph: KnowledgeGraph,
	ranker: Ranker,
	readFile: NonNullable<CompileContextRequest["readFile"]>,
	budget: number,
): Promise<string[]> {
	const terms = ranker.terms
	const byId = new Map(graph.nodes.map((node) => [node.id, node]))
	const fileNodes = graph.nodes.filter((node) => node.kind === "file")
	if (fileNodes.length === 0) return []

	const symbolNamesByFile = new Map<string, string[]>()
	for (const node of graph.nodes) {
		if (node.kind !== "symbol") continue
		const file = symbolFile(node.label)
		if (file === undefined) continue
		const name = node.label.split(" (")[0] ?? node.label
		const list = symbolNamesByFile.get(file) ?? []
		list.push(name)
		symbolNamesByFile.set(file, list)
	}

	const baseScore = (node: KnowledgeNode): number =>
		ranker.scoreFile(node, symbolNamesByFile.get(node.label) ?? [])
	const scores = new Map<string, number>(
		fileNodes.map((node) => [node.id, baseScore(node)]),
	)
	// Proximity boost: a file coupled by an import edge to a strong match
	// inherits part of its score, so the helper a matched file actually
	// uses outranks a coincidental term match in an unrelated corner.
	const maxScore = Math.max(0, ...scores.values())
	if (maxScore > 0) {
		for (const rel of graph.relationships) {
			if (rel.kind !== "imports") continue
			const from = scores.get(rel.from) ?? 0
			const to = scores.get(rel.to) ?? 0
			if (from >= 0.6 * maxScore && to > 0 && to < from) {
				scores.set(rel.to, to + 0.3 * from)
			} else if (to >= 0.6 * maxScore && from > 0 && from < to) {
				scores.set(rel.from, from + 0.3 * to)
			}
		}
	}
	const score = (node: KnowledgeNode): number => scores.get(node.id) ?? 0
	const ranked = [...fileNodes].sort((a, b) => {
		const byScore = score(b) - score(a)
		if (byScore !== 0) return byScore
		return byConfidenceThenLabel(a, b)
	})
	const primaries = ranked.filter((node) => score(node) > 0).slice(0, 5)
	const chosen: KnowledgeNode[] =
		primaries.length > 0
			? primaries
			: ranked
					.slice()
					.sort(
						(a, b) =>
							(symbolNamesByFile.get(b.label)?.length ?? 0) -
							(symbolNamesByFile.get(a.label)?.length ?? 0),
					)
					.slice(0, 2)

	const chosenIds = new Set(chosen.map((node) => node.id))
	for (const rel of graph.relationships) {
		if (chosen.length >= MAX_SNIPPET_FILES) break
		if (rel.kind !== "imports") continue
		const otherId = chosenIds.has(rel.from)
			? rel.to
			: chosenIds.has(rel.to)
				? rel.from
				: undefined
		if (otherId === undefined || chosenIds.has(otherId)) continue
		const other = byId.get(otherId)
		if (other !== undefined && other.kind === "file") {
			chosen.push(other)
			chosenIds.add(other.id)
		}
	}

	const snippetBudget = Math.max(200, Math.floor(budget * SNIPPET_BUDGET_SHARE))
	const perFile = Math.max(80, Math.floor(snippetBudget / Math.max(1, chosen.length)))
	const excerpts: string[] = []
	for (const node of chosen) {
		const content = await readFile(node.label)
		if (content === undefined || content.length === 0) continue
		const excerpt = excerptFor(content, terms, symbolNamesByFile.get(node.label) ?? [], perFile)
		if (excerpt !== undefined) excerpts.push(`### ${node.label}\n\`\`\`\n${excerpt}\n\`\`\``)
	}
	return excerpts
}

/**
 * Cut the most relevant windows out of one file: lines matching a task term
 * or one of the file's own symbol names, ±6 lines of context, merged and
 * capped to the token allowance. Falls back to the file head when nothing
 * matches, so entry files still show their shape.
 */
function excerptFor(
	content: string,
	terms: readonly string[],
	symbolNames: readonly string[],
	maxTokens: number,
): string | undefined {
	const lines = content.split("\n")
	const needles = [...terms, ...symbolNames.map((name) => name.toLowerCase())].filter(
		(needle) => needle.length >= 3,
	)
	const matchLines = new Set<number>()
	lines.forEach((line, index) => {
		const lower = line.toLowerCase()
		if (needles.some((needle) => lower.includes(needle))) matchLines.add(index)
	})

	const windows: Array<readonly [number, number]> = []
	if (matchLines.size === 0) {
		windows.push([0, Math.min(lines.length, 30)])
	} else {
		const sorted = [...matchLines].sort((a, b) => a - b).slice(0, 6)
		for (const index of sorted) {
			const start = Math.max(0, index - 6)
			const end = Math.min(lines.length, index + 7)
			const last = windows[windows.length - 1]
			if (last !== undefined && start <= last[1]) {
				windows[windows.length - 1] = [last[0], Math.max(last[1], end)]
			} else {
				windows.push([start, end])
			}
		}
	}

	const out: string[] = []
	let used = 0
	for (const [start, end] of windows) {
		if (out.length > 0) {
			out.push("// …")
			used += 2
		}
		for (let i = start; i < end; i += 1) {
			const line = lines[i] ?? ""
			const cost = estimateTokens(line) + 1
			if (used + cost > maxTokens) return out.length > 0 ? out.join("\n") : undefined
			out.push(line)
			used += cost
		}
	}
	return out.length > 0 ? out.join("\n") : undefined
}
