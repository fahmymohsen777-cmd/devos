/**
 * @devos/security — the single custodian of anything sensitive.
 *
 * Implements {@link SecurityPort}: secret redaction and risk assessment. This
 * scaffold ships functional, conservative defaults (pattern-based redaction and
 * a keyword risk heuristic); the full Security Engine — key custody, execution
 * validation, and human-approval gating — lands later behind the same contract.
 * It never writes secrets into logs, memory, context, configuration, or payloads.
 *
 * v1.1 redaction coverage: PEM private-key blocks, JWTs, database/cache
 * connection strings with embedded passwords, the major provider token
 * shapes (GitHub incl. fine-grained PATs, AWS, Slack, Google, Stripe-style,
 * npm, OpenAI-style), generic `key: value` assignments, Authorization bearer
 * values, and a conservative entropy pass over long quoted tokens.
 */

import type { RiskAssessment, RiskLevel, SecurityPort } from "@devos/contracts"
import type { Result } from "@devos/kernel"
import { ok } from "@devos/kernel"

/** Secret shapes, most specific first. Conservative: prefer over-redaction. */
const SECRET_PATTERNS: readonly RegExp[] = [
	// PEM private keys — the whole block, header to footer.
	/-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/g,
	// JSON Web Tokens (three base64url segments, header starts with eyJ).
	/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
	// Connection strings with an embedded password: scheme://user:pass@host.
	/\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|rediss|amqp|amqps):\/\/[^\s/:@]+:[^\s/@]+@[^\s/]+/g,
	// Authorization bearer values.
	/(?<=\bBearer\s+)[A-Za-z0-9._~+/=-]{10,}/gi,
	// Provider token shapes.
	/\b(?:sk|pk|rk)-(?:live|test|proj)?-?[A-Za-z0-9_-]{16,}\b/g, // Stripe / OpenAI-style keys
	/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, // GitHub classic tokens
	/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, // GitHub fine-grained PATs
	/\bAKIA[0-9A-Z]{16}\b/g, // AWS access key ids
	/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, // Slack tokens
	/\bAIza[A-Za-z0-9_-]{35,}/g, // Google API keys
	/\bnpm_[A-Za-z0-9]{36}\b/g, // npm tokens
	/\bglpat-[A-Za-z0-9_-]{20,}\b/g, // GitLab PATs
	// Generic key: value assignments (password/secret/token/api-key/...).
	/(?<=(?:password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|auth)\s*[:=]\s*)["']?\S+["']?/gi,
]

/**
 * Entropy pass: a long quoted token with high Shannon entropy and mixed
 * character classes is almost always a secret, even when no known prefix
 * gives it away. Deliberately conservative (length ≥ 24, entropy ≥ 4.2
 * bits/char, at least 3 character classes) so ordinary prose, identifiers
 * and hashes in text survive.
 */
const QUOTED_TOKEN = /["'`]([^\s"'`]{24,})["'`]/g

function shannonEntropy(value: string): number {
	const counts = new Map<string, number>()
	for (const ch of value) counts.set(ch, (counts.get(ch) ?? 0) + 1)
	let entropy = 0
	for (const count of counts.values()) {
		const p = count / value.length
		entropy -= p * Math.log2(p)
	}
	return entropy
}

function characterClasses(value: string): number {
	let classes = 0
	if (/[a-z]/.test(value)) classes += 1
	if (/[A-Z]/.test(value)) classes += 1
	if (/[0-9]/.test(value)) classes += 1
	if (/[^A-Za-z0-9]/.test(value)) classes += 1
	return classes
}

function redactHighEntropyTokens(text: string): string {
	return text.replace(QUOTED_TOKEN, (whole, token: string) => {
		if (token.includes("://")) return whole // URLs are not secrets by shape.
		if (characterClasses(token) >= 3 && shannonEntropy(token) >= 4.2) {
			return whole.replace(token, "[REDACTED]")
		}
		return whole
	})
}

const HIGH_RISK = ["delete", "rm -rf", "drop", "force push", "credential"]
/** Mutations that are state-changing wherever they appear. */
const MEDIUM_RISK = ["overwrite", "push", "publish", "install"]
/**
 * Weaker verbs (v1.3): on their own they also describe harmless text
 * work ("write a summary"), so they count as mutations only when the
 * action also names a state-bearing target. Matching is on word
 * boundaries throughout — the v1.2 substring match flagged any action
 * merely containing a needle ("write" inside "writer's summary").
 */
const MUTATION_VERBS = ["write", "create", "update", "edit", "save"]
const MUTATION_TARGETS = [
	"file", "code", "config", "database", "db", "record", "repo",
	"repository", "branch", "directory", "folder", "script", "source",
	"disk", "storage", "table",
]

function containsPhrase(text: string, phrase: string): boolean {
	const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
	return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(text)
}

export class SecurityEngine implements SecurityPort {
	redactSecrets(text: string): Promise<Result<string>> {
		let redacted = text
		for (const pattern of SECRET_PATTERNS) {
			redacted = redacted.replace(pattern, "[REDACTED]")
		}
		redacted = redactHighEntropyTokens(redacted)
		return Promise.resolve(ok(redacted))
	}

	assessRisk(action: string): Promise<Result<RiskAssessment>> {
		const normalized = action.toLowerCase()
		const reasons: string[] = []
		let level: RiskLevel = "none"

		if (HIGH_RISK.some((needle) => containsPhrase(normalized, needle))) {
			level = "high"
			reasons.push("Action matches a destructive or credential-touching pattern.")
		} else if (
			MEDIUM_RISK.some((needle) => containsPhrase(normalized, needle)) ||
			(MUTATION_VERBS.some((verb) => containsPhrase(normalized, verb)) &&
				MUTATION_TARGETS.some((target) => containsPhrase(normalized, target)))
		) {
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
