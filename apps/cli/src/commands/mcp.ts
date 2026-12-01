/**
 * `devos mcp` — DevOS as an MCP server.
 *
 * Exposes DevOS's understanding as tools over the Model Context Protocol
 * (stdio transport), so MCP clients — Claude Code, Cursor, OpenCode and
 * friends — can use DevOS as their persistent memory + context layer:
 *
 *   devos_scan      deterministic project summary
 *   devos_pack      the smart knowledge pack as text
 *   devos_ask       compile context for a task (and answer, if a key is set)
 *   devos_remember  store a note in the project's persistent memory
 *   devos_recall    recall the project's memory
 *
 * All state is the same durable storage the CLI uses, keyed by the stable
 * scan fingerprint, so notes written by the CLI are visible here and back.
 */

import type { Command } from "commander"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { z } from "zod"

import { isErr } from "@devos/kernel"
import type { ProjectId } from "@devos/domain"

import { buildEngine, createProjectFileReader, sendWithRouting } from "../composition.js"
import { Logger } from "../utils/index.js"
import { resolveProjectIdWithMigration } from "./project-id.js"

type Engine = ReturnType<typeof buildEngine>

async function projectContext(engine: Engine, path: string) {
	const understood = await engine.understand(path)
	if (isErr(understood)) throw new Error(understood.error.message)
	const report = understood.value
	const projectId: ProjectId = await resolveProjectIdWithMigration(
		path,
		report.fingerprint,
		engine.dependencies.storage,
	)
	const stableReport = { ...report, project: { ...report.project, id: projectId } }
	const built = await engine.dependencies.knowledge.build(stableReport)
	if (isErr(built)) throw new Error(built.error.message)
	return { report, projectId, graph: built.value }
}

function text(value: unknown): { content: { type: "text"; text: string }[] } {
	return {
		content: [
			{
				type: "text",
				text: typeof value === "string" ? value : JSON.stringify(value, null, 2),
			},
		],
	}
}

/** Register the `mcp` command on the given program. */
export function registerMcpCommand(program: Command, _logger: Logger): void {
	program
		.command("mcp")
		.description("Run DevOS as an MCP server (stdio) for Claude Code, Cursor, OpenCode…")
		.action(async () => {
			const engine = buildEngine()
			const server = new McpServer({ name: "devos", version: "1.0.0" })

			server.registerTool(
				"devos_scan",
				{
					description: "Deterministically scan a project: files, languages, frameworks, dependencies, fingerprint.",
					inputSchema: { path: z.string() },
				},
				async ({ path }) => {
					const { report, graph } = await projectContext(engine, path)
					return text({
						name: report.project.name,
						fingerprint: report.fingerprint,
						fileCount: report.fileCount,
						languages: report.languages,
						frameworks: report.frameworks,
						graphNodes: graph.nodes.length,
						graphRelationships: graph.relationships.length,
					})
				},
			)

			server.registerTool(
				"devos_pack",
				{
					description: "Return the project's smart knowledge pack (files, symbols, imports, dependencies, memory) as markdown.",
					inputSchema: { path: z.string() },
				},
				async ({ path }) => {
					const { report, projectId, graph } = await projectContext(engine, path)
					const recalled = await engine.dependencies.memory.recall({ projectId })
					const memories = isErr(recalled) ? [] : recalled.value
					const lines = [
						`# ${report.project.name} — DevOS Knowledge Pack`,
						`Languages: ${report.languages.join(", ")}`,
						`Frameworks: ${report.frameworks.join(", ")}`,
						`## Symbols`,
						...graph.nodes.filter((n) => n.kind === "symbol").map((n) => `- ${n.label}`),
						`## Memory`,
						...memories.map((m) => `- [${m.kind}] ${m.summary}`),
					]
					return text(lines.join("\n"))
				},
			)

			server.registerTool(
				"devos_ask",
				{
					description: "Compile the minimal secret-free context pack for a task; answers via the configured provider when a key is set.",
					inputSchema: { path: z.string(), task: z.string() },
				},
				async ({ path, task }) => {
					const { projectId } = await projectContext(engine, path)
					const compiled = await engine.compileContext({ projectId, task, readFile: createProjectFileReader(path) })
					if (isErr(compiled)) throw new Error(compiled.error.message)
					const pack = compiled.value
					const answer = await sendWithRouting(engine, pack)
					if (answer !== undefined) return text(answer.content)
					return text(pack.content)
				},
			)

			server.registerTool(
				"devos_remember",
				{
					description: "Store a note in the project's persistent memory.",
					inputSchema: {
						path: z.string(),
						note: z.string(),
						kind: z.enum(["decision", "convention", "correction", "preference"]).optional(),
					},
				},
				async ({ path, note, kind }) => {
					const { projectId } = await projectContext(engine, path)
					const saved = await engine.dependencies.memory.remember({
						projectId,
						record: {
							projectId,
							kind: kind ?? "convention",
							summary: note,
							confidence: 0.9 as never,
							provenance: { source: "mcp", detail: "devos_remember tool" },
						},
					})
					if (isErr(saved)) throw new Error(saved.error.message)
					return text(`Remembered for ${projectId}: ${note}`)
				},
			)

			server.registerTool(
				"devos_recall",
				{
					description: "Recall the project's persistent memory, optionally filtered by a query.",
					inputSchema: { path: z.string(), query: z.string().optional() },
				},
				async ({ path, query }) => {
					const { projectId } = await projectContext(engine, path)
					const recalled = await engine.dependencies.memory.recall({
						projectId,
						...(query === undefined ? {} : { query }),
					})
					if (isErr(recalled)) throw new Error(recalled.error.message)
					return text(recalled.value.map((m) => `[${m.kind}] ${m.summary}`).join("\n") || "(no memory)")
				},
			)

			const transport = new StdioServerTransport()
			await server.connect(transport)
			process.stderr.write("DevOS MCP server ready on stdio.\n")
		})
}
