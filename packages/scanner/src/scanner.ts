/**
 * @devos/scanner — Pipeline orchestrator
 *
 * The {@link Scanner} class is the central coordinator of the DevOS Scanner. It
 * owns NO parsing, hashing, or detection logic of its own — every unit of real
 * work is delegated to an existing stage module (traversal, ignore, hash,
 * detect, classify, metadata, ast, graph, cache, git). The orchestrator's sole
 * responsibility is to sequence those modules, thread their outputs together,
 * time them, surface diagnostics + progress, and assemble a single immutable
 * {@link ScannerResult}.
 *
 * ## Public API
 * ```ts
 * const scanner = new Scanner()
 * const result = await scanner.scan(projectRoot)
 * ```
 *
 * ## Design
 *  - **Dependency Injection** — every module factory is injected via
 *    {@link ScannerConfig.dependencies}, defaulting to the real modules. Tests
 *    inject fakes; new capabilities extend without modifying this file
 *    (Open/Closed).
 *  - **Single Responsibility** — orchestration only.
 *  - **Graceful degradation** — a failing (or not-yet-wired) stage is caught,
 *    recorded as a diagnostic, and replaced by a neutral result so the scan
 *    always returns a coherent, immutable output.
 *  - **Determinism** — stage order is fixed; downstream ordering follows the
 *    deterministic traversal order. Zero AI tokens, zero network access.
 *  - **Performance** — hashing and AST analysis run with bounded concurrency;
 *    unchanged files are skipped on incremental scans by reusing the hash
 *    cache and the derived-fact cache.
 *
 * Authoritative design: docs/scanner-architecture.md
 */

import path from "node:path"
import { stat, readFile } from "node:fs/promises"
import { performance } from "node:perf_hooks"

import { walkProject, buildIgnorePredicate, NEVER_CANCEL_TOKEN } from "./traversal/index.js"
import type {
	CancellationToken,
	IgnorePredicate,
	TraversalOptions,
} from "./traversal/index.js"

import { createIgnoreMatcher } from "./ignore/index.js"
import type { IgnoreMatcher, IgnoreRulesInput } from "./ignore/index.js"

import { createClassifier } from "./classify/index.js"
import type { Classifier } from "./classify/index.js"

import {
	createLanguageDetector,
	createFrameworkDetector,
	createPackageManagerDetector,
	createProjectTypeDetector,
} from "./detect/index.js"
import type {
	LanguageDetector,
	FrameworkDetector,
	PackageManagerDetector,
	ProjectTypeDetector,
} from "./detect/index.js"

import { createMetadataCollector } from "./metadata/index.js"
import type { MetadataCollector } from "./metadata/index.js"

import { createAstParser } from "./ast/index.js"
import { prepareTreeSitterTree, releaseTreeSitterTree } from "./ast/tree-sitter.js"
import type { AstParser, SyntaxTree } from "./ast/index.js"

import {
	createImportGraphBuilder,
	resolveImportEdges,
	resolvePythonGoImportEdges,
	createExportGraphBuilder,
	createSymbolExtractor,
} from "./graph/index.js"
import type {
	ImportGraphBuilder,
	ExportGraphBuilder,
	SymbolExtractor,
} from "./graph/index.js"

import { createScannerCache } from "./cache/index.js"
import type { ScannerCache } from "./cache/index.js"

import { createGitAnalyzer } from "./git/index.js"
import type { GitAnalyzer } from "./git/index.js"

import { runHashEngine, loadHashCache } from "./hash/index.js"
import type { HashCache, HashSnapshot, ProjectFingerprint } from "./hash/index.js"

import { PIPELINE_STAGES } from "./constants.js"

import type {
	ContentHash,
	DependencyRecord,
	DependencyKind,
	ExportRecord,
	FileClassification,
	FilePath,
	FileRecord,
	FrameworkFact,
	GitFacts,
	ImportEdge,
	LanguageId,
	PackageManager,
	PipelineStageName,
	ProjectFacts,
	ProjectType,
	ScannerDiagnostic,
	SymbolRecord,
} from "./types.js"

/* ================================================================== *
 * Public contracts
 * ================================================================== */

/** A progress phase emitted for each orchestrated stage. */
export type ScanPhase = "start" | "progress" | "complete" | "error"

/** The named stages the orchestrator reports on. */
export type ScanStageName = PipelineStageName | "validate" | "ignore" | "finalize"

/** A single progress event. Listeners must never throw; thrown errors are ignored. */
export interface ScanProgressEvent {
	readonly stage: ScanStageName
	readonly phase: ScanPhase
	readonly index?: number
	readonly total?: number
	readonly durationMs?: number
	readonly message?: string
}

/** Progress listener. */
export type ScanProgressListener = (event: ScanProgressEvent) => void

/** Structured logging hook. Defaults to a no-op logger. */
export interface ScannerLogger {
	debug(message: string, context?: Record<string, unknown>): void
	info(message: string, context?: Record<string, unknown>): void
	warn(message: string, context?: Record<string, unknown>): void
	error(message: string, context?: Record<string, unknown>): void
}

/**
 * The full set of injectable dependencies. Each entry defaults to the real
 * module factory; tests or alternative hosts may override any subset.
 */
