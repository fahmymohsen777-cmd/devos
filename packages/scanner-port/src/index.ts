/**
 * @devos/scanner-port — the adapter that makes the deterministic
 * {@link Scanner} engine speak the DevOS {@link ScannerPort} contract.
 *
 * The scanner package produces a rich, engine-specific {@link ScannerResult}.
 * The core, however, depends only on the narrow {@link ScanReport} port. This
 * adapter is the seam between them: it invokes the real engine and projects its
 * result down to the contract, translating engine exceptions into the DevOS
 * {@link Result} error contract. Nothing above this layer knows the concrete
 * scanner exists — the engine stays a replaceable implementation detail.
 */

import { basename, resolve } from "node:path"

import {
	Scanner,
	InvalidProjectPathError,
	ScanCancelledError,
} from "@devos/scanner"
import type { ScannerConfig } from "@devos/scanner"
import type { ScannerPort, ScanReport, ScanRequest } from "@devos/contracts"
import type { Project, ProjectId, ProjectKind } from "@devos/domain"
import type { Result } from "@devos/kernel"
import { makeError, newId, err, ok } from "@devos/kernel"

export interface ScannerAdapterOptions {
	/** Optional engine configuration forwarded to the underlying scanner. */
	readonly config?: ScannerConfig
}

export class ScannerAdapter implements ScannerPort {
	readonly #scanner: Scanner

	constructor(options: ScannerAdapterOptions = {}) {
		this.#scanner = new Scanner(options.config ?? {})
	}

	async scan(request: ScanRequest): Promise<Result<ScanReport>> {
		if (request.projectRoot.trim().length === 0) {
			return err(
				makeError("validation", "scan requires a non-empty projectRoot."),
			)
		}

		const root = resolve(request.projectRoot)
		try {
			const result = await this.#scanner.scan(root, {
				...(request.incremental === undefined
					? {}
					: { incremental: request.incremental }),
			})

			const project: Project = {
				id: newId<ProjectId>("project"),
				name: basename(root) || root,
				root,
				// ProjectType and ProjectKind share the same literal members.
				kind: result.project.type as ProjectKind,
			}

			const report: ScanReport = {
				project,
				fileCount: result.metadata.fileCount,
				languages: result.languages.map((language) => String(language)),
				frameworks: result.frameworks.map((framework) => framework.name),
				fingerprint: String(result.projectFingerprint.hash),
				files: result.files.map((file) => ({
					path: String(file.path),
					...(file.language === undefined
						? {}
						: { language: String(file.language) }),
				})),
				symbols: result.symbols.map((symbol) => ({
					name: symbol.name,
					kind: String(symbol.kind),
					file: String(symbol.provenance.file),
				})),
				imports: result.imports.map((edge) => ({
					from: String(edge.from),
					to:
						edge.to.kind === "internal"
							? String(edge.to.path)
							: edge.to.specifier,
					external: edge.to.kind === "external",
				})),
				dependencies: result.dependencyGraph.dependencies.map((dep) => ({
					name: dep.name,
					kind: String(dep.kind),
				})),
			}
			return ok(report)
		} catch (cause) {
			if (cause instanceof InvalidProjectPathError) {
				return err(makeError("not-found", cause.message, { cause }))
			}
			if (cause instanceof ScanCancelledError) {
				return err(makeError("cancelled", cause.message, { cause }))
			}
			return err(
				makeError("internal", "The scanner engine failed unexpectedly.", {
					cause,
				}),
			)
		}
	}
}
