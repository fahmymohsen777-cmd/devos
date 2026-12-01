/**
 * @devos/provider-sdk — the Provider Abstraction Layer contract.
 *
 * Every AI provider integration conforms to {@link ProviderAdapter}. The core
 * consumes normalized intelligence through this boundary and never depends on
 * the identity or specifics of any single provider (PROVIDER_SDK_SPECIFICATION).
 * It depends only on the domain, kernel, and contracts.
 */

import type { Provider } from "@devos/domain"
import type { Result } from "@devos/kernel"
import type { ContextPack } from "@devos/domain"

/** A normalized request handed to a provider adapter. */
export interface ProviderRequest {
	readonly capability: string
	readonly pack: ContextPack
	/** Provider-neutral parameters (e.g. temperature); adapters map these. */
	readonly parameters?: Readonly<Record<string, number | string | boolean>>
}

/** A normalized response, isolating provider-specific shapes from the core. */
export interface ProviderResponse {
	readonly content: string
	readonly tokensPrompt: number
	readonly tokensCompletion: number
	/** Optional provider-reported model identifier, for logging only. */
	readonly model?: string
}

/**
 * The uniform contract every provider satisfies. Implementations translate the
 * normalized request/response to and from a specific provider's API, and never
 * leak provider-specific assumptions upward.
 */
export interface ProviderAdapter {
	/** The provider this adapter represents, used by routing policy. */
	readonly describe: () => Provider
	/** Whether this adapter can currently serve the given capability. */
	supports(capability: string): boolean
	/** Execute a normalized request against the provider. */
	send(request: ProviderRequest): Promise<Result<ProviderResponse>>
}

/** A registry of provider adapters, keyed by provider id. */
export interface ProviderRegistry {
	register(adapter: ProviderAdapter): void
	list(): readonly ProviderAdapter[]
}
