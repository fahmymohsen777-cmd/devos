/**
 * @devos/security — the single custodian of anything sensitive.
 *
 * Implements {@link SecurityPort}: secret redaction and risk assessment. This
 * scaffold ships functional, conservative defaults (pattern-based redaction and
 * a keyword risk heuristic); the full Security Engine — key custody, execution
 * validation, and human-approval gating — lands later behind the same contract.
 * It never writes secrets into logs, memory, context, configuration, or payloads.
 */

import type { RiskAssessment, RiskLevel, SecurityPort } from "@devos/contracts"
import type { Result } from "@devos/kernel"
import { ok } from "@devos/kernel"

/** Common secret shapes. Conservative by design: prefer over-redaction. */
const SECRET_PATTERNS: readonly RegExp[] = [
	/\b(?:sk|pk|rk)-[A-Za-z0-9]{16,}\b/g, // provider-style keys
	/\bghp_[A-Za-z0-9]{20,}\b/g, // GitHub tokens
	/\bAKIA[0-9A-Z]{16}\b/g, // AWS access key ids
	/(?<=(?:password|secret|token|api[_-]?key)\s*[:=]\s*)\S+/gi, // key: value
]

const HIGH_RISK = ["delete", "rm -rf", "drop", "force push", "credential"]
const MEDIUM_RISK = ["write", "overwrite", "push", "publish", "install"]

export class SecurityEngine implements SecurityPort {
	redactSecrets(text: string): Promise<Result<string>> {
		let redacted = text
		for (const pattern of SECRET_PATTERNS) {
			redacted = redacted.replace(pattern, "[REDACTED]")
		}
		return Promise.resolve(ok(redacted))
	}

	assessRisk(action: string): Promise<Result<RiskAssessment>> {
		const normalized = action.toLowerCase()
		const reasons: string[] = []
		let level: RiskLevel = "none"

		if (HIGH_RISK.some((needle) => normalized.includes(needle))) {
			level = "high"
			reasons.push("Action matches a destructive or credential-touching pattern.")
		} else if (MEDIUM_RISK.some((needle) => normalized.includes(needle))) {
			level = "medium"
			reasons.push("Action mutates state.")
		} else {
			level = "low"
			reasons.push("Action appears read-only.")
		}

		const assessment: RiskAssessment = {
			level,
			reasons,
			requiresApproval: level === "high" || level === "medium",
		}
		return Promise.resolve(ok(assessment))
	}
}
