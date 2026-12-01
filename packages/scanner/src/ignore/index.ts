/**
 * @devos/scanner — Ignore rules
 *
 * Layers DevOS's own baseline (derived directories, its own state, and
 * secret-sensitive paths) plus caller-supplied extra globs on top of the
 * traversal baseline predicate. The traversal ignore-set remains the
 * authoritative .gitignore implementation; this matcher only ADDS exclusions,
 * it never un-ignores anything.
 */

import type { FilePath } from "../types.js"

export interface IgnoreRulesInput {
	readonly projectRoot: string
	/** Extra ignore globs layered on top of project + baseline rules. */
	readonly extraIgnore?: readonly string[]
}

export interface IgnoreMatcher {
	/** True if the path should be excluded from scanning. */
	isIgnored(path: FilePath): boolean
}

const BASELINE_DIRS = new Set([
	"node_modules", ".git", "dist", "build", "coverage", ".next", "out",
	".devos", ".turbo", ".cache", ".svn", ".hg", "__pycache__", ".venv",
	"venv", "target",
])

const SECRET_BASENAMES = new Set(["id_rsa", "id_ed25519", "id_dsa", ".npmrc", ".netrc"])

function isSecretPath(name: string): boolean {
	if (SECRET_BASENAMES.has(name)) return true
	if (name === ".env" || name.startsWith(".env.")) return true
	return /\.(pem|key|p12|pfx|keystore)$/i.test(name)
}

function globToRegExp(glob: string): RegExp {
	let out = ""
	for (let i = 0; i < glob.length; i += 1) {
		const ch = glob[i] ?? ""
		if (ch === "*") {
			if (glob[i + 1] === "*") {
				out += ".*"
				i += 1
			} else {
				out += "[^/]*"
			}
		} else if (ch === "?") {
			out += "[^/]"
		} else if (".+^${}()|[]\\".includes(ch)) {
			out += `\\${ch}`
		} else {
			out += ch
		}
	}
	return new RegExp(`^${out}$`)
}

/** Factory for the ignore matcher. */
export function createIgnoreMatcher(input: IgnoreRulesInput): IgnoreMatcher {
	const extra = (input.extraIgnore ?? []).map((glob) => globToRegExp(glob))
	return {
		isIgnored(path: FilePath): boolean {
			const segments = path.split("/")
			for (const segment of segments) {
				if (BASELINE_DIRS.has(segment)) return true
			}
			const name = segments[segments.length - 1] ?? path
			if (isSecretPath(name)) return true
			for (const re of extra) {
				if (re.test(path) || re.test(name)) return true
			}
			return false
		},
	}
}
