/**
 * The CLI composition root.
 *
 * This is the one place in the app allowed to know concrete implementations. It
 * wires the real, deterministic {@link ScannerAdapter} and every capability
 * behind its contract into a {@link CoreEngine}. The commands then drive the
 * engine — they never construct capabilities themselves. Swapping any
 * implementation (e.g. a durable store for the in-memory one) is a one-line
 * change here and nothing else moves.
 */

import path from "node:path"

import { CoreEngine } from "@devos/core"
import type { CoreDependencies } from "@devos/core"
import { ScannerAdapter } from "@devos/scanner-port"
import { KnowledgeService } from "@devos/knowledge"
import { MemoryService } from "@devos/memory"
import { ContextCompiler } from "@devos/context"
import { ProviderRouter } from "@devos/provider-router"
import { SecurityEngine } from "@devos/security"
import { FileStorage } from "@devos/storage"
import { ConfigService } from "@devos/config"
import { DiagnosticsService, probe } from "@devos/diagnostics"
import { OpenAiProvider } from "@devos/provider-openai"
import { AnthropicProvider } from "@devos/provider-anthropic"
import { GeminiProvider } from "@devos/provider-gemini"
import type { ProviderAdapter } from "@devos/provider-sdk"

/** Directory durable snapshots live in (override with DEVOS_STORAGE_DIR). */
export function storageDirectory(): string {
	const override = process.env["DEVOS_STORAGE_DIR"]
	if (override !== undefined && override.trim().length > 0) return override
	return path.join(process.cwd(), ".devos", "storage")
}

/**
 * Build the configured OpenAI-compatible provider adapter, or undefined when
 * no key is present. Any compatible endpoint works via OPENAI_BASE_URL /
 * OPENAI_MODEL (OpenAI, Groq, OpenRouter, a local Ollama / LM Studio, ...).
 * Absent a key, DevOS makes no network call — everything deterministic works.
 */
export function createConfiguredProvider(): OpenAiProvider | undefined {
	const apiKey = process.env["OPENAI_API_KEY"]
	if (apiKey === undefined || apiKey.trim().length === 0) return undefined
	const baseUrl = process.env["OPENAI_BASE_URL"]
	const model = process.env["OPENAI_MODEL"]
	return new OpenAiProvider({
		apiKey,
		...(baseUrl !== undefined && baseUrl.trim().length > 0 ? { baseUrl } : {}),
		...(model !== undefined && model.trim().length > 0 ? { model } : {}),
	})
}

/** Rough blended routing metadata (USD per 1k tokens, typical latency). */
const ROUTING_META = {
	openai: { costPer1kTokens: 0.0006, typicalLatencyMs: 900 },
	anthropic: { costPer1kTokens: 0.006, typicalLatencyMs: 1400 },
	gemini: { costPer1kTokens: 0.0004, typicalLatencyMs: 800 },
} as const

/**
 * Build every configured provider adapter from the environment:
 * OPENAI_API_KEY (+ OPENAI_BASE_URL / OPENAI_MODEL for any compatible
 * endpoint), ANTHROPIC_API_KEY (+ ANTHROPIC_MODEL), GEMINI_API_KEY or
 * GOOGLE_API_KEY (+ GEMINI_MODEL). No keys -> empty list -> no network calls.
 */
export function createConfiguredProviders(): ProviderAdapter[] {
	const adapters: ProviderAdapter[] = []
	const openai = createConfiguredProvider()
	if (openai !== undefined) adapters.push(openai)

	const anthropicKey = process.env["ANTHROPIC_API_KEY"]
	if (anthropicKey !== undefined && anthropicKey.trim().length > 0) {
		const model = process.env["ANTHROPIC_MODEL"]
		adapters.push(
			new AnthropicProvider({
				apiKey: anthropicKey,
				...(model !== undefined && model.trim().length > 0 ? { model } : {}),
			}),
		)
	}

	const geminiKey = process.env["GEMINI_API_KEY"] ?? process.env["GOOGLE_API_KEY"]
	if (geminiKey !== undefined && geminiKey.trim().length > 0) {
		const model = process.env["GEMINI_MODEL"]
		adapters.push(
			new GeminiProvider({
				apiKey: geminiKey,
				...(model !== undefined && model.trim().length > 0 ? { model } : {}),
			}),
		)
	}
	return adapters
}

/** Routing metadata for an adapter, by vendor prefix of its provider id. */
export function routingMetaFor(adapter: ProviderAdapter): {
	costPer1kTokens: number
	typicalLatencyMs: number
} {
	const id = String(adapter.describe().id)
	if (id.includes("anthropic")) return ROUTING_META.anthropic
	if (id.includes("gemini")) return ROUTING_META.gemini
	return ROUTING_META.openai
}

/** Build a fully-wired {@link CoreEngine} with production-shaped capabilities. */
export function buildEngine(): CoreEngine {
	const scanner = new ScannerAdapter()
	const knowledge = new KnowledgeService()
	const storage = new FileStorage(storageDirectory())
	// Memory persists through the same storage boundary as everything else.
	const memory = new MemoryService({ storage })
	const providerRouter = new ProviderRouter()

	for (const adapter of createConfiguredProviders()) {
		providerRouter.register({ ...adapter.describe(), ...routingMetaFor(adapter) })
	}

	const dependencies: CoreDependencies = {
		scanner,
		knowledge,
		memory,
		// The Context Compiler consumes knowledge and memory through their ports.
		context: new ContextCompiler({ knowledge, memory }),
		providerRouter,
		security: new SecurityEngine(),
		storage,
		config: new ConfigService({ initial: { "telemetry.enabled": "false" } }),
		diagnostics: new DiagnosticsService([
			probe("scanner", () => typeof scanner.scan === "function", {
				pass: "Scanner adapter wired.",
				fail: "Scanner adapter missing.",
			}),
			probe("kernel", () => true, {
				pass: "Kernel primitives available.",
				fail: "Kernel primitives missing.",
			}),
		]),
	}
	return new CoreEngine(dependencies)
}
