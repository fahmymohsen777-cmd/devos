/**
 * `devos pack <path>` — the smart pack.
 *
 * Competitors pack whole files. DevOS packs *understanding*: one AI-ready
 * document built from the Knowledge Graph — project summary, file tree,
 * symbols grouped by file, the internal import graph, external dependencies,
 * and persistent Project Memory — trimmed to a token budget with a real
 * tokenizer count. Paste it into any chat model, or feed it to another tool.
 */

import { writeFile } from "node:fs/promises"

import type { Command } from "commander"
import { encode } from "gpt-tokenizer"

import { isErr } from "@devos/kernel"
import type { ProjectId } from "@devos/domain"

import { buildEngine } from "../composition.js"
import { CliError, EXIT, Logger, color } from "../utils/index.js"
import { resolveProjectIdWithMigration } from "./project-id.js"

interface PackOptions {
	readonly out?: string
	readonly format?: string
	readonly budget?: string
}

/** Register the `pack` command on the given program. */
export function registerPackCommand(program: Command, logger: Logger): void {
	program
		.command("pack")
		.description("Pack the project's knowledge graph + memory into one AI-ready file")
		.argument("<path>", "path to the project root")
		.option("--out <file>", "write to a file instead of stdout")
		.option("--format <fmt>", "markdown | xml", "markdown")
		.option("--budget <n>", "max tokens for the symbol listing", "6000")
		.action(async (targetPath: string, options: PackOptions) => {
			const engine = buildEngine()

			const understood = await engine.understand(targetPath)
			if (isErr(understood)) throw new CliError(understood.error.message, EXIT.ERROR)
			const report = understood.value
			const projectId: ProjectId = await resolveProjectIdWithMigration(
			targetPath,
			report.fingerprint,
			engine.dependencies.storage,
		)
			const stableReport = { ...report, project: { ...report.project, id: projectId } }

			const built = await engine.dependencies.knowledge.build(stableReport)
			if (isErr(built)) throw new CliError(built.error.message, EXIT.ERROR)
			const graph = built.value

			const recalled = await engine.dependencies.memory.recall({ projectId })
			const memories = isErr(recalled) ? [] : recalled.value

			const files = graph.nodes.filter((n) => n.kind === "file").map((n) => n.label).sort()
			const symbols = graph.nodes.filter((n) => n.kind === "symbol").map((n) => n.label)
			const dependencies = graph.nodes
				.filter((n) => n.kind === "dependency")
				.map((n) => n.label)
				.sort()
			const importEdges = graph.relationships
				.filter((r) => r.kind === "imports")
				.map((r) => {
					const from = graph.nodes.find((n) => n.id === r.from)?.label ?? r.from
					const to = graph.nodes.find((n) => n.id === r.to)?.label ?? r.to
					return `${from} -> ${to}`
				})
				.sort()

			const budget = Number.parseInt(options.budget ?? "6000", 10)
			const doc = renderPack({
				format: options.format === "xml" ? "xml" : "markdown",
				projectName: report.project.name,
				fingerprint: report.fingerprint,
				languages: report.languages,
				frameworks: report.frameworks,
				files,
				symbols,
				dependencies,
				importEdges,
				memories: memories.map((m) => `[${m.kind}] ${m.summary}`),
				symbolBudget: Number.isFinite(budget) ? budget : 6000,
			})

			const tokens = encode(doc).length
			if (options.out !== undefined) {
				await writeFile(options.out, doc, "utf8")
				// v1.5 (live-demo issue #3): label the counts — the pack
				// lists graph counts (unique symbols / unique import
				// edges); the raw scan totals ride along so this line can
				// be reconciled with `analyze` at a glance.
				logger.info(
					`Packed ${color.bold(report.project.name)}: ${files.length} files, ${symbols.length} unique symbols (${report.symbols?.length ?? symbols.length} raw occurrences), ${importEdges.length} unique import edges (${report.imports?.length ?? importEdges.length} raw), ~${tokens} tokens -> ${options.out}`,
				)
			} else {
				process.stdout.write(doc)
				logger.info(`Pack: ~${tokens} tokens (real tokenizer count)`)
			}
		})
}

interface PackData {
	readonly format: "markdown" | "xml"
	readonly projectName: string
	readonly fingerprint: string
	readonly languages: readonly string[]
	readonly frameworks: readonly string[]
	readonly files: readonly string[]
	readonly symbols: readonly string[]
	readonly dependencies: readonly string[]
	readonly importEdges: readonly string[]
	readonly memories: readonly string[]
	readonly symbolBudget: number
}

function renderPack(data: PackData): string {
	// Trim the symbol listing to the budget, keeping whole lines.
	const symbolLines: string[] = []
	let used = 0
	for (const symbol of data.symbols) {
		const cost = encode(symbol).length + 1
		if (used + cost > data.symbolBudget && symbolLines.length > 0) break
		symbolLines.push(symbol)
		used += cost
	}
	const trimmed =
		symbolLines.length < data.symbols.length
			? `\n... (${data.symbols.length - symbolLines.length} more symbols trimmed to the token budget)`
			: ""

	const tree = data.files
		.map((f) => f)
		.sort()
		.join("\n")

	if (data.format === "xml") {
		const esc = (s: string): string =>
			s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
		return [
			`<project name="${esc(data.projectName)}" fingerprint="${data.fingerprint}">`,
			`<summary languages="${esc(data.languages.join(", "))}" frameworks="${esc(data.frameworks.join(", "))}"/>`,
			`<files>\n${esc(tree)}\n</files>`,
			`<symbols>\n${esc(symbolLines.join("\n"))}${trimmed}\n</symbols>`,
			`<imports>\n${esc(data.importEdges.join("\n"))}\n</imports>`,
			`<dependencies>${esc(data.dependencies.join(", "))}</dependencies>`,
			`<memory>\n${esc(data.memories.join("\n"))}\n</memory>`,
			`</project>`,
			"",
		].join("\n")
	}

	return [
		`# ${data.projectName} — DevOS Knowledge Pack`,
		``,
		`Fingerprint: ${data.fingerprint}`,
		`Languages: ${data.languages.join(", ") || "none detected"}`,
		`Frameworks: ${data.frameworks.join(", ") || "none detected"}`,
		`Dependencies: ${data.dependencies.join(", ") || "none"}`,
		``,
		`## Files (${data.files.length})`,
		"```",
		tree,
		"```",
		``,
		`## Symbols (${data.symbols.length} unique, deduplicated by file#name)`,
		...symbolLines.map((s) => `- ${s}`),
		...(trimmed ? [trimmed] : []),
		``,
		`## Imports (${data.importEdges.length} unique edges, deduplicated by from->to)`,
		...data.importEdges.map((e) => `- ${e}`),
		``,
		`## Project Memory`,
		...(data.memories.length > 0 ? data.memories.map((m) => `- ${m}`) : ["(empty)"]),
		``,
	].join("\n")
}
