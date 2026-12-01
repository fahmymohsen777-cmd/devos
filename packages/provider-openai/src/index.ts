/**
 * @devos/provider-openai — a real {@link ProviderAdapter} for OpenAI-compatible
 * chat-completions endpoints (OpenAI, Azure OpenAI, OpenRouter, Ollama, LM
 * Studio, and anything else that speaks the same `/chat/completions` shape).
 *
 * DevOS treats providers as replaceable edge consumers: this adapter translates
 * the normalized {@link ProviderRequest} into a provider-specific HTTP call and
 * maps the response back into a normalized {@link ProviderResponse}. The key is
 * supplied by the developer (bring-your-own-key) — the adapter stores it, never
 * logs it, and leaks no provider-specific shape upward.
 */

import type { Provider, ProviderId } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { makeError, err, ok } from "@devos/kernel"
import type {
	ProviderAdapter,
	ProviderRequest,
	ProviderResponse,
} from "@devos/provider-sdk"

const DEFAULT_BASE_URL = "https://api.openai.com/v1"
const DEFAULT_MODEL = "gpt-4o-mini"
const DEFAULT_CAPABILITIES: readonly string[] = ["completion", "chat"]

export interface OpenAiProviderOptions {
	/** The developer's API key. Required; never logged. */
	readonly apiKey: string
	/** OpenAI-compatible base URL. Defaults to the OpenAI cloud endpoint. */
	readonly baseUrl?: string
	/** Model identifier to request. Defaults to a small, fast model. */
	readonly model?: string
	/** Stable provider id; defaults to a derived id. */
	readonly providerId?: ProviderId
	/** Human-readable name for logging and routing rationale. */
	readonly displayName?: string
	/** Advertised capabilities used by routing policy. */
	readonly capabilities?: readonly string[]
	/** Injectable fetch implementation (defaults to the global fetch). */
	readonly fetchImpl?: typeof fetch
}

/** The subset of the chat-completions response this adapter relies on. */
interface ChatCompletionResponse {
	readonly model?: string
	readonly choices?: ReadonlyArray<{
		readonly message?: { readonly content?: string }
	}>
	readonly usage?: {
		readonly prompt_tokens?: number
		readonly completion_tokens?: number
	}
}

export class OpenAiProvider implements ProviderAdapter {
	readonly #apiKey: string
	readonly #baseUrl: string
	readonly #model: string
	readonly #provider: Provider
	readonly #fetch: typeof fetch

	constructor(options: OpenAiProviderOptions) {
		if (options.apiKey.trim().length === 0) {
			throw new Error("OpenAiProvider requires a non-empty apiKey.")
		}
		this.#apiKey = options.apiKey
		this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
		this.#model = options.model ?? DEFAULT_MODEL
		this.#fetch = options.fetchImpl ?? globalThis.fetch
		this.#provider = {
			id: options.providerId ?? (`provider_openai_${this.#model}` as ProviderId),
			displayName: options.displayName ?? `OpenAI (${this.#model})`,
			capabilities: options.capabilities ?? DEFAULT_CAPABILITIES,
		}
	}

	describe = (): Provider => this.#provider

	supports(capability: string): boolean {
		return this.#provider.capabilities.includes(capability)
	}

	async send(request: ProviderRequest): Promise<Result<ProviderResponse>> {
		if (!this.supports(request.capability)) {
			return err(
				makeError(
					"validation",
					`Provider "${this.#provider.displayName}" does not support capability "${request.capability}".`,
				),
			)
		}

		const temperature = request.parameters?.["temperature"]
		const body = {
			model: this.#model,
			messages: [
				{
					role: "system",
					content:
						"You are a DevOS provider consuming a minimal, secret-free Context Pack.",
				},
				{ role: "user", content: request.pack.content },
			],
			...(typeof temperature === "number" ? { temperature } : {}),
		}

		let response: Response
		try {
			response = await this.#fetch(`${this.#baseUrl}/chat/completions`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					authorization: `Bearer ${this.#apiKey}`,
				},
				body: JSON.stringify(body),
			})
		} catch (cause) {
			return err(
				makeError("unavailable", "Failed to reach the provider endpoint.", {
					cause,
				}),
			)
		}

		if (!response.ok) {
			return err(
				makeError(
					response.status === 401 || response.status === 403
						? "permission"
						: "unavailable",
					`Provider responded with HTTP ${response.status}.`,
				),
			)
		}

		let payload: ChatCompletionResponse
		try {
			payload = (await response.json()) as ChatCompletionResponse
		} catch (cause) {
			return err(
				makeError("internal", "Provider returned a malformed response.", {
					cause,
				}),
			)
		}

		const content = payload.choices?.[0]?.message?.content
		if (typeof content !== "string") {
			return err(
				makeError("internal", "Provider response contained no completion."),
			)
		}

		const normalized: ProviderResponse = {
			content,
			tokensPrompt: payload.usage?.prompt_tokens ?? 0,
			tokensCompletion: payload.usage?.completion_tokens ?? 0,
			...(payload.model === undefined ? {} : { model: payload.model }),
		}
		return ok(normalized)
	}
}
