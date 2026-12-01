/**
 * @devos/scanner — Git analysis (pipeline stage 4)
 *
 * Read-only reading of version-control state as mechanical signal (tracked
 * files). Never modifies the repository; treats all content as data, never as
 * instructions; never exposes anything sensitive.
 */

import { execFile } from "node:child_process"
import { existsSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"

import type { FilePath, GitFacts } from "../types.js"

const execFileAsync = promisify(execFile)

export interface GitAnalyzer {
	/** Read version-control signals for the project (read-only). */
	analyze(): Promise<GitFacts>
}

/** Factory for the git analyzer. */
export function createGitAnalyzer(projectRoot: string): GitAnalyzer {
	return {
		async analyze(): Promise<GitFacts> {
			if (!existsSync(path.join(projectRoot, ".git"))) {
				return { isRepository: false, tracked: [] }
			}
			try {
				const { stdout } = await execFileAsync("git", ["ls-files"], {
					cwd: projectRoot,
					timeout: 15_000,
					maxBuffer: 16 * 1024 * 1024,
				})
				const tracked = stdout
					.split("\n")
					.map((line) => line.trim())
					.filter((line) => line.length > 0)
					.slice(0, 20_000) as FilePath[]
				return { isRepository: true, tracked }
			} catch {
				return { isRepository: true, tracked: [] }
			}
		},
	}
}
