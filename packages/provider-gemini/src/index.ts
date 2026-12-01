/**
 * @devos/provider-gemini — a real {@link ProviderAdapter} for the Google
 * Gemini API (generateContent). Bring-your-own-key; translates the normalized
 * {@link ProviderRequest} into a Gemini call and maps the response back into
 * a normalized {@link ProviderResponse}.
 */

import type { Provider, ProviderId } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { makeError, err, ok } from "@devos/kernel"
import type {
	ProviderAdapter,
	ProviderRequest,
	ProviderResponse,
} from "@devos/provider-sdk"

const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta"
const DEFAULT_MODEL = "gemini-2.5-flash"
const DEFAULT_CAPABILITIES: readonly string[] = ["completion", "chat"]

export interface GeminiProviderOptions {
	readonly apiKey: string
	readonly baseUrl?: string
	readonly model?: string
	readonly providerId?: ProviderId
	readonly displayName?: string
	readonly capabilities?: readonly string[]
	readonly fetchImpl?: typeof fetch
}

interface GenerateContentResponse {
	readonly candidates?: ReadonlyArray<{
		readonly content?: { readonly parts?: ReadonlyArray<{ readonly text?: string }> }
	}>
	readonly usageMetadata?: {
		readonly promptTokenCount?: number
		readonly candidatesTokenCount?: number
	}
}

export class GeminiProvider implements ProviderAdapter {
	readonly #apiKey: string
	readonly #baseUrl: string
	readonly #model: string
	readonly #provider: Provider
	readonly #fetch: typeof fetch

	constructor(options: GeminiProviderOptions) {
		if (options.apiKey.trim().length === 0) {
			throw new Error("GeminiProvider requires a non-empty apiKey.")
		}
		this.#apiKey = options.apiKey
		this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "")
		this.#model = options.model ?? DEFAULT_MODEL
		this.#fetch = options.fetchImpl ?? globalThis.fetch
		this.#provider = {
			id: options.providerId ?? (`provider_gemini_${this.#model}` as ProviderId),
			displayName: options.displayName ?? `Gemini (${this.#model})`,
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
			systemInstruction: {
				parts: [
					{ text: "You are a DevOS provider consuming a minimal, secret-free Context Pack." },
				],
			},
			contents: [{ parts: [{ text: request.pack.content }] }],
		}

		let response: Response
		try {
			response = await this.#fetch(
				`${this.#baseUrl}/models/${this.#model}:generateContent`,
				{
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-goog-api-key": this.#apiKey,
					},
					body: JSON.stringify(body),
				},
			)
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

		let payload: GenerateContentResponse
		try {
			payload = (await response.json()) as GenerateContentResponse
		} catch (cause) {
			return err(makeError("internal", "Provider returned a malformed response.", { cause }))
		}

		const content = payload.candidates?.[0]?.content?.parts
			?.map((part) => part.text ?? "")
			.join("")
		if (typeof content !== "string" || content.length === 0) {
			return err(makeError("internal", "Provider response contained no completion."))
		}

		return ok({
			content,
			tokensPrompt: payload.usageMetadata?.promptTokenCount ?? 0,
			tokensCompletion: payload.usageMetadata?.candidatesTokenCount ?? 0,
			model: this.#model,
		})
	}
}
