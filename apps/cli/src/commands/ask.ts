/**
 * `devos ask <path> "<task>"` — the AI-facing command DevOS was missing.
 *
 * Pipeline: understand the project (deterministic scan) → build the Knowledge
 * Graph under the project's stable fingerprint id → compile the smallest
 * secret-free Context Pack for the task (recalling persistent Memory) → route
 * to the configured provider and print its answer.
 *
 * With no provider key configured, no network call is made: the compiled
 * Context Pack itself is printed, so the command is fully useful offline.
 */

import type { Command } from "commander"

import { isErr } from "@devos/kernel"
import type { ProjectId } from "@devos/domain"

import { buildEngine, createConfiguredProviders } from "../composition.js"
import { CliError, EXIT, Logger, color, section } from "../utils/index.js"
import { stableProjectId } from "./project-id.js"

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
			const projectId: ProjectId = stableProjectId(report.fingerprint)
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
			const adapters = createConfiguredProviders()
			const adapter = isErr(decision)
				? adapters[0]
				: (adapters.find((a) => a.describe().id === decision.value.providerId) ?? adapters[0])

			let answer: { content: string; tokensPrompt: number; tokensCompletion: number; model?: string } | undefined
			if (!isErr(decision) && adapter !== undefined) {
				const sent = await adapter.send({ capability: "completion", pack })
				if (isErr(sent)) {
					throw new CliError(`Provider call failed: ${sent.error.message}`, EXIT.ERROR)
				}
				answer = sent.value
			}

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
				logger.info(
					"No AI provider key is set, so no network call was made. Set OPENAI_API_KEY (and optionally OPENAI_BASE_URL / OPENAI_MODEL) to get an answer instead of the pack.",
				)
			}
		})
}
