/**
 * @devos/storage — the single persistence boundary of DevOS.
 *
 * Implements {@link StoragePort}. This scaffold ships a fully-functional,
 * non-destructive in-memory snapshot store with content-integrity digests; a
 * durable, file-backed store lands later behind the same contract. No other
 * package may persist state — they persist on behalf of themselves through this.
 */

import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises"
import path from "node:path"

import type { Snapshot, StoragePort } from "@devos/contracts"
import type { Result } from "@devos/kernel"
import { makeError, ok, err } from "@devos/kernel"

/** A small, dependency-free content digest (FNV-1a, 32-bit) for integrity. */
function digestOf(text: string): string {
	let hash = 0x811c9dc5
	for (let index = 0; index < text.length; index += 1) {
		hash ^= text.charCodeAt(index)
		hash = Math.imul(hash, 0x01000193)
	}
	return (hash >>> 0).toString(16).padStart(8, "0")
}

export class MemoryStorage implements StoragePort {
	// Snapshots are immutable once written; a key maps to its latest snapshot.
	readonly #snapshots = new Map<string, Snapshot<unknown>>()

	save<T>(key: string, value: T): Promise<Result<Snapshot<T>>> {
		const serialized = JSON.stringify(value)
		const snapshot: Snapshot<T> = Object.freeze({
			key,
			value,
			digest: digestOf(serialized),
			createdAt: new Date().toISOString(),
		})
		this.#snapshots.set(key, snapshot)
		return Promise.resolve(ok(snapshot))
	}

	load<T>(key: string): Promise<Result<Snapshot<T>>> {
		const snapshot = this.#snapshots.get(key)
		if (snapshot === undefined) {
			return Promise.resolve(
				err(makeError("not-found", `No snapshot stored for key "${key}"`)),
			)
		}
		return Promise.resolve(ok(snapshot as Snapshot<T>))
	}

	list(prefix?: string): Promise<Result<readonly string[]>> {
		const keys = [...this.#snapshots.keys()].filter((key) =>
			prefix === undefined ? true : key.startsWith(prefix),
		)
		return Promise.resolve(ok(keys))
	}
}

/**
 * Durable, file-backed {@link StoragePort}: one JSON file per key under a
 * directory, written atomically (temp file + rename) so a crash can never
 * leave a half-written snapshot. On load, the stored digest is recomputed
 * and compared — a corrupt or tampered snapshot is an error, never trusted.
 */
export class FileStorage implements StoragePort {
	readonly #dir: string
	/** Per-key tails serializing saves (v1.3): two saves for one key share
	 * a temp filename, so concurrent writers must not interleave. */
	readonly #writeTails = new Map<string, Promise<unknown>>()

	constructor(dir: string) {
		this.#dir = dir
	}

	/** The directory snapshots are stored in. */
	get directory(): string {
		return this.#dir
	}

	async save<T>(key: string, value: T): Promise<Result<Snapshot<T>>> {
		const previous = this.#writeTails.get(key) ?? Promise.resolve()
		const run = previous.then(() => this.#persist(key, value))
		const tail: Promise<unknown> = run.then(
			() => undefined,
			() => undefined,
		)
		this.#writeTails.set(key, tail)
		void tail.then(() => {
			if (this.#writeTails.get(key) === tail) this.#writeTails.delete(key)
		})
		return run
	}

	async #persist<T>(key: string, value: T): Promise<Result<Snapshot<T>>> {
		const snapshot: Snapshot<T> = Object.freeze({
			key,
			value,
			digest: digestOf(JSON.stringify(value)),
			createdAt: new Date().toISOString(),
		})
		try {
			await mkdir(this.#dir, { recursive: true })
			const file = this.#fileFor(key)
			const tmp = `${file}.tmp-${process.pid}`
			await writeFile(tmp, JSON.stringify(snapshot), "utf8")
			await rename(tmp, file)
		} catch (cause) {
			return err(makeError("internal", `Failed to persist snapshot "${key}".`, { cause }))
		}
		return ok(snapshot)
	}

	async load<T>(key: string): Promise<Result<Snapshot<T>>> {
		let raw: string
		try {
			raw = await readFile(this.#fileFor(key), "utf8")
		} catch {
			return err(makeError("not-found", `No snapshot stored for key "${key}"`))
		}
		let snapshot: Snapshot<T>
		try {
			snapshot = JSON.parse(raw) as Snapshot<T>
		} catch (cause) {
			return err(makeError("internal", `Snapshot "${key}" is corrupt (invalid JSON).`, { cause }))
		}
		if (digestOf(JSON.stringify(snapshot.value)) !== snapshot.digest) {
			return err(makeError("internal", `Snapshot "${key}" failed its integrity check.`))
		}
		return ok(snapshot)
	}

	async list(prefix?: string): Promise<Result<readonly string[]>> {
		let entries: string[]
		try {
			entries = await readdir(this.#dir)
		} catch {
			return ok([])
		}
		const keys = entries
			.filter((entry) => entry.endsWith(".json"))
			.map((entry) => decodeURIComponent(entry.slice(0, -".json".length)))
			.filter((key) => (prefix === undefined ? true : key.startsWith(prefix)))
			.sort()
		return ok(keys)
	}

	#fileFor(key: string): string {
		return path.join(this.#dir, `${encodeURIComponent(key)}.json`)
	}
}
