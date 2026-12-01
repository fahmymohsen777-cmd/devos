/**
 * Reference composition root for DevOS.
 *
 * This is where concrete capability implementations are chosen and injected into
 * the {@link CoreEngine}. It is the ONLY kind of place allowed to know about
 * concrete implementations at once; every package below stays decoupled behind
 * its contract. Swapping an implementation (e.g. a durable storage for the
 * in-memory one) is a one-line change here and nothing else moves.
 */

import { CoreEngine } from "@devos/core"
import type { CoreDependencies } from "@devos/core"
import type {
	ScanReport,
	ScannerPort,
	ScanRequest,
} from "@devos/contracts"
import type { Project, ProjectId } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { newId, ok } from "@devos/kernel"
import { ConfigService } from "@devos/config"
import { MemoryStorage } from "@devos/storage"
import { SecurityEngine } from "@devos/security"
import { DiagnosticsService, probe } from "@devos/diagnostics"
import { KnowledgeService } from "@devos/knowledge"
import { MemoryService } from "@devos/memory"
import { ContextCompiler } from "@devos/context"
import { ProviderRouter } from "@devos/provider-router"

/**
 * A minimal in-process {@link ScannerPort} used to demonstrate the seam. In the
 * real system this adapter would delegate to `@devos/scanner`; the point here is
 * that the core depends only on the contract, so any conforming scanner works.
 */
class InlineScannerAdapter implements ScannerPort {
	scan(request: ScanRequest): Promise<Result<ScanReport>> {
		const project: Project = {
			id: newId<ProjectId>("project"),
			name: "demo",
			root: request.projectRoot,
			kind: "application",
		}
		const report: ScanReport = {
			project,
			fileCount: 0,
			languages: ["typescript"],
			frameworks: [],
			fingerprint: "demo-fingerprint",
		}
		return Promise.resolve(ok(report))
	}
}

/** Assemble every capability behind its contract and hand them to the engine. */
export function buildEngine(): CoreEngine {
	const dependencies: CoreDependencies = {
		scanner: new InlineScannerAdapter(),
		knowledge: new KnowledgeService(),
		memory: new MemoryService(),
		context: new ContextCompiler(),
		providerRouter: new ProviderRouter(),
		security: new SecurityEngine(),
		storage: new MemoryStorage(),
		config: new ConfigService({ initial: { "telemetry.enabled": "false" } }),
		diagnostics: new DiagnosticsService([
			probe("kernel", () => true, {
				pass: "Kernel primitives available.",
				fail: "Kernel primitives missing.",
			}),
		]),
	}
	return new CoreEngine(dependencies)
}

/** Demonstrate the wiring end to end. Run with `node dist/index.js`. */
export async function main(): Promise<void> {
	const engine = buildEngine()

	const understood = await engine.understand(process.cwd())
	if (understood.ok) {
		console.log(`Understood project: ${understood.value.project.name}`)
	} else {
		console.error(`Failed to understand project: ${understood.error.message}`)
	}

	const health = await engine.inspect()
	if (health.ok) {
		console.log(`Healthy: ${health.value.healthy}`)
		for (const check of health.value.checks) {
			console.log(`  [${check.status}] ${check.name}: ${check.detail}`)
		}
	}

	// Note: knowledge/memory/context/provider dispatch are scaffolded seams and
	// will throw "not-implemented" until their engines land — by design.
}

const invokedDirectly =
	import.meta.url === `file://${process.argv[1]}`
if (invokedDirectly) {
	void main()
}
