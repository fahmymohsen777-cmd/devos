/**
 * @devos/scanner — Language detection
 *
 * Determines a source file's programming language from mechanical signals in a
 * well-defined precedence (primarily extension). Ambiguity is recorded
 * honestly rather than resolved by guessing.
 */

import type { FilePath, LanguageId } from "../types.js"

export interface LanguageDetector {
	/** Detect the language of a file, or undefined when genuinely unknown. */
	detect(path: FilePath): LanguageId | undefined
}

const BY_EXTENSION: Readonly<Record<string, string>> = {
	ts: "typescript", tsx: "typescript", js: "javascript", jsx: "javascript",
	mjs: "javascript", cjs: "javascript", py: "python", rs: "rust", go: "go",
	java: "java", kt: "kotlin", kts: "kotlin", c: "c", h: "c", cpp: "cpp",
	cc: "cpp", cxx: "cpp", hpp: "cpp", cs: "csharp", rb: "ruby", php: "php",
	swift: "swift", dart: "dart", lua: "lua", sh: "shell", bash: "shell",
	zsh: "shell", scala: "scala", pl: "perl", r: "r", jl: "julia",
	ex: "elixir", exs: "elixir", erl: "erlang", hs: "haskell", ml: "ocaml",
	clj: "clojure", groovy: "groovy", vue: "vue", svelte: "svelte",
	html: "html", htm: "html", css: "css", scss: "scss", sass: "sass",
	less: "less", json: "json", jsonc: "json", yaml: "yaml", yml: "yaml",
	toml: "toml", md: "markdown", markdown: "markdown", sql: "sql",
	xml: "xml", csv: "csv",
}

/** Factory for the language detector. */
export function createLanguageDetector(): LanguageDetector {
	return {
		detect(path: FilePath): LanguageId | undefined {
			const name = (path.split("/").pop() ?? path).toLowerCase()
			const dot = name.lastIndexOf(".")
			if (dot <= 0) return undefined
			const id = BY_EXTENSION[name.slice(dot + 1)]
			return id === undefined ? undefined : (id as LanguageId)
		},
	}
}
