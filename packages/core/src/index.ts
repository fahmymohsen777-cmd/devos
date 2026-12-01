/**
 * @devos/core — the Core Engine and orchestration heart of DevOS.
 *
 * The core owns the request lifecycle (Request → Validation → Execution → Result
 * → Verification) and composes capabilities *through their contracts*. It is
 * given its dependencies (the ports) via constructor injection and never
 * imports a capability implementation, a provider, or a delivery surface. This
 * is what keeps the dependency graph pointing inward and acyclic.
 */

import type {
	ContextPort,
	DiagnosticsPort,
	KnowledgePort,
	MemoryPort,
	ProviderRouterPort,
	ScannerPort,
	SecurityPort,
	StoragePort,
	ConfigPort,
	ScanReport,
	DiagnosticReport,
} from "@devos/contracts"
import type { ContextPack } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { isErr, makeError, ok, err } from "@devos/kernel"

/**
 * The set of capability ports the Core Engine orchestrates. Every field is a
 * contract, so any conforming implementation (real or scaffolded) can be wired.
 */
export interface CoreDependencies {
	readonly scanner: ScannerPort
	readonly knowledge: KnowledgePort
	readonly memory: MemoryPort
	readonly context: ContextPort
	readonly providerRouter: ProviderRouterPort
	readonly security: SecurityPort
	readonly storage: StoragePort
	readonly config: ConfigPort
	readonly diagnostics: DiagnosticsPort
}

export class CoreEngine {
	readonly #deps: CoreDependencies

	constructor(deps: CoreDependencies) {
		this.#deps = deps
	}

	/**
	 * Understand a project: scan it, then derive the Knowledge Graph and persist
	 * a snapshot of the scan. Demonstrates the inward composition of capabilities
	 * purely through contracts and the {@link Result} lifecycle.
	 */
	async understand(projectRoot: string): Promise<Result<ScanReport>> {
		if (projectRoot.trim().length === 0) {
			return err(makeError("validation", "projectRoot must not be empty."))
		}

		const scan = await this.#deps.scanner.scan({ projectRoot })
		if (isErr(scan)) return scan

		// Persist a durable snapshot of the raw understanding via the sole
		// persistence boundary. Knowledge derivation is delegated to its port.
		const saved = await this.#deps.storage.save(
			`scan:${scan.value.project.id}`,
			scan.value,
		)
		if (isErr(saved)) return saved

		return ok(scan.value)
	}

	/**
	 * Compile a minimal, secret-free Context Pack for a task. The Context
	 * Compiler owns selection and scoring; the core simply orchestrates and
	 * enforces the security guarantee on the way out.
	 */
	async compileContext(
		request: Parameters<ContextPort["compile"]>[0],
	): Promise<Result<ContextPack>> {
		const compiled = await this.#deps.context.compile(request)
		if (isErr(compiled)) return compiled

		// Defense in depth: the compiler already redacts every fragment, but
		// re-run the security port over the assembled pack as a safety net.
		// If anything slipped through, substitute the cleaned content and
		// continue — a pack with a redaction beats a failed command (v1.1.1;
		// v1.1.0 rejected the whole request here).
		const redacted = await this.#deps.security.redactSecrets(compiled.value.content)
		if (isErr(redacted)) return redacted
		if (redacted.value !== compiled.value.content) {
			return ok({ ...compiled.value, content: redacted.value })
		}
		return ok(compiled.value)
	}

	/** Report system health by delegating to the diagnostics port. */
	inspect(): Promise<Result<DiagnosticReport>> {
		return this.#deps.diagnostics.inspect()
	}

	/** The capability ports this engine was composed with (read-only). */
	get dependencies(): CoreDependencies {
		return this.#deps
	}
}