export interface ScannerDependencies {
	readonly buildIgnorePredicate: typeof buildIgnorePredicate
	readonly createIgnoreMatcher: (input: IgnoreRulesInput) => IgnoreMatcher
	readonly walkProject: typeof walkProject
	readonly runHashEngine: typeof runHashEngine
	readonly loadHashCache: typeof loadHashCache
	readonly createClassifier: () => Classifier
	readonly createLanguageDetector: () => LanguageDetector
	readonly createFrameworkDetector: () => FrameworkDetector
	readonly createPackageManagerDetector: () => PackageManagerDetector
	readonly createProjectTypeDetector: () => ProjectTypeDetector
	readonly createMetadataCollector: () => MetadataCollector
	readonly createAstParser: () => AstParser
	readonly createImportGraphBuilder: () => ImportGraphBuilder
	readonly createExportGraphBuilder: () => ExportGraphBuilder
	readonly createSymbolExtractor: () => SymbolExtractor
	readonly createGitAnalyzer: (projectRoot: string) => GitAnalyzer
	readonly createScannerCache: (location: string) => ScannerCache
	/**
	 * Dependency-discovery seam. The default implementation reads the
	 * project's package.json manifests; an alternative module can be injected
	 * here without touching the orchestrator (Open/Closed).
	 */
	readonly discoverDependencies: (
		files: readonly FileRecord[],
		projectRoot: string,
	) => Promise<readonly DependencyRecord[]>
	/** Reads a source file's text for AST analysis. */
	readonly readFileText: (absolutePath: string) => Promise<string>
	/** Stats a path (used for project-root validation). */
	readonly statPath: (target: string) => Promise<{ isDirectory(): boolean }>
	/** Monotonic clock for performance timers (milliseconds). */
	readonly clock: () => number
}

/** Construction-time configuration. */
export interface ScannerConfig {
	readonly dependencies?: Partial<ScannerDependencies>
	readonly logger?: ScannerLogger
	/** Max concurrent file operations for hashing + AST analysis. Default 8. */
	readonly concurrency?: number
	/** Whether traversal follows directory symlinks. Default false. */
	readonly followSymlinks?: boolean
	/** A progress listener applied to every scan performed by this instance. */
	readonly onProgress?: ScanProgressListener
}

/** Per-scan options. */
export interface ScanOptions {
	/** Abort in-flight work. Traversal stops promptly; the scan then rejects. */
	readonly signal?: AbortSignal
	/** Reuse caches and analyse only changed files. Default false. */
	readonly incremental?: boolean
	/** Extra gitignore-style patterns layered on the project's own ignore rules. */
	readonly extraIgnore?: readonly string[]
	/** Directory for the persistent caches. Default `<root>/.devos`. */
	readonly cacheLocation?: string
	/** Maximum traversal depth. Default unlimited. */
	readonly maxDepth?: number
	/** A progress listener applied to this scan only. */
	readonly onProgress?: ScanProgressListener
}

/** Aggregate, orchestrator-computed project counts (distinct from detection facts). */
export interface ProjectMetadata {
	readonly fileCount: number
	readonly directoryCount: number
	readonly totalSizeBytes: number
	readonly languageCounts: Readonly<Record<string, number>>
	readonly classificationCounts: Readonly<Record<string, number>>
}

/** Package-level dependency graph. */
export interface DependencyGraph {
	readonly dependencies: readonly DependencyRecord[]
}

/** Per-stage and total timing. */
export interface PerformanceMetrics {
	readonly stages: Readonly<Record<string, number>>
	readonly totalMs: number
	readonly startedAt: string
	readonly finishedAt: string
}

/** The complete, immutable output of a scan. */
export interface ScannerResult {
	readonly project: ProjectFacts
	readonly files: readonly FileRecord[]
	readonly directories: readonly FilePath[]
	readonly languages: readonly LanguageId[]
	readonly frameworks: readonly FrameworkFact[]
	readonly packageManager: PackageManager
	readonly workspaceType: ProjectType
	readonly metadata: ProjectMetadata
	readonly hashes: HashSnapshot
	readonly symbols: readonly SymbolRecord[]
	readonly imports: readonly ImportEdge[]
	readonly exports: readonly ExportRecord[]
	readonly dependencyGraph: DependencyGraph
	readonly git: GitFacts
	readonly diagnostics: readonly ScannerDiagnostic[]
	readonly performanceMetrics: PerformanceMetrics
	readonly scanDuration: number
	readonly projectFingerprint: ProjectFingerprint
}

/* ================================================================== *
 * Errors
 * ================================================================== */

export class InvalidProjectPathError extends Error {
	constructor(projectRoot: string) {
		super(`Invalid project path: ${projectRoot} is not an accessible directory.`)
		this.name = "InvalidProjectPathError"
	}
}

export class ScanCancelledError extends Error {
	constructor() {
		super("The scan was cancelled before completion.")
		this.name = "ScanCancelledError"
	}
}

/* ================================================================== *
 * Neutral fallbacks (graceful degradation when a module is unavailable)
 * ================================================================== */

