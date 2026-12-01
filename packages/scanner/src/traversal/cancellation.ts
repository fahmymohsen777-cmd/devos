/**
 * @devos/scanner — Cancellation primitives
 *
 * Provides the `CancellationController` / `CancellationToken` pair used to
 * abort an in-progress traversal. The implementation is a thin wrapper around
 * a shared `Promise` — no timers, no global state, no side-effects. Pure,
 * unit-test friendly, and dependency-free.
 *
 * Usage:
 *   const controller = createCancellationController()
 *   startWalk({ cancellationToken: controller.token })
 *   // later:
 *   controller.cancel()
 */

import type { CancellationController, CancellationToken } from "./types.js"

/**
 * Create a linked `CancellationController` / `CancellationToken` pair.
 *
 * The returned `controller.cancel()` is idempotent — calling it more than
 * once has no effect. Consumers should read `token.isCancelled` or `await
 * token.onCancelled` rather than inspect the controller directly.
 */
export function createCancellationController(): CancellationController {
	let resolve!: () => void
	let isCancelled = false

	const onCancelled = new Promise<void>((res) => {
		resolve = res
	})

	const token: CancellationToken = {
		get isCancelled() {
			return isCancelled
		},
		onCancelled,
	}

	return {
		token,
		cancel() {
			if (!isCancelled) {
				isCancelled = true
				resolve()
			}
		},
	}
}

/**
 * A pre-cancelled token. Useful in tests that want to verify cancellation
 * behaviour without creating a controller.
 */
export const CANCELLED_TOKEN: CancellationToken = Object.freeze({
	isCancelled: true,
	onCancelled: Promise.resolve(),
})

/**
 * A never-cancelled token. Useful when callers want a type-safe default but
 * do not need real cancellation support.
 */
export const NEVER_CANCEL_TOKEN: CancellationToken = Object.freeze({
	isCancelled: false,
	onCancelled: new Promise<void>(() => {
		/* never resolves */
	}),
})
