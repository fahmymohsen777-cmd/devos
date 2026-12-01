/**
 * @devos/kernel — shared, dependency-light primitives used across DevOS.
 *
 * The kernel is deliberately tiny and stable. It holds the common vocabulary of
 * success and failure (the {@link Result} type and the failure classification
 * from API_CONTRACTS.md), identifier helpers, and nothing else. It depends only
 * on the domain and holds no capability logic — it exists so common primitives
 * are defined once rather than duplicated.
 */

import type { Brand } from "@devos/domain"

// ---------------------------------------------------------------------------
// Result — explicit success/failure without throwing across contract calls.
// ---------------------------------------------------------------------------

export interface Ok<T> {
	readonly ok: true
	readonly value: T
}

export interface Err<E> {
	readonly ok: false
	readonly error: E
}

export type Result<T, E = DevosError> = Ok<T> | Err<E>

export function ok<T>(value: T): Ok<T> {
	return { ok: true, value }
}

export function err<E>(error: E): Err<E> {
	return { ok: false, error }
}

/** Narrowing helper: did this Result succeed? */
export function isOk<T, E>(result: Result<T, E>): result is Ok<T> {
	return result.ok
}

/** Narrowing helper: did this Result fail? */
export function isErr<T, E>(result: Result<T, E>): result is Err<E> {
	return !result.ok
}

/** Map the success value of a Result, leaving failures untouched. */
export function mapResult<T, U, E>(
	result: Result<T, E>,
	fn: (value: T) => U,
): Result<U, E> {
	return result.ok ? ok(fn(result.value)) : result
}

/** Unwrap a Result, throwing a {@link DevosException} on failure. */
export function unwrap<T>(result: Result<T, DevosError>): T {
	if (result.ok) return result.value
	throw new DevosException(result.error)
}

// ---------------------------------------------------------------------------
// Failure taxonomy — the shared vocabulary of failure from API_CONTRACTS.md.
// ---------------------------------------------------------------------------

export type FailureKind =
	| "validation"
	| "not-found"
	| "conflict"
	| "permission"
	| "unavailable"
	| "cancelled"
	| "not-implemented"
	| "internal"

export interface DevosError {
	readonly kind: FailureKind
	/** Stable, machine-readable error code (e.g. "E_NOT_FOUND"). */
	readonly code: string
	readonly message: string
	readonly cause?: unknown
}

/** A throwable carrier for a {@link DevosError}. */
export class DevosException extends Error implements DevosError {
	readonly kind: FailureKind
	readonly code: string
	override readonly cause?: unknown

	constructor(error: DevosError) {
		super(error.message)
		this.name = "DevosException"
		this.kind = error.kind
		this.code = error.code
		if (error.cause !== undefined) this.cause = error.cause
	}
}

/** Build a {@link DevosError} with a sensible default code per kind. */
export function makeError(
	kind: FailureKind,
	message: string,
	options?: { code?: string; cause?: unknown },
): DevosError {
	const base: DevosError = {
		kind,
		code: options?.code ?? DEFAULT_CODES[kind],
		message,
	}
	return options?.cause === undefined ? base : { ...base, cause: options.cause }
}

const DEFAULT_CODES: Record<FailureKind, string> = {
	validation: "E_VALIDATION",
	"not-found": "E_NOT_FOUND",
	conflict: "E_CONFLICT",
	permission: "E_PERMISSION",
	unavailable: "E_UNAVAILABLE",
	cancelled: "E_CANCELLED",
	"not-implemented": "E_NOT_IMPLEMENTED",
	internal: "E_INTERNAL",
}

/**
 * Signal a not-yet-implemented seam. Scaffolded capability packages use this so
 * their contracts are honored structurally while the deep behavior lands later.
 */
export function notImplemented(what: string): never {
	throw new DevosException(
		makeError("not-implemented", `${what} is not implemented yet`),
	)
}

// ---------------------------------------------------------------------------
// Identifiers — one place that mints branded ids.
// ---------------------------------------------------------------------------

let monotonic = 0

/**
 * Mint a unique, branded identifier with the given prefix. The brand is applied
 * by the caller's expected type (e.g. `newId<ProjectId>("project")`).
 */
export function newId<TId extends Brand<string, string>>(prefix: string): TId {
	monotonic += 1
	const random = Math.random().toString(36).slice(2, 10)
	return `${prefix}_${Date.now().toString(36)}_${monotonic.toString(36)}${random}` as TId
}
