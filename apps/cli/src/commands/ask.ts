/**
 * `devos ask <path> "<task>"` — the AI-facing command DevOS was missing.
 *
 * Pipeline: understand the project (deterministic scan) → build the Knowledge
 * Graph under the project's stable id (`.devos/project.json`, v1.1) → compile the smallest
 * secret-free Context Pack for the task (recalling persistent Memory) → route
 * to the configured provider and print its answer.
 *
 * With no provider key configured, no network call is made: the compiled
 * Context Pack itself is printed, so the command is fully useful offline.
 */

import type { Command } from "commander"

import { isErr } from "@devos/kernel"
import type { ProjectId } from "@devos/domain"

import { buildEngine, createProjectFileReader, sendWithRouting } from "../composition.js"
import { CliError, EXIT, Logger, color, section } from "../utils/index.js"
import { resolveProjectIdWithMigration } from "./project-id.js"

interface AskOptions {
	readonly json?: boolean
	readonly budget?: string
}

/** Register the `ask` command on the given program. */
export function registerAskCommand(program: Command, logger: Logger): void {
	program
		.command("ask")
		.description("Compile project context for a task and ask the configured AI provider")
		.argument("<path>", "path to the project root")
		.argument("<task>", "the task to prepare context for / ask about")
		.option("--json", "emit the full result as JSON on stdout")
		.option("--budget <n>", "token budget for the compiled context pack")
		.action(async (targetPath: string, task: string, options: AskOptions) => {
			const engine = buildEngine()

			const understood = await engine.understand(targetPath)
			if (isErr(understood)) {
				throw new CliError(understood.error.message, EXIT.ERROR)
			}
			const report = understood.value
			const projectId: ProjectId = await resolveProjectIdWithMigration(
			targetPath,
			report.fingerprint,
			engine.dependencies.storage,
		)
			const stableReport = {
				...report,
				project: { ...report.project, id: projectId },
			}

			const built = await engine.dependencies.knowledge.build(stableReport)
			if (isErr(built)) {
				throw new CliError(built.error.message, EXIT.ERROR)
			}

			const budget =
				options.budget !== undefined ? Number.parseInt(options.budget, 10) : undefined
			const compiled = await engine.compileContext({
				projectId,
				task,
				readFile: createProjectFileReader(targetPath),
				...(budget !== undefined && Number.isFinite(budget) ? { tokenBudget: budget } : {}),
			})
			if (isErr(compiled)) {
				throw new CliError(compiled.error.message, EXIT.ERROR)
			}
			const pack = compiled.value

			const decision = await engine.dependencies.providerRouter.route({
				capability: "completion",
				pack,
			})
			const answer = await sendWithRouting(engine, pack)

			if (options.json === true) {
				process.stdout.write(
					`${JSON.stringify(
						{
							project: stableReport.project,
							fingerprint: report.fingerprint,
							pack,
							provider: isErr(decision) ? null : decision.value,
							answer: answer ?? null,
						},
						null,
						2,
					)}\n`,
				)
				return
			}

			logger.info(
				`Context compiled for ${color.bold(report.project.name)} — ~${pack.tokenEstimate} tokens, score ${pack.contextScore.toFixed(2)}`,
			)
			if (answer !== undefined) {
				process.stdout.write(`${section("Answer")}\n${answer.content}\n`)
				logger.info(
					`Provider usage: ${answer.tokensPrompt} prompt + ${answer.tokensCompletion} completion tokens`,
				)
			} else {
				process.stdout.write(`${section("Context Pack (no provider configured)")}\n${pack.content}\n`)
				// v1.5 (live-demo issue #4): close with an explicit
				// explanation — up to v1.4 the pack simply stopped and a
				// first-time user read the command as broken. The offline
				// pack behavior itself is unchanged and intentional.
				logger.info(
					[
						"No AI provider is configured, so DevOS made no network call and the context pack above is the complete result — nothing failed.",
						"The pack is the minimal, secret-free context for your task, ready to paste into any AI chat.",
						"To get a direct answer from `ask` instead, set one provider key and re-run:",
						"  GEMINI_API_KEY=<key>     (Google Gemini — has a free tier)",
						"  ANTHROPIC_API_KEY=<key>  (Anthropic Claude)",
						"  OPENAI_API_KEY=<key>    (OpenAI or any compatible endpoint, via OPENAI_BASE_URL / OPENAI_MODEL)",
					].join("\n"),
				)
			}
		})
}