const NEUTRAL_CLASSIFIER: Classifier = { classify: () => "unknown" }
const NEUTRAL_LANGUAGE_DETECTOR: LanguageDetector = { detect: () => undefined }
const NEUTRAL_PACKAGE_MANAGER_DETECTOR: PackageManagerDetector = { detect: () => "unknown" }
const NEUTRAL_PROJECT_TYPE_DETECTOR: ProjectTypeDetector = { detect: () => "unknown" }
const NEUTRAL_FRAMEWORK_DETECTOR: FrameworkDetector = { detect: () => [] }
const NEUTRAL_AST_PARSER: AstParser = { parse: (_content, language) => ({ language }) }
const NEUTRAL_SYMBOL_EXTRACTOR: SymbolExtractor = { extract: () => [] }
const NEUTRAL_IMPORT_BUILDER: ImportGraphBuilder = { build: () => [] }
const NEUTRAL_EXPORT_BUILDER: ExportGraphBuilder = { build: () => [] }
const NEUTRAL_IGNORE_MATCHER: IgnoreMatcher = { isIgnored: () => false }
const NEUTRAL_GIT_ANALYZER: GitAnalyzer = {
	analyze: () => Promise.resolve({ isRepository: false, tracked: [] }),
}
const NEUTRAL_SCANNER_CACHE: ScannerCache = {
	get: () => undefined,
	set: () => {},
	diff: () => ({ added: [], modified: [], removed: [], unchanged: [] }),
}

/* ================================================================== *
 * Small, generic orchestration utilities (no domain logic)
 * ================================================================== */

interface DeepFileFacts {
	readonly symbols: readonly SymbolRecord[]
	readonly imports: readonly ImportEdge[]
	readonly exports: readonly ExportRecord[]
}

const EMPTY_DEEP_FACTS: DeepFileFacts = { symbols: [], imports: [], exports: [] }

/** Run `worker` over `items` with a bounded number of concurrent executions. */
async function mapWithConcurrency<T, R>(
	items: readonly T[],
	limit: number,
	worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
	const results: R[] = new Array<R>(items.length)
	if (items.length === 0) return results
	const poolSize = Math.max(1, Math.min(limit, items.length))
	let cursor = 0

	const runner = async (): Promise<void> => {
		for (;;) {
			const index = cursor++
			if (index >= items.length) return
			const item = items[index]
			if (item === undefined) continue
			results[index] = await worker(item, index)
		}
	}

	const runners: Promise<void>[] = []
	for (let i = 0; i < poolSize; i++) runners.push(runner())
	await Promise.all(runners)
	return results
}

/** Call `fn`, returning `fallback` if it throws. */
function safeCall<T>(fn: () => T, fallback: T): T {
	try {
		return fn()
	} catch {
		return fallback
	}
}

/** Call `fn`, returning `undefined` if it throws. */
function trySilent<T>(fn: () => T): T | undefined {
	try {
		return fn()
	} catch {
		return undefined
	}
}

/** Adapt a standard AbortSignal into the traversal CancellationToken contract. */
function toCancellationToken(signal: AbortSignal | undefined): CancellationToken {
	if (signal === undefined) return NEVER_CANCEL_TOKEN
	return {
		get isCancelled(): boolean {
			return signal.aborted
		},
		onCancelled: new Promise<void>((resolve) => {
			if (signal.aborted) {
				resolve()
				return
			}
			signal.addEventListener("abort", () => resolve(), { once: true })
		}),
	}
}

/** Recursively freeze plain objects and arrays (Maps/Sets are left intact). */
function deepFreeze<T>(value: T): T {
	if (Array.isArray(value)) {
		for (const item of value) deepFreeze(item)
		return Object.freeze(value) as T
	}
	if (
		value !== null &&
		typeof value === "object" &&
		!(value instanceof Map) &&
		!(value instanceof Set)
	) {
		const record = value as Record<string, unknown>
		for (const key of Object.keys(record)) deepFreeze(record[key])
		return Object.freeze(value) as T
	}
	return value
}

const NOOP_LOGGER: ScannerLogger = {
	debug() {},
	info() {},
	warn() {},
	error() {},
}


/** The package name at the head of a Python requirement specifier. */
function pythonRequirementName(spec: string): string | undefined {
	let s = spec.trim()
	if (s === "" || s.startsWith("#") || s.startsWith("-")) return undefined
	if (s.includes("://")) return undefined // VCS / direct-URL installs carry no bare name
	s = (s.split("#")[0] ?? "").split(";")[0]?.trim() ?? ""
	const match = /^([A-Za-z0-9._-]+)/.exec(s)
	return match?.[1]
}

/** Dependency names from a requirements.txt body. */
function parseRequirementsTxt(text: string): string[] {
	const names: string[] = []
	for (const line of text.split(/\r?\n/)) {
		const name = pythonRequirementName(line)
		if (name !== undefined) names.push(name)
	}
	return names
}

/** The `]` closing a TOML array that starts at `start`, skipping quoted strings. */
function tomlArrayEnd(text: string, start: number): number {
	let depth = 0
	let quote: string | undefined
	for (let i = start; i < text.length; i++) {
		const ch = text[i] as string
		if (quote !== undefined) {
			if (ch === quote) quote = undefined
			continue
		}
		if (ch === '"' || ch === "'") quote = ch
		else if (ch === "[") depth++
		else if (ch === "]") {
			depth--
			if (depth === 0) return i
		}
	}
	return -1
}

/** Quoted strings inside the TOML array whose `[` is at `start`. */
function tomlArrayStrings(text: string, start: number): string[] {
	const end = tomlArrayEnd(text, start)
	if (end === -1) return []
	const body = text.slice(start + 1, end)
	const out: string[] = []
	const pattern = /"([^"]*)"|'([^']*)'/g
	let match: RegExpExecArray | null
	while ((match = pattern.exec(body)) !== null) out.push(match[1] ?? match[2] ?? "")
	return out
}

