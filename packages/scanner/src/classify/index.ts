/**
 * @devos/scanner — File classification (pipeline stage 2)
 *
 * Assigns every surviving file a role + kind from mechanical signals (path,
 * name, extension). Classification is the routing decision of the pipeline:
 * source files proceed to parsing, manifests to detection, binaries are
 * recorded but never parsed.
 */

import type { FileClassification, FilePath } from "../types.js"

export interface Classifier {
	/** Deterministically classify a single path. */
	classify(path: FilePath): FileClassification
}

const LOCKFILES = new Set([
	"package-lock.json", "yarn.lock", "pnpm-lock.yaml", "pnpm-lock.yml",
	"cargo.lock", "poetry.lock", "gemfile.lock", "composer.lock", "go.sum",
	"bun.lock", "bun.lockb",
])

const MANIFESTS = new Set([
	"package.json", "cargo.toml", "go.mod", "pom.xml", "build.gradle",
	"build.gradle.kts", "pyproject.toml", "gemfile", "composer.json",
	"requirements.txt", "setup.py", "setup.cfg",
])

const SOURCE_EXTS = new Set([
	"ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "rs", "go", "java", "kt",
	"kts", "c", "h", "cpp", "cc", "cxx", "hpp", "cs", "rb", "php", "swift",
	"dart", "lua", "sh", "bash", "zsh", "scala", "pl", "r", "jl", "ex",
	"exs", "erl", "hs", "ml", "clj", "groovy", "vue", "svelte",
])

const DOC_EXTS = new Set(["md", "markdown", "txt", "rst", "adoc"])
const CONFIG_EXTS = new Set(["json", "jsonc", "yaml", "yml", "toml", "ini", "cfg", "env", "xml"])
const ASSET_EXTS = new Set(["css", "scss", "sass", "less", "svg", "html", "htm"])
const BINARY_EXTS = new Set([
	"png", "jpg", "jpeg", "gif", "webp", "ico", "bmp", "pdf", "zip", "tar",
	"gz", "bz2", "xz", "7z", "rar", "exe", "dll", "so", "dylib", "wasm",
	"mp3", "mp4", "mov", "avi", "webm", "woff", "woff2", "ttf", "otf", "eot",
	"class", "jar", "bin", "dat", "db", "sqlite",
])

function basename(p: string): string {
	const parts = p.split("/")
	return parts[parts.length - 1] ?? p
}

function extension(name: string): string {
	const dot = name.lastIndexOf(".")
	return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase()
}

/** Factory for the file classifier. */
export function createClassifier(): Classifier {
	return {
		classify(path: FilePath): FileClassification {
			const name = basename(path).toLowerCase()
			if (LOCKFILES.has(name)) return "lockfile"
			if (MANIFESTS.has(name) || name.endsWith(".csproj") || name.endsWith(".fsproj")) return "manifest"
			if (
				name.includes(".test.") || name.includes(".spec.") ||
				path.includes("/tests/") || path.includes("/test/") ||
				path.includes("/__tests__/") || path.startsWith("tests/")
			) return "test"
			const ext = extension(name)
			if (DOC_EXTS.has(ext)) return "documentation"
			if (name.startsWith("tsconfig") && ext === "json") return "config"
			if (name.startsWith(".") && name.length > 1 && !name.includes(".", 1)) return "config"
			if (SOURCE_EXTS.has(ext)) return "source"
			if (CONFIG_EXTS.has(ext)) return "config"
			if (ASSET_EXTS.has(ext)) return "asset"
			if (BINARY_EXTS.has(ext)) return "binary"
			return "unknown"
		},
	}
}
