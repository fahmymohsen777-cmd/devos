/**
 * @devos/diagnostics — developer-owned health and integrity signals.
 *
 * Implements {@link DiagnosticsPort}. It runs a set of injected, side-effect-free
 * checks and compiles a {@link DiagnosticReport}. It never silently mutates
 * state, records no secrets, and leaks no project content.
 */

import type {
	DiagnosticReport,
	DiagnosticsPort,
	HealthCheck,
} from "@devos/contracts"
import type { Result } from "@devos/kernel"
import { ok } from "@devos/kernel"

/** A single, side-effect-free health probe. */
export interface HealthProbe {
	readonly name: string
	run(): Promise<HealthCheck> | HealthCheck
}

export class DiagnosticsService implements DiagnosticsPort {
	readonly #probes: readonly HealthProbe[]

	constructor(probes: readonly HealthProbe[] = []) {
		this.#probes = probes
	}

	async inspect(): Promise<Result<DiagnosticReport>> {
		const checks: HealthCheck[] = []
		for (const probe of this.#probes) {
			checks.push(await probe.run())
		}
		const healthy = checks.every((check) => check.status !== "fail")
		return ok({ checks, healthy })
	}
}

/** A convenience probe over a boolean/asynchronous predicate. */
export function probe(
	name: string,
	check: () => Promise<boolean> | boolean,
	messages: { pass: string; fail: string },
): HealthProbe {
	return {
		name,
		async run(): Promise<HealthCheck> {
			const passed = await check()
			return {
				name,
				status: passed ? "pass" : "fail",
				detail: passed ? messages.pass : messages.fail,
			}
		},
	}
}
