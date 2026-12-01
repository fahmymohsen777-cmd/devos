/**
 * A minimal, TTY-safe progress spinner.
 *
 * On an interactive terminal it animates a single, in-place status line on
 * `stderr`. When output is not a TTY, or when disabled, every method is a no-op
 * so logs and piped output stay clean. The spinner never writes to `stdout`.
 */

import { color } from "./colors.js"

const FRAMES = [
	"\u280B",
	"\u2819",
	"\u2839",
	"\u2838",
	"\u283C",
	"\u2834",
	"\u2826",
	"\u2827",
	"\u2807",
	"\u280F",
] as const

const CLEAR_LINE = "\r\u001B[K"

export class Spinner {
	private readonly active: boolean
	private readonly stream = process.stderr
	private timer: ReturnType<typeof setInterval> | undefined
	private frame = 0
	private text = ""

	constructor(enabled: boolean) {
		this.active = enabled && Boolean(this.stream.isTTY)
	}

	start(text: string): void {
		this.text = text
		if (!this.active) return
		if (this.timer !== undefined) return
		this.render()
		this.timer = setInterval(() => this.render(), 80)
		this.timer.unref()
	}

	update(text: string): void {
		this.text = text
		if (this.active && this.timer === undefined) this.start(text)
	}

	/** Stop the spinner and clear its line. Safe to call multiple times. */
	stop(): void {
		if (this.timer !== undefined) {
			clearInterval(this.timer)
			this.timer = undefined
		}
		if (this.active) this.stream.write(CLEAR_LINE)
	}

	private render(): void {
		const glyph = FRAMES[this.frame] ?? FRAMES[0]
		this.frame = (this.frame + 1) % FRAMES.length
		this.stream.write(`${CLEAR_LINE}${color.cyan(glyph)} ${this.text}`)
	}
}