/**
 * Dependency names from a pyproject.toml body: `[project] dependencies`
 * (runtime), `[project.optional-dependencies]` groups (optional) and
 * PEP 735 `[dependency-groups]` (development). A deliberately small,
 * fail-soft reader — not a general TOML parser.
 */
function parsePyprojectToml(
	text: string,
): Array<{ name: string; kind: DependencyKind }> {
	const out: Array<{ name: string; kind: DependencyKind }> = []
	const sectionPattern = /^\[([^\]]+)\]\s*$/gm
	const sections: Array<{ name: string; start: number; end: number }> = []
	let match: RegExpExecArray | null
	while ((match = sectionPattern.exec(text)) !== null) {
		sections.push({
			name: (match[1] as string).trim(),
			start: match.index + match[0].length,
			end: text.length,
		})
	}
	for (let i = 0; i < sections.length; i++) {
		const next = sections[i + 1]
		if (next !== undefined) (sections[i] as { end: number }).end = next.start
	}
	const collect = (
		sectionName: string,
		keyPattern: RegExp,
		kind: DependencyKind,
	): void => {
		const section = sections.find((s) => s.name === sectionName)
		if (section === undefined) return
		const body = text.slice(section.start, section.end)
		let keyMatch: RegExpExecArray | null
		while ((keyMatch = keyPattern.exec(body)) !== null) {
			const arrayStart = body.indexOf("[", keyMatch.index)
			if (arrayStart === -1) continue
			for (const spec of tomlArrayStrings(body, arrayStart)) {
				const name = pythonRequirementName(spec)
				if (name !== undefined) out.push({ name, kind })
			}
		}
	}
	collect("project", /^\s*dependencies\s*=/gm, "runtime")
	collect("project.optional-dependencies", /^\s*[A-Za-z0-9_-]+\s*=/gm, "optional")
	collect("dependency-groups", /^\s*[A-Za-z0-9_-]+\s*=/gm, "development")
	return out
}

