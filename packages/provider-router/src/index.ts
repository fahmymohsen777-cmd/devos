/**
 * @devos/provider-router — deterministic mediation between the core and providers.
 *
 * Implements {@link ProviderRouterPort}. It keeps a registry of providers and
 * chooses one per request by policy — never hard-wiring a vendor. This scaffold
 * ships a functional registry plus a deterministic "first capable provider"
 * default policy; richer cost/latency/quality policy lands behind the same
 * contract. Actual dispatch to an adapter is performed by the caller using
 * @devos/provider-sdk.
 */

import type {
	ProviderRouterPort,
	RouteDecision,
	RoutePreference,
	RouteRequest,
} from "@devos/contracts"
import type { Provider } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { makeError, ok, err } from "@devos/kernel"

export interface ProviderRouterOptions {
	/** Default routing policy when a request does not state a preference. */
	readonly policy?: RoutePreference
}

export class ProviderRouter implements ProviderRouterPort {
	readonly #providers: Provider[] = []
	readonly #policy: RoutePreference

	constructor(options: ProviderRouterOptions = {}) {
		this.#policy = options.policy ?? "cheapest"
	}

	register(provider: Provider): void {
		const exists = this.#providers.some((p) => p.id === provider.id)
		if (!exists) this.#providers.push(provider)
	}

	route(request: RouteRequest): Promise<Result<RouteDecision>> {
		const capable = this.#providers.filter((provider) =>
			provider.capabilities.includes(request.capability),
		)
		if (capable.length === 0) {
			return Promise.resolve(
				err(
					makeError(
						"unavailable",
						`No registered provider advertises capability "${request.capability}".`,
					),
				),
			)
		}

		const policy = request.prefer ?? this.#policy
		const candidate = pickByPolicy(capable, policy)
		const rationale =
			policy === "cheapest" && candidate.costPer1kTokens !== undefined
				? `Selected "${candidate.displayName}" as the cheapest capable provider (~$${candidate.costPer1kTokens}/1k tokens) for "${request.capability}".`
				: policy === "fastest" && candidate.typicalLatencyMs !== undefined
					? `Selected "${candidate.displayName}" as the fastest capable provider (~${candidate.typicalLatencyMs}ms typical) for "${request.capability}".`
					: `Selected "${candidate.displayName}" as the first registered provider supporting "${request.capability}".`
		const decision: RouteDecision = { providerId: candidate.id, rationale }
		return Promise.resolve(ok(decision))
	}
}

/**
 * Deterministic policy pick. Providers without the relevant metadata sort
 * last; ties keep registration order, so routing is stable across runs.
 */
function pickByPolicy(providers: readonly Provider[], policy: RoutePreference): Provider {
	if (policy === "first" || providers.length === 1) return providers[0] as Provider
	const key =
		policy === "cheapest"
			? (p: Provider): number => p.costPer1kTokens ?? Number.POSITIVE_INFINITY
			: (p: Provider): number => p.typicalLatencyMs ?? Number.POSITIVE_INFINITY
	let best = providers[0] as Provider
	for (const provider of providers) {
		if (key(provider) < key(best)) best = provider
	}
	// If nobody carries metadata, the policy degenerates to "first".
	return best
}
