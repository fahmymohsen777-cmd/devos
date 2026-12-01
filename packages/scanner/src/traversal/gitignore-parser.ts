/**
 * @devos/scanner — .gitignore pattern parser
 *
 * A correct, minimal implementation of the .gitignore pattern language that
 * depends only on Node.js built-ins. No third-party libraries.
 *
 * Implemented rules (from the gitignore(5) man page):
 *  - Blank lines and lines starting with `#` are ignored.
 *  - A trailing `\r` is stripped (Windows line endings).
 *  - A leading `!` negates the pattern.
 *  - A leading `/` anchors the pattern to the repository root.
 *  - A trailing `/` matches only directories.
 *  - `**` matches across directory separators.
 *  - `*` matches anything except `/`.
 *  - `?` matches any single character except `/`.
 *  - `[abc]` and `[a-z]` character classes are supported.
 *  - Patterns without a `/` (other than trailing) match in any directory.
 *
 * The parser converts each pattern into a `RegExp` and stores the negation
 * and directory-only flags alongside it. Matching is performed against the
 * POSIX-normalised relative path from the gitignore file's location.
 */

/* ------------------------------------------------------------------ *
 * Compiled pattern record
 * ------------------------------------------------------------------ */

interface CompiledPattern {
	/** The regular expression derived from the gitignore pattern. */
	readonly regex: RegExp
	/** If true, this pattern *un-ignores* previously ignored paths. */
	readonly negated: boolean
	/** If true, only match directory entries (pattern ended with `/`). */
	readonly directoryOnly: boolean
}

/* ------------------------------------------------------------------ *
 * Glob → RegExp conversion
 * ------------------------------------------------------------------ */

/**
 * Convert a single, pre-processed gitignore glob fragment into a RegExp
 * source string. The fragment has already had leading `!` removed and trailing
 * `/` removed (stored as `directoryOnly`). The `anchored` flag indicates
 * whether the pattern contains an interior or leading `/` and should therefore
 * only match from the root of the gitignore file's scope.
 */
function globToRegExpSource(glob: string, anchored: boolean): string {
	let src = ""
	let i = 0

	while (i < glob.length) {
		const ch = glob[i]!

		if (ch === "*") {
			if (glob[i + 1] === "*") {
				// `**` — match anything including slashes.
				const prev = glob[i - 1]
				const next = glob[i + 2]

				if ((prev === "/" || prev === undefined) && (next === "/" || next === undefined)) {
					// `**/`, `/**`, `/**/` — match zero or more path segments.
					if (next === "/") {
						src += "(?:.+/)?"
						i += 3 // skip `**/`
						continue
					} else {
						// trailing `**`
						src += ".*"
						i += 2
						continue
					}
				} else {
					src += ".*"
					i += 2
					continue
				}
			} else {
				// Single `*` — match anything except `/`.
				src += "[^/]*"
				i++
			}
		} else if (ch === "?") {
			src += "[^/]"
			i++
		} else if (ch === "[") {
			// Character class — pass through as-is until `]`.
			let cls = "["
			i++
			if (i < glob.length && (glob[i] === "!" || glob[i] === "^")) {
				cls += "^"
				i++
			}
			while (i < glob.length && glob[i] !== "]") {
				const c = glob[i]!
				cls += escapeRegExpChar(c)
				i++
			}
			cls += "]"
			i++ // consume `]`
			src += cls
		} else if (ch === "/") {
			src += "/"
			i++
		} else {
			src += escapeRegExpChar(ch)
			i++
		}
	}

	if (anchored) {
		// Pattern must match from the start of the relative path.
		return `^${src}(?:/.*)?$`
	} else {
		// Pattern may match at any directory level.
		return `(?:^|/)${src}(?:/.*)?$`
	}
}

/** Escape a single character for safe use inside a RegExp. */
function escapeRegExpChar(ch: string): string {
	return /[.+^${}()|[\]\\]/.test(ch) ? `\\${ch}` : ch
}

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

/**
 * Parse the text of a `.gitignore` file into a list of compiled patterns.
 * Returns an empty array if `text` is empty.
 */
export function parseGitignore(text: string): readonly CompiledPattern[] {
	const patterns: CompiledPattern[] = []

	for (const rawLine of text.split("\n")) {
		// Strip CRLF and trailing spaces.
		let line = rawLine.replace(/\r$/, "").trimEnd()

		// Skip blanks and comments.
		if (line === "" || line.startsWith("#")) continue

		// Negation.
		const negated = line.startsWith("!")
		if (negated) line = line.slice(1)

		// Re-escape a literal `!` that was written as `\!`.
		if (line.startsWith("\\!") || line.startsWith("\\#")) {
			line = line.slice(1)
		}

		// Directory-only match.
		const directoryOnly = line.endsWith("/")
		if (directoryOnly) line = line.slice(0, -1)

		// Trim a leading `/` — it anchors the pattern.
		const hasLeadingSlash = line.startsWith("/")
		if (hasLeadingSlash) line = line.slice(1)

		// A pattern is anchored if it had a leading slash OR if it contains
		// a `/` somewhere in the middle (i.e. it already references structure).
		const anchored = hasLeadingSlash || line.includes("/")

		if (line === "") continue

		try {
			const regexSource = globToRegExpSource(line, anchored)
			const regex = new RegExp(regexSource)
			patterns.push({ regex, negated, directoryOnly })
		} catch {
			// Malformed pattern — silently skip (consistent with git behaviour).
		}
	}

	return patterns
}

/**
 * Test whether a relative POSIX path is matched by the compiled patterns.
 *
 * Rules follow gitignore semantics: patterns are evaluated in order; a later
 * negated pattern can un-ignore a path that an earlier positive pattern would
 * have ignored.
 *
 * @param relativePath - POSIX-normalised path relative to the gitignore file's
 *   directory, no leading "./".
 * @param isDirectory - Whether the entry is a directory.
 * @param patterns - Compiled patterns from {@link parseGitignore}.
 * @returns `true` if the path should be ignored.
 */
export function isMatchedByPatterns(
	relativePath: string,
	isDirectory: boolean,
	patterns: readonly CompiledPattern[],
): boolean {
	let ignored = false

	for (const { regex, negated, directoryOnly } of patterns) {
		// Directory-only patterns do not match files.
		if (directoryOnly && !isDirectory) continue

		if (regex.test(relativePath)) {
			ignored = !negated
		}
	}

	return ignored
}
