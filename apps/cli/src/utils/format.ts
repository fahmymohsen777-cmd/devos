/**
 * Presentation helpers for human-facing CLI output.
 *
 * These functions are pure and side-effect free: they turn numbers, byte counts
 * and durations into readable strings, and lay out aligned key/value panels,
 * boxes, sections and tables. All width math is ANSI-aware so colored content
 * still aligns perfectly.
 */

import { color } from "./colors.js"

/** Common status glyphs used across the CLI. */
export const symbols = {
	success: "\u2714",
	error: "\u2716",
	warning: "\u26A0",
	info: "\u2139",
	bullet: "\u2022",
	arrow: "\u2192",
} as const

const ANSI_PATTERN = /\u001B\[[0-9;]*m/g

/** Strip ANSI escape codes so visible width can be measured. */
export function stripAnsi(value: string): string {
	return value.replace(ANSI_PATTERN, "")
}

/** The rendered width of a string, ignoring ANSI escape codes. */
export function visibleWidth(value: string): number {
	return stripAnsi(value).length
}

/** Pad a (possibly colored) string on the right to a target visible width. */
export function padRight(value: string, width: number): string {
	const deficit = width - visibleWidth(value)
	return deficit > 0 ? value + " ".repeat(deficit) : value
}

/** Format an integer with thousands separators. */
export function formatInteger(value: number): string {
	if (!Number.isFinite(value)) return "0"
	return Math.trunc(value).toLocaleString("en-US")
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB", "PB"] as const

/** Human-readable byte size (base-1024). */
export function formatBytes(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B"
	const exponent = Math.min(
		Math.floor(Math.log(bytes) / Math.log(1024)),
		BYTE_UNITS.length - 1,
	)
	const unit = BYTE_UNITS[exponent] ?? "B"
	const value = bytes / 1024 ** exponent
	return `${exponent === 0 ? String(value) : value.toFixed(2)} ${unit}`
}

/** Human-readable duration from milliseconds. */
export function formatDuration(ms: number): string {
	if (!Number.isFinite(ms) || ms < 0) return "0ms"
	if (ms < 1) return "<1ms"
	if (ms < 1000) return `${Math.round(ms)}ms`
	const seconds = ms / 1000
	if (seconds < 60) return `${seconds.toFixed(2)}s`
	const minutes = Math.floor(seconds / 60)
	const remainder = Math.round(seconds % 60)
	return `${minutes}m ${remainder}s`
}

/** A single aligned label/value pair. */
export interface PanelRow {
	readonly label: string
	readonly value: string
}

/** Render aligned "label   value" rows, right-padding labels to a common width. */
export function renderRows(rows: readonly PanelRow[], indent = "  "): string {
	if (rows.length === 0) return ""
	const labelWidth = Math.max(...rows.map((row) => row.label.length))
	return rows
		.map(
			(row) =>
				`${indent}${color.gray(row.label.padEnd(labelWidth))}  ${row.value}`,
		)
		.join("\n")
}

/** Render a rounded box with a bold title bar around the given content lines. */
export function box(title: string, lines: readonly string[]): string {
	const innerWidth = Math.max(
		visibleWidth(title),
		...lines.map(visibleWidth),
		0,
	)
	const horizontal = "\u2500".repeat(innerWidth + 2)
	const out: string[] = []
	out.push(color.cyan(`\u256D${horizontal}\u256E`))
	out.push(
		`${color.cyan("\u2502")} ${color.bold(padRight(title, innerWidth))} ${color.cyan("\u2502")}`,
	)
	out.push(color.cyan(`\u251C${horizontal}\u2524`))
	for (const line of lines) {
		out.push(
			`${color.cyan("\u2502")} ${padRight(line, innerWidth)} ${color.cyan("\u2502")}`,
		)
	}
	out.push(color.cyan(`\u2570${horizontal}\u256F`))
	return out.join("\n")
}

/** A bold, underlined section header preceded by a blank line. */
export function section(title: string): string {
	return `\n${color.bold(color.cyan(title))}`
}

/** Render a two-column table with aligned keys. */
export function table(
	rows: ReadonlyArray<readonly [string, string]>,
	indent = "  ",
): string {
	if (rows.length === 0) return `${indent}${color.dim("(none)")}`
	const keyWidth = Math.max(...rows.map(([key]) => visibleWidth(key)))
	return rows
		.map(([key, value]) => `${indent}${padRight(key, keyWidth)}  ${value}`)
		.join("\n")
}
