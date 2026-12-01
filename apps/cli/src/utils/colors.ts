/**
 * Dependency-free ANSI styling.
 *
 * Color is a presentation concern, never a data concern: it is disabled
 * automatically for non-TTY output (pipes, files, CI) and honors the `NO_COLOR`
 * and `FORCE_COLOR` conventions, so `--json` and piped output are never polluted
 * with escape codes. The `--no-color` global flag toggles it explicitly via
 * {@link setColorEnabled}.
 */

const ESC = "\u001B["

type Style = (text: string) => string

let override: boolean | undefined

/** Force color on/off, overriding auto-detection (wired to `--no-color`). */
export function setColorEnabled(value: boolean): void {
	override = value
}

/** Resolve whether ANSI styling should be emitted right now. */
export function isColorEnabled(): boolean {
	if (override !== undefined) return override
	if (hasEnv("NO_COLOR")) return false
	if (hasEnv("FORCE_COLOR")) return true
	return Boolean(process.stdout.isTTY)
}

function hasEnv(name: string): boolean {
	const value = process.env[name]
	return value !== undefined && value !== ""
}

function wrap(open: number, close: number): Style {
	const prefix = `${ESC}${open}m`
	const suffix = `${ESC}${close}m`
	return (text) => (isColorEnabled() ? `${prefix}${text}${suffix}` : text)
}

/**
 * The complete style palette. Each entry is a pure function that either wraps
 * its input in ANSI codes or returns it untouched when color is disabled.
 */
export const color = {
	reset: wrap(0, 0),
	bold: wrap(1, 22),
	dim: wrap(2, 22),
	italic: wrap(3, 23),
	underline: wrap(4, 24),
	black: wrap(30, 39),
	red: wrap(31, 39),
	green: wrap(32, 39),
	yellow: wrap(33, 39),
	blue: wrap(34, 39),
	magenta: wrap(35, 39),
	cyan: wrap(36, 39),
	white: wrap(37, 39),
	gray: wrap(90, 39),
} as const
