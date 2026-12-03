/**
 * @devos/memory — persistent, validated project memory.
 *
 * Implements {@link MemoryPort}. Memory records learned experience —
 * decisions, conventions, corrections — each with confidence and provenance,
 * and it is always subordinate to the Knowledge Graph: it may never contradict
 * verified knowledge.
 *
 * Records live in-process and, when a {@link StoragePort} is supplied, are
 * also persisted through it (one snapshot per project, key
 * `memory:<projectId>`) so memory survives across sessions. Validation is
 * strict: an empty project id or summary, or a confidence outside [0, 1], is
 * a validation error — never silently stored.
 */

import type {
	MemoryPort,
	RecallRequest,
	RememberRequest,
	StoragePort,
} from "@devos/contracts"
import type { MemoryId, MemoryRecord } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { err, isErr, makeError, newId, ok } from "@devos/kernel"

export interface MemoryServiceOptions {
	/** Persistence boundary; when present, records survive across processes. */
	readonly storage?: StoragePort
	/** Clock override for tests (returns an ISO-8601 timestamp). */
	readonly now?: () => string
}

export class MemoryService implements MemoryPort {
	readonly #storage: StoragePort | undefined
	readonly #now: () => string
	readonly #records = new Map<string, MemoryRecord[]>()
	readonly #loaded = new Set<string>()

	constructor(options: MemoryServiceOptions = {}) {
		this.#storage = options.storage
		this.#now = options.now ?? (() => new Date().toISOString())
	}

	async remember(request: RememberRequest): Promise<Result<MemoryRecord>> {
		const { projectId, record } = request
		if (projectId.trim().length === 0) {
			return err(makeError("validation", "remember requires a non-empty projectId."))
		}
		if (record.summary.trim().length === 0) {
			return err(makeError("validation", "remember requires a non-empty summary."))
		}
		if (!Number.isFinite(record.confidence) || record.confidence < 0 || record.confidence > 1) {
			return err(makeError("validation", "memory confidence must be within [0, 1]."))
		}
		if (record.projectId !== undefined && record.projectId !== projectId) {
			return err(makeError("validation", "record projectId does not match the request projectId."))
		}

		await this.#ensureLoaded(projectId)

		const stored: MemoryRecord = {
			...record,
			projectId,
			id: newId<MemoryId>("memory"),
			learnedAt: this.#now(),
		}
		const list = this.#records.get(projectId) ?? []
		list.push(stored)
		this.#records.set(projectId, list)

		if (this.#storage !== undefined) {
			const saved = await this.#storage.save(`memory:${projectId}`, list)
			if (isErr(saved)) return saved
		}
		return ok(stored)
	}

	async recall(request: RecallRequest): Promise<Result<readonly MemoryRecord[]>> {
		const { projectId } = request
		if (projectId.trim().length === 0) {
			return err(makeError("validation", "recall requires a non-empty projectId."))
		}
		await this.#ensureLoaded(projectId)
		const list = this.#records.get(projectId) ?? []

		const query = request.query?.trim().toLowerCase()
		if (query === undefined || query.length === 0) {
			return ok([...list].sort(byConfidenceThenRecency))
		}
		const terms = queryTerms(query)
		if (terms.length === 0) {
			return ok([...list].sort(byConfidenceThenRecency))
		}
		const scored = list
			.map((record) => ({ record, score: relevance(record, terms) }))
			.filter((entry) => entry.score > 0)
			.sort((a, b) => b.score - a.score || byConfidenceThenRecency(a.record, b.record))
		return ok(scored.map((entry) => entry.record))
	}

	/** Load persisted records for a project once, when storage is attached. */
	async #ensureLoaded(projectId: string): Promise<void> {
		if (this.#storage === undefined || this.#loaded.has(projectId)) return
		this.#loaded.add(projectId)
		const loaded = await this.#storage.load<readonly MemoryRecord[]>(`memory:${projectId}`)
		if (!isErr(loaded) && Array.isArray(loaded.value.value)) {
			const existing = this.#records.get(projectId) ?? []
			const seen = new Set(existing.map((r) => r.id))
			const merged = [...existing]
			for (const record of loaded.value.value) {
				if (!seen.has(record.id)) merged.push(record)
			}
			this.#records.set(projectId, merged)
		}
	}
}

/**
 * Split a recall query into matchable terms.
 *
 * Terms are lowercased and stripped of surrounding punctuation, so a
 * natural multi-word query — `"payment deploy prices"`, `payment?`,
 * `deploy,` — still matches the plain words inside a stored summary.
 */
export function queryTerms(query: string): string[] {
	const terms = query
		.toLowerCase()
		.split(/\s+/)
		.map((term) => term.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""))
		.filter((term) => term.length > 0)
	return [...new Set(terms)]
}

/**
 * Relevance of one record to the query terms: the number of distinct
 * terms that appear in the record.
 *
 * v1.5 (live-demo issue #1): the score is deliberately *monotonic* — it
 * counts matched terms and a record matches when at least one term hits.
 * Extra query terms can only raise a record's score, never dilute a
 * strong match below the threshold (the earlier failure mode, where a
 * three-word query missed a memory that a one-word query found). A
 * ratio-style score (matched / total terms) must never be used here.
 */
function relevance(record: MemoryRecord, terms: readonly string[]): number {
	const haystack = `${record.kind} ${record.summary}`.toLowerCase()
	let score = 0
	for (const term of terms) {
		if (haystack.includes(term)) score += 1
	}
	return score
}

function byConfidenceThenRecency(a: MemoryRecord, b: MemoryRecord): number {
	if (b.confidence !== a.confidence) return b.confidence - a.confidence
	return b.learnedAt.localeCompare(a.learnedAt)
}
