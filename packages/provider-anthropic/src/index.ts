/**
 * @devos/provider-anthropic — a real {@link ProviderAdapter} for the
 * Anthropic Messages API (Claude). Bring-your-own-key; the adapter translates
 * the normalized {@link ProviderRequest} into a Messages call and maps the
 * response back into a normalized {@link ProviderResponse}.
 */

import type { Provider, ProviderId } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { makeError, err, ok } from "@devos/kernel"
import type {
	ProviderAdapter,
	ProviderRequest,
	ProviderResponse,
} from "@devos/provider-sdk"

const DEFAULT_BASE_URL = "https://api.anthropic.com/v1"
const DEFAULT_MODEL = "claude-sonnet-4-5"
const DEFAULT_CAPABILITIES: readonly string[] = ["completion", "chat"]

export interface AnthropicProviderOptions {
	readonly apiKey: string
	readonly baseUrl?: string
	readonly model?: string
	readonly providerId?: ProviderId
	readonly displayName?: string
	readonly capabilities?: readonly string[]
	readonly maxTokens?: number
	readonly fetchImpl?: typeof fetch
}

interface MessagesResponse {
	readonly model?: string
	readonly content?: ReadonlyArray<{ readonly type?: string; readonly text?: string }>
	readonly usage?: { readonly input_tokens?: number; readonly output_tokens?: number }
}

export class AnthropicProvider implements ProviderAdapter {
	readonly #apiKey: string
	readonly #baseUrl: string
	readonly #model: string
	readonly #maxTokens: number
	readonly #provider: Provider
	readonly #fetch: typeof fetch

	constructor(options: AnthropicProviderOptions) {
		if (options.apiKey.trim().length === 0) {
			throw new Error("AnthropicProvider requires a non-empty apiKey.")
		}
		this.#apiKey = options.apiKey
		this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
		this.#model = options.model ?? DEFAULT_MODEL
		this.#maxTokens = options.maxTokens ?? 1024
		this.#fetch = options.fetchImpl ?? globalThis.fetch
		this.#provider = {
			id: options.providerId ?? (`provider_anthropic_${this.#model}` as ProviderId),
			displayName: options.displayName ?? `Anthropic (${this.#model})`,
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

		const body = {
			model: this.#model,
			max_tokens: this.#maxTokens,
			system: "You are a DevOS provider consuming a minimal, secret-free Context Pack.",
			messages: [{ role: "user", content: request.pack.content }],
		}

		let response: Response
		try {
			response = await this.#fetch(`${this.#baseUrl}/messages`, {
				method: "POST",
				headers: {
					"content-type": "application/json",
					"x-api-key": this.#apiKey,
					"anthropic-version": "2023-06-01",
				},
				body: JSON.stringify(body),
			})
		} catch (cause) {
			return err(makeError("unavailable", "Failed to reach the provider endpoint.", { cause }))
		}

		if (!response.ok) {
			return err(
				makeError(
					response.status === 401 || response.status === 403 ? "permission" : "unavailable",
					`Provider responded with HTTP ${response.status}.`,
				),
			)
		}

		let payload: MessagesResponse
		try {
			payload = (await response.json()) as MessagesResponse
		} catch (cause) {
			return err(makeError("internal", "Provider returned a malformed response.", { cause }))
		}

		const content = payload.content?.find((block) => block.type === "text")?.text
		if (typeof content !== "string") {
			return err(makeError("internal", "Provider response contained no completion."))
		}

		return ok({
			content,
			tokensPrompt: payload.usage?.input_tokens ?? 0,
			tokensCompletion: payload.usage?.output_tokens ?? 0,
			...(payload.model === undefined ? {} : { model: payload.model }),
		})
	}
}
