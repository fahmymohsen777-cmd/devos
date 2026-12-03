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
import { homedir } from "node:os"
import { readFile } from "node:fs/promises"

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
import { isErr, isOk } from "@devos/kernel"
import type { Result } from "@devos/kernel"
import type { ProviderResponse } from "@devos/provider-sdk"

/**
 * Directory durable snapshots live in (override with DEVOS_STORAGE_DIR).
 *
 * v1.5: the default is anchored to the user's home directory, NOT the
 * caller's working directory. Up to v1.4 the store lived under
 * `process.cwd()/.devos/storage`, so Project Memory silently depended on
 * where the command happened to be invoked from: `remember` from one
 * directory and `recall` from another saw an empty store and reported
 * "No memory stored for this project yet" for a project that had memory
 * (live-demo issue #1, 2026-12-04). Memory is keyed by the project's
 * stable id, so one per-user store serves every project from any cwd.
 */
export function storageDirectory(): string {
	const override = process.env["DEVOS_STORAGE_DIR"]
	if (override !== undefined && override.trim().length > 0) return override
	return path.join(homedir(), ".devos", "storage")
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
	const base = id.includes("anthropic")
		? ROUTING_META.anthropic
		: id.includes("gemini")
			? ROUTING_META.gemini
			: ROUTING_META.openai
	// v1.3: DEVOS_ROUTING_META (JSON) can override the built-in estimates,
	// keyed by full provider id or by vendor ("anthropic", ...). Invalid
	// JSON or shapes are ignored — routing never fails over metadata.
	const raw = process.env["DEVOS_ROUTING_META"]
	if (raw === undefined || raw.trim() === "") return base
	try {
		const parsed = JSON.parse(raw) as Record<
			string,
			{ costPer1kTokens?: unknown; typicalLatencyMs?: unknown } | undefined
		>
		const vendor = id.includes("anthropic")
			? "anthropic"
			: id.includes("gemini")
				? "gemini"
				: "openai"
		const override = parsed[id] ?? parsed[vendor]
		if (override === undefined) return base
		return {
			costPer1kTokens:
				typeof override.costPer1kTokens === "number"
					? override.costPer1kTokens
					: base.costPer1kTokens,
			typicalLatencyMs:
				typeof override.typicalLatencyMs === "number"
					? override.typicalLatencyMs
					: base.typicalLatencyMs,
		}
	} catch {
		return base
	}
}

/**
 * Whether a provider error is worth retrying (v1.3): network-level
 * failures and HTTP 429 / 5xx are transient; auth, validation and other
 * 4xx failures are not — retrying them only adds latency.
 */
export function isTransientProviderError(error: {
	kind: string
	message: string
}): boolean {
	if (error.kind !== "unavailable") return false
	const status = /HTTP (\d{3})/.exec(error.message)?.[1]
	if (status === undefined) return true // no HTTP response: network failure
	const code = Number(status)
	return code === 429 || code >= 500
}

/**
 * Send with bounded retries on transient failures (v1.3): up to two
 * extra attempts with growing delays. The final result — success or
 * the last error — is returned as-is.
 */
export async function sendWithRetry(
	adapter: ProviderAdapter,
	request: { capability: string; pack: import("@devos/domain").ContextPack },
	delaysMs: readonly number[] = [300, 900],
): Promise<Result<ProviderResponse>> {
	let attempt = 0
	for (;;) {
		const result = await adapter.send(request)
		if (isOk(result)) return result
		const delay = delaysMs[attempt]
		if (delay === undefined || !isTransientProviderError(result.error)) return result
		attempt++
		await new Promise((resolve) => setTimeout(resolve, delay))
	}
}

/**
 * A project-confined source reader for the Context Compiler (v1.1): reads a
 * project-relative path under `root`, refusing anything that escapes it.
 * Fail-soft — an unreadable file is simply absent context.
 */
export function createProjectFileReader(
	root: string,
): (relativePath: string) => Promise<string | undefined> {
	const base = path.resolve(root)
	return async (relativePath: string): Promise<string | undefined> => {
		const resolved = path.resolve(base, relativePath)
		if (resolved !== base && !resolved.startsWith(base + path.sep)) return undefined
		try {
			return await readFile(resolved, "utf8")
		} catch {
			return undefined
		}
	}
}

/**
 * Send a compiled pack through the ProviderRouter (v1.1): the router picks
 * the provider by policy (cheapest by default, honoring routing metadata),
 * and the matching adapter performs the call. Returns undefined when no
 * provider is configured or routing fails — callers then fall back to the
 * pack itself, and no network call is made. Shared by `ask` and the MCP
 * server so both route identically.
 */
export async function sendWithRouting(
	engine: CoreEngine,
	pack: import("@devos/domain").ContextPack,
): Promise<
	{ content: string; tokensPrompt: number; tokensCompletion: number; model?: string } | undefined
> {
	const adapters = createConfiguredProviders()
	if (adapters.length === 0) return undefined
	const decision = await engine.dependencies.providerRouter.route({
		capability: "completion",
		pack,
	})
	if (isErr(decision)) return undefined
	const adapter = adapters.find((a) => a.describe().id === decision.value.providerId)
	// v1.3: no silent fallback to an arbitrary adapter — if the router's
	// chosen provider has no adapter, the caller's pack fallback applies,
	// exactly as when routing itself fails.
	if (adapter === undefined) return undefined
	const sent = await sendWithRetry(adapter, { capability: "completion", pack })
	return isErr(sent) ? undefined : sent.value
}

/** Build a fully-wired {@link CoreEngine} with production-shaped capabilities. */
export function buildEngine(): CoreEngine {
	const scanner = new ScannerAdapter()
	const knowledge = new KnowledgeService()
	const storage = new FileStorage(storageDirectory())
	// Memory persists through the same storage boundary as everything else.
	const memory = new MemoryService({ storage })
	const providerRouter = new ProviderRouter()
	const security = new SecurityEngine()

	for (const adapter of createConfiguredProviders()) {
		providerRouter.register({ ...adapter.describe(), ...routingMetaFor(adapter) })
	}

	const dependencies: CoreDependencies = {
		scanner,
		knowledge,
		memory,
		// The Context Compiler consumes knowledge and memory through their
		// ports, and redacts its fragments through the shared security engine.
		context: new ContextCompiler({ knowledge, memory, security }),
		providerRouter,
		security,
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
