/**
 * @devos/config — the developer's owned settings and policies.
 *
 * Implements {@link ConfigPort}. This scaffold ships a fully-functional
 * in-memory store; a persistent, file-backed implementation lands later behind
 * the same contract (it would delegate durability to @devos/storage). It holds
 * no secrets and makes no orchestration decisions.
 */

import type { ConfigPort } from "@devos/contracts"
import type { Result } from "@devos/kernel"
import { ok } from "@devos/kernel"

export interface ConfigServiceOptions {
	/** Seed values the service starts with. */
	readonly initial?: Readonly<Record<string, string>>
}

export class ConfigService implements ConfigPort {
	readonly #values: Map<string, string>

	constructor(options: ConfigServiceOptions = {}) {
		this.#values = new Map(Object.entries(options.initial ?? {}))
	}

	get(key: string): Promise<Result<string | undefined>> {
		return Promise.resolve(ok(this.#values.get(key)))
	}

	set(key: string, value: string): Promise<Result<void>> {
		this.#values.set(key, value)
		return Promise.resolve(ok(undefined))
	}

	all(): Promise<Result<Readonly<Record<string, string>>>> {
		return Promise.resolve(ok(Object.fromEntries(this.#values)))
	}
}