/** Module paths from a go.mod body's require directives (block or single-line). */
function parseGoMod(text: string): string[] {
	const names: string[] = []
	let inBlock = false
	for (const rawLine of text.split(/\r?\n/)) {
		const line = rawLine.trim()
		if (inBlock) {
			if (line === ")") inBlock = false
			else if (line !== "" && !line.startsWith("//")) {
				const name = line.split(/\s+/)[0]
				if (name !== undefined && name !== "") names.push(name)
			}
			continue
		}
		if (/^require\s*\($/.test(line)) {
			inBlock = true
			continue
		}
		const single = /^require\s+(\S+)\s+\S+/.exec(line)
		if (single?.[1] !== undefined) names.push(single[1])
	}
	return names
}

/**
 * Default dependency discovery: flatten the dependency declarations of
 * every manifest among the scanned files into records — package.json
 * sections for JavaScript/TypeScript, requirements.txt and
 * pyproject.toml for Python, go.mod require directives for Go (v1.3).
 * Manifests that cannot be read or parsed are skipped (fail-soft),
 * never fatal.
 */
async function discoverDependenciesFromManifests(
	files: readonly FileRecord[],
	projectRoot: string,
): Promise<readonly DependencyRecord[]> {
	const sections: ReadonlyArray<readonly [string, DependencyKind]> = [
		["dependencies", "runtime"],
		["devDependencies", "development"],
		["peerDependencies", "peer"],
		["optionalDependencies", "optional"],
	]
	const out: DependencyRecord[] = []
	const seen = new Set<string>()
	const add = (name: string, kind: DependencyKind, file: FileRecord): void => {
		const key = `${name}|${kind}`
		if (seen.has(key)) return
		seen.add(key)
		out.push({ name, kind, provenance: { file: file.path, stage: "dependencies" } })
	}
	for (const file of files) {
		const base = file.path.split("/").pop() ?? ""
		if (
			base !== "package.json" &&
			base !== "requirements.txt" &&
			base !== "pyproject.toml" &&
			base !== "go.mod"
		) {
			continue
		}
		let text: string
		try {
			text = await readFile(path.join(projectRoot, file.path), "utf8")
		} catch {
			continue
		}
		if (base === "requirements.txt") {
			for (const name of parseRequirementsTxt(text)) add(name, "runtime", file)
			continue
		}
		if (base === "pyproject.toml") {
			for (const dep of parsePyprojectToml(text)) add(dep.name, dep.kind, file)
			continue
		}
		if (base === "go.mod") {
			for (const name of parseGoMod(text)) add(name, "runtime", file)
			continue
		}
		let parsed: unknown
		try {
			parsed = JSON.parse(text)
		} catch {
			continue
		}
		if (parsed === null || typeof parsed !== "object") continue
		const manifest = parsed as Record<string, unknown>
		for (const [section, kind] of sections) {
			const deps = manifest[section]
			if (deps === null || typeof deps !== "object") continue
			for (const name of Object.keys(deps as Record<string, unknown>).sort()) {
				add(name, kind, file)
			}
		}
	}
	return out
}

/** Default dependency graph — wires the real stage modules. */
export const DEFAULT_SCANNER_DEPENDENCIES: ScannerDependencies = {
	buildIgnorePredicate,
	createIgnoreMatcher,
	walkProject,
	runHashEngine,
	loadHashCache,
	createClassifier,
	createLanguageDetector,
	createFrameworkDetector,
	createPackageManagerDetector,
	createProjectTypeDetector,
	createMetadataCollector,
	createAstParser,
	createImportGraphBuilder,
	createExportGraphBuilder,
	createSymbolExtractor,
	createGitAnalyzer,
	createScannerCache,
	discoverDependencies: discoverDependenciesFromManifests,
	readFileText: (absolutePath) => readFile(absolutePath, "utf8"),
	statPath: (target) => stat(target),
	clock: () => performance.now(),
}

/* ================================================================== *
 * Scanner
 * ================================================================== */

export class Scanner {
	private readonly deps: ScannerDependencies
	private readonly logger: ScannerLogger
	private readonly concurrency: number
	private readonly followSymlinks: boolean
	private readonly baseProgress: ScanProgressListener | undefined

	constructor(config: ScannerConfig = {}) {
		this.deps = { ...DEFAULT_SCANNER_DEPENDENCIES, ...(config.dependencies ?? {}) }
		this.logger = config.logger ?? NOOP_LOGGER
		this.concurrency = Math.max(1, config.concurrency ?? 8)
		this.followSymlinks = config.followSymlinks ?? false
		this.baseProgress = config.onProgress
	}

	/**
	 * Scan a project directory and return an immutable, fully-typed result.
	 * The pipeline degrades gracefully: any stage that fails is recorded as a
	 * diagnostic and replaced by a neutral value, so the returned result is
	 * always coherent.
	 */
	async scan(projectRoot: string, options: ScanOptions = {}): Promise<ScannerResult> {
		const listeners = this.collectListeners(options)
		const diagnostics: ScannerDiagnostic[] = []
		const metrics = new Map<string, number>()
		for (const stageName of PIPELINE_STAGES) metrics.set(stageName, 0)

		const token = toCancellationToken(options.signal)
		const startedAt = new Date().toISOString()
		const scanStart = this.deps.clock()

		// ---- 1. Validate project path ----------------------------------
		const root = path.resolve(projectRoot)
		this.emit(listeners, { stage: "validate", phase: "start" })
		const validateStart = this.deps.clock()
		try {
			const info = await this.deps.statPath(root)
			if (!info.isDirectory()) throw new InvalidProjectPathError(root)
		} catch (error) {
			if (error instanceof InvalidProjectPathError) throw error
			throw new InvalidProjectPathError(root)
		}
		metrics.set("validate", this.deps.clock() - validateStart)
		this.emit(listeners, { stage: "validate", phase: "complete" })

		// ---- 4. Build ignore rules (applied during traversal) -----------
		const isIgnored = await this.buildIgnore(root, options, diagnostics, listeners)

		// ---- 3. Traversal ----------------------------------------------
		const traversal = await this.runStage(
			"traversal",
			token,
			metrics,
			diagnostics,
			listeners,
			{ files: [] as FilePath[], directories: [] as FilePath[] },
			() => this.walk(root, isIgnored, token, options, diagnostics),
		)

		// ---- 5. File hashes --------------------------------------------
		const hashCache = await this.loadHashCache(root, options, diagnostics)
		const hashRun = await this.runStage(
			"hash",
			token,
			metrics,
			diagnostics,
			listeners,
			undefined,
			() =>
				this.deps.runHashEngine({
					projectRoot: root,
					filePaths: traversal.files,
					concurrency: this.concurrency,
					...(hashCache ? { cache: hashCache } : {}),
					onProgress: (_result, index, total) =>
						this.emit(listeners, { stage: "hash", phase: "progress", index, total }),
				}),
		)
		for (const diagnostic of hashRun?.diagnostics ?? []) diagnostics.push(diagnostic)

		const hashResults = hashRun?.files ?? []
		const snapshot: HashSnapshot = hashRun?.snapshot ?? new Map<FilePath, ContentHash>()
		const fingerprint: ProjectFingerprint = hashRun?.fingerprint ?? {
			hash: "" as ContentHash,
			fileCount: 0,
			totalSizeBytes: 0,
			computedAt: startedAt,
		}
		const changedPaths = new Set<FilePath>([
			...(hashRun?.changeSet.added ?? []),
			...(hashRun?.changeSet.modified ?? []),
		])
		const absoluteByPath = new Map<FilePath, string>()
		for (const file of hashResults) absoluteByPath.set(file.relativePath, file.absolutePath)

		// ---- 6. Classification + language detection → FileRecord[] ------
		const classifier = this.instantiate(
			"classify",
			diagnostics,
			() => this.deps.createClassifier(),
			NEUTRAL_CLASSIFIER,
		)
		const languageDetector = this.instantiate(
			"detect",
			diagnostics,
			() => this.deps.createLanguageDetector(),
			NEUTRAL_LANGUAGE_DETECTOR,
		)
		const languageSet = new Set<LanguageId>()
		const files: FileRecord[] = await this.runStage(
			"classify",
			token,
			metrics,
			diagnostics,
			listeners,
			[],
			() => {
				const records: FileRecord[] = []
				for (const file of hashResults) {
					const classification: FileClassification = safeCall(
						() => classifier.classify(file.relativePath),
						"unknown",
					)
					const language = safeCall<LanguageId | undefined>(
						() => languageDetector.detect(file.relativePath),
						undefined,
					)
					if (language !== undefined) languageSet.add(language)
					records.push({
						path: file.relativePath,
						classification,
						hash: file.hash,
						size: file.sizeBytes,
						...(language !== undefined ? { language } : {}),
					})
				}
				return records
			},
		)
		const languages: readonly LanguageId[] = Array.from(languageSet).sort((a, b) =>
			a.localeCompare(b),
		)

		// ---- 8. Package manager + workspace type ------------------------
		const packageManagerDetector = this.instantiate(
			"detect",
			diagnostics,
			() => this.deps.createPackageManagerDetector(),
			NEUTRAL_PACKAGE_MANAGER_DETECTOR,
		)
		const projectTypeDetector = this.instantiate(
			"detect",
			diagnostics,
			() => this.deps.createProjectTypeDetector(),
			NEUTRAL_PROJECT_TYPE_DETECTOR,
		)
		const packageManager = await this.runStage<PackageManager>(
			"detect",
			token,
			metrics,
			diagnostics,
			listeners,
			"unknown",
			() => packageManagerDetector.detect(files),
		)
		const workspaceType = await this.runStage<ProjectType>(
			"detect",
			token,
			metrics,
			diagnostics,
			listeners,
			"unknown",
			() => projectTypeDetector.detect(files),
		)

		// ---- 11. Dependency discovery + 7. framework detection ----------
		const dependencies = await this.runStage<readonly DependencyRecord[]>(
			"dependencies",
			token,
			metrics,
			diagnostics,
			listeners,
			[],
			() => this.deps.discoverDependencies(files, root),
		)
		const frameworkDetector = this.instantiate(
			"detect",
			diagnostics,
			() => this.deps.createFrameworkDetector(),
			NEUTRAL_FRAMEWORK_DETECTOR,
		)
		const frameworks = await this.runStage<readonly FrameworkFact[]>(
			"detect",
			token,
			metrics,
			diagnostics,
			listeners,
			[],
			() => frameworkDetector.detect(dependencies),
		)

		// ---- 9. Metadata (aggregate ProjectFacts) -----------------------
		const composedFacts: ProjectFacts = {
			type: workspaceType,
			packageManager,
			languages,
			frameworks,
		}
		const metadataCollector = this.instantiate(
			"metadata",
			diagnostics,
			() => this.deps.createMetadataCollector(),
			{ projectMetadata: () => composedFacts },
		)
		const project = await this.runStage<ProjectFacts>(
			"metadata",
			token,
			metrics,
			diagnostics,
			listeners,
			composedFacts,
			() => metadataCollector.projectMetadata(files),
		)

		// ---- Git facts --------------------------------------------------
		const gitAnalyzer = this.instantiate(
			"git",
			diagnostics,
			() => this.deps.createGitAnalyzer(root),
			NEUTRAL_GIT_ANALYZER,
		)
		const git = await this.runStage<GitFacts>(
			"git",
			token,
			metrics,
			diagnostics,
			listeners,
			{ isRepository: false, tracked: [] },
			() => gitAnalyzer.analyze(),
		)

		// ---- 10/12/13. AST analysis + symbol/import/export graphs -------
		const graphFacts = await this.analyzeGraphs(
			files,
			changedPaths,
			absoluteByPath,
			root,
			options,
			token,
			metrics,
			diagnostics,
			listeners,
		)

		// ---- 14. Collect diagnostics / aggregate metadata ---------------
		const metadata = this.aggregate(files, traversal.directories.length)

		// ---- 15. Assemble immutable result ------------------------------
		await this.finalizeCaches(hashCache, diagnostics)
		const finishedAt = new Date().toISOString()
		const totalMs = this.deps.clock() - scanStart
		const performanceMetrics: PerformanceMetrics = {
			stages: Object.fromEntries(metrics),
			totalMs,
			startedAt,
			finishedAt,
		}
		this.emit(listeners, { stage: "finalize", phase: "complete", durationMs: totalMs })

		const result: ScannerResult = {
			project,
			files,
			directories: traversal.directories,
			languages,
			frameworks,
			packageManager,
			workspaceType,
			metadata,
			hashes: snapshot,
			symbols: graphFacts.symbols,
			imports: graphFacts.imports,
			exports: graphFacts.exports,
			dependencyGraph: { dependencies },
			git,
			diagnostics,
			performanceMetrics,
			scanDuration: totalMs,
			projectFingerprint: fingerprint,
		}
		return deepFreeze(result)
	}

	/* ------------------------------------------------------------------ *
	 * Stage helpers
	 * ------------------------------------------------------------------ */

	private collectListeners(options: ScanOptions): readonly ScanProgressListener[] {
		const listeners: ScanProgressListener[] = []
		if (this.baseProgress) listeners.push(this.baseProgress)
		if (options.onProgress) listeners.push(options.onProgress)
		return listeners
	}

	private async buildIgnore(
		root: string,
		options: ScanOptions,
		diagnostics: ScannerDiagnostic[],
		listeners: readonly ScanProgressListener[],
	): Promise<IgnorePredicate> {
		this.emit(listeners, { stage: "ignore", phase: "start" })
		const extra = options.extraIgnore ?? []
		// The traversal ignore-set is the authoritative baseline (node_modules,
		// build output, root .gitignore, extra patterns). The ignore module layers
		// any additional project-specific rules on top.
		let baseline: IgnorePredicate
		try {
			baseline = await this.deps.buildIgnorePredicate({ projectRoot: root, extraPatterns: extra })
		} catch (error) {
			this.pushDiagnostic(diagnostics, "warning", "IGNORE_BASELINE_FAILED", error)
			baseline = () => false
		}
		const matcher = this.instantiate(
			"ignore",
			diagnostics,
			() =>
				this.deps.createIgnoreMatcher({
					projectRoot: root,
					...(options.extraIgnore ? { extraIgnore: options.extraIgnore } : {}),
				}),
			NEUTRAL_IGNORE_MATCHER,
		)
		this.emit(listeners, { stage: "ignore", phase: "complete" })
		return (relativePath, kind) =>
			baseline(relativePath, kind) || safeCall(() => matcher.isIgnored(relativePath), false)
	}

	private async walk(
		root: string,
		isIgnored: IgnorePredicate,
		token: CancellationToken,
		options: ScanOptions,
		diagnostics: ScannerDiagnostic[],
	): Promise<{ files: FilePath[]; directories: FilePath[] }> {
		const files: FilePath[] = []
		const directories: FilePath[] = []
		const walkOptions: TraversalOptions = {
			projectRoot: root,
			isIgnored,
			cancellationToken: token,
			followSymlinks: this.followSymlinks,
			yieldDirectories: true,
			...(options.maxDepth !== undefined ? { maxDepth: options.maxDepth } : {}),
		}
		const generator = this.deps.walkProject(walkOptions)
		let step = await generator.next()
		while (step.done !== true) {
			const entry = step.value
			if (entry.kind === "directory") directories.push(entry.relativePath)
			else files.push(entry.relativePath)
			step = await generator.next()
		}
		for (const diagnostic of step.value.diagnostics) diagnostics.push(diagnostic)
		return { files, directories }
	}

	private async loadHashCache(
		root: string,
		options: ScanOptions,
		diagnostics: ScannerDiagnostic[],
	): Promise<HashCache | undefined> {
		if (!options.incremental) return undefined
		const directory = path.join(options.cacheLocation ?? path.join(root, ".devos"), "hash-cache")
		try {
			return await this.deps.loadHashCache(directory)
		} catch (error) {
			this.pushDiagnostic(diagnostics, "warning", "HASH_CACHE_UNAVAILABLE", error)
			return undefined
		}
	}

	private async analyzeGraphs(
		files: readonly FileRecord[],
		changedPaths: ReadonlySet<FilePath>,
		absoluteByPath: ReadonlyMap<FilePath, string>,
		root: string,
		options: ScanOptions,
		token: CancellationToken,
		metrics: Map<string, number>,
		diagnostics: ScannerDiagnostic[],
		listeners: readonly ScanProgressListener[],
	): Promise<DeepFileFacts> {
		const astParser = this.instantiate(
			"ast",
			diagnostics,
			() => this.deps.createAstParser(),
			NEUTRAL_AST_PARSER,
		)
		const symbolExtractor = this.instantiate(
			"symbols",
			diagnostics,
			() => this.deps.createSymbolExtractor(),
			NEUTRAL_SYMBOL_EXTRACTOR,
		)
		const importBuilder = this.instantiate(
			"graph",
			diagnostics,
			() => this.deps.createImportGraphBuilder(),
			NEUTRAL_IMPORT_BUILDER,
		)
		const exportBuilder = this.instantiate(
			"graph",
			diagnostics,
			() => this.deps.createExportGraphBuilder(),
			NEUTRAL_EXPORT_BUILDER,
		)
		const cacheLocation = path.join(options.cacheLocation ?? path.join(root, ".devos"), "facts")
		const factCache = this.instantiate(
			"graph",
			diagnostics,
			() => this.deps.createScannerCache(cacheLocation),
			NEUTRAL_SCANNER_CACHE,
		)

		const analyzable = files.filter(
			(file) =>
				(file.classification === "source" || file.classification === "test") &&
				file.language !== undefined,
		)
		const toAnalyze = options.incremental
			? analyzable.filter((file) => changedPaths.has(file.path))
			: analyzable

		return this.runStage<DeepFileFacts>(
			"graph",
			token,
			metrics,
			diagnostics,
			listeners,
			EMPTY_DEEP_FACTS,
			async () => {
				const symbols: SymbolRecord[] = []
				const imports: ImportEdge[] = []
				const exportsOut: ExportRecord[] = []

				const perFile = await mapWithConcurrency(
					toAnalyze,
					this.concurrency,
					async (record): Promise<DeepFileFacts> => {
						const absolutePath = absoluteByPath.get(record.path)
						const language = record.language
						if (absolutePath === undefined || language === undefined) return EMPTY_DEEP_FACTS
						let content: string
						try {
							content = await this.deps.readFileText(absolutePath)
						} catch {
							return EMPTY_DEEP_FACTS
						}
						let tree: SyntaxTree
						try {
							tree = astParser.parse(content, language, String(record.path))
						} catch {
							return EMPTY_DEEP_FACTS
						}
						// Python/Go: prepare the tree-sitter parse (async,
						// fail-soft) so the extraction stages below can read
						// real syntax instead of text patterns (v1.2).
						await prepareTreeSitterTree(tree)
						const fileSymbols = safeCall<readonly SymbolRecord[]>(
							() => symbolExtractor.extract(record.path, tree),
							[],
						)
						const fileImports = safeCall<readonly ImportEdge[]>(
							() => importBuilder.build(record.path, tree),
							[],
						)
						const fileExports = safeCall<readonly ExportRecord[]>(
							() => exportBuilder.build(record.path, tree),
							[],
						)
						// Facts are extracted; free the tree-sitter parse
						// (WASM heap) so long sessions do not accumulate it.
						releaseTreeSitterTree(tree)
						trySilent(() =>
							factCache.set({
								hash: record.hash,
								facts: { symbols: fileSymbols, imports: fileImports, exports: fileExports },
							}),
						)
						return { symbols: fileSymbols, imports: fileImports, exports: fileExports }
					},
				)
				for (const facts of perFile) {
					symbols.push(...facts.symbols)
					imports.push(...facts.imports)
					exportsOut.push(...facts.exports)
				}

				// Reuse cached facts for unchanged files on incremental scans.
				if (options.incremental) {
					for (const record of analyzable) {
						if (changedPaths.has(record.path)) continue
						const cached = trySilent(() => factCache.get(record.hash))
						if (!cached) continue
						if (cached.facts.symbols) symbols.push(...cached.facts.symbols)
						if (cached.facts.imports) imports.push(...cached.facts.imports)
						if (cached.facts.exports) exportsOut.push(...cached.facts.exports)
					}
				}

				// v1.1: resolve every import specifier through the TypeScript
				// compiler's module resolution (extensions, index files,
				// tsconfig paths) against the files this scan actually found.
				const fileSet = new Set(files.map((file) => String(file.path)))
				const resolvedImports = resolvePythonGoImportEdges(
					resolveImportEdges(imports, fileSet, root),
					fileSet,
					root,
				)

				return { symbols, imports: resolvedImports, exports: exportsOut }
			},
		)
	}

	private aggregate(files: readonly FileRecord[], directoryCount: number): ProjectMetadata {
		const languageCounts: Record<string, number> = {}
		const classificationCounts: Record<string, number> = {}
		let totalSizeBytes = 0
		for (const file of files) {
			totalSizeBytes += file.size
			classificationCounts[file.classification] =
				(classificationCounts[file.classification] ?? 0) + 1
			if (file.language !== undefined) {
				languageCounts[file.language] = (languageCounts[file.language] ?? 0) + 1
			}
		}
		return {
			fileCount: files.length,
			directoryCount,
			totalSizeBytes,
			languageCounts,
			classificationCounts,
		}
	}

	private async finalizeCaches(
		hashCache: HashCache | undefined,
		diagnostics: ScannerDiagnostic[],
	): Promise<void> {
		if (!hashCache) return
		const flushable = hashCache as unknown as { flush?: () => Promise<void> | void }
		if (typeof flushable.flush !== "function") return
		try {
			await flushable.flush()
		} catch (error) {
			this.pushDiagnostic(diagnostics, "warning", "HASH_CACHE_FLUSH_FAILED", error)
		}
	}

	/* ------------------------------------------------------------------ *
	 * Generic helpers
	 * ------------------------------------------------------------------ */

	/** Instantiate a module, degrading to a neutral fallback if it throws. */
	private instantiate<T>(
		stage: ScanStageName,
		diagnostics: ScannerDiagnostic[],
		factory: () => T,
		fallback: T,
	): T {
		try {
			return factory()
		} catch (error) {
			this.pushDiagnostic(
				diagnostics,
				"warning",
				`MODULE_${stage.toUpperCase()}_UNAVAILABLE`,
				error,
			)
			this.logger.warn(`module unavailable: ${stage}`, { stage })
			return fallback
		}
	}

	/** Time a stage, emit progress, and convert failures into diagnostics. */
	private async runStage<T>(
		stage: ScanStageName,
		token: CancellationToken,
		metrics: Map<string, number>,
		diagnostics: ScannerDiagnostic[],
		listeners: readonly ScanProgressListener[],
		fallback: T,
		fn: () => T | Promise<T>,
	): Promise<T> {
		this.throwIfCancelled(token)
		this.emit(listeners, { stage, phase: "start" })
		const started = this.deps.clock()
		try {
			const value = await fn()
			const durationMs = this.deps.clock() - started
			metrics.set(stage, (metrics.get(stage) ?? 0) + durationMs)
			this.emit(listeners, { stage, phase: "complete", durationMs })
			this.logger.debug(`stage complete: ${stage}`, { stage, durationMs })
			return value
		} catch (error) {
			const durationMs = this.deps.clock() - started
			metrics.set(stage, (metrics.get(stage) ?? 0) + durationMs)
			const message = error instanceof Error ? error.message : String(error)
			this.pushDiagnostic(diagnostics, "error", `STAGE_${stage.toUpperCase()}_FAILED`, error)
			this.emit(listeners, { stage, phase: "error", durationMs, message })
			this.logger.error(`stage failed: ${stage}`, { stage, message })
			return fallback
		}
	}

	private throwIfCancelled(token: CancellationToken): void {
		if (token.isCancelled) throw new ScanCancelledError()
	}

	private emit(listeners: readonly ScanProgressListener[], event: ScanProgressEvent): void {
		for (const listener of listeners) {
			try {
				listener(event)
			} catch {
				/* Listener failures must never break a scan. */
			}
		}
	}

	private pushDiagnostic(
		diagnostics: ScannerDiagnostic[],
		severity: ScannerDiagnostic["severity"],
		code: string,
		error: unknown,
	): void {
		diagnostics.push({
			severity,
			code,
			message: error instanceof Error ? error.message : String(error),
		})
	}
}
