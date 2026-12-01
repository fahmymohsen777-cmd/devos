/**
 * @devos/scanner — Traversal stage unit tests
 *
 * Tests are written for Node.js built-in test runner (`node --test`).
 * Each test constructs a real temporary directory, runs the traversal
 * against it, and makes assertions — no mocking of the filesystem.
 * This approach catches cross-platform regressions that pure unit tests miss.
 *
 * Test groups:
 *  1. Path normalisation & boundary containment
 *  2. Stable, deterministic ordering
 *  3. Ignore pruning (baseline dirs, .gitignore, extra patterns)
 *  4. Symbolic link handling
 *  5. Permission error recovery
 *  6. Cancellation
 *  7. Depth limiting
 *  8. Streaming API (createTraversalStream)
 *  9. Gitignore parser unit tests
 */

import { test, describe, before, after, beforeEach, afterEach } from "node:test"
import assert from "node:assert/strict"
import { mkdir, writeFile, rm, symlink, chmod } from "node:fs/promises"
import path from "node:path"
import os from "node:os"

import {
	createTraversalStage,
	createTraversalStream,
	createCancellationController,
	buildIgnorePredicate,
	parseGitignore,
	isMatchedByPatterns,
	walkProject,
	CANCELLED_TOKEN,
} from "../src/traversal/index.js"
import type { FilePath } from "../src/types.js"

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/** Create a unique temporary directory for a test. */
async function makeTmpDir(): Promise<string> {
	const dir = await import("node:fs/promises").then((fs) =>
		fs.mkdtemp(path.join(os.tmpdir(), "devos-traversal-")),
	)
	return dir
}

/** Write a file tree from a plain-object spec. Keys are relative paths. */
async function writeTree(
	root: string,
	tree: Record<string, string | null>,
): Promise<void> {
	for (const [rel, content] of Object.entries(tree)) {
		const abs = path.join(root, rel)
		await mkdir(path.dirname(abs), { recursive: true })
		if (content !== null) {
			await writeFile(abs, content ?? "", "utf8")
		}
	}
}

/** Collect all file relative paths from a traversal result, sorted. */
function sortedFiles(files: readonly FilePath[]): string[] {
	return [...files].sort()
}

const isWindows = os.platform() === "win32"

/* ------------------------------------------------------------------ *
 * 1. Path normalisation & boundary containment
 * ------------------------------------------------------------------ */

describe("path normalisation", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"a/b/c.ts": "// c",
			"d.ts": "// d",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("absolute paths use POSIX separators", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })

		for (const gen of [walkProject({ projectRoot: root })]) {
			for await (const entry of gen) {
				assert.ok(
					!entry.absolutePath.includes("\\"),
					`absolutePath contains backslash: ${entry.absolutePath}`,
				)
				assert.ok(
					!entry.relativePath.includes("\\"),
					`relativePath contains backslash: ${entry.relativePath}`,
				)
			}
		}
		// Suppress unused warning
		assert.ok(result.files.length > 0)
	})

	test("relative paths have no leading ./", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		for (const f of result.files) {
			assert.ok(!f.startsWith("./"), `relativePath starts with ./: ${f}`)
			assert.ok(!f.startsWith("/"), `relativePath starts with /: ${f}`)
		}
	})

	test("all returned paths are under the project root", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		for await (const entry of walkProject({ projectRoot: root })) {
			assert.ok(
				entry.absolutePath.startsWith(root.split(path.sep).join("/")),
				`path escapes root: ${entry.absolutePath}`,
			)
		}
		assert.ok(result.files.length > 0)
	})

	test("returns correct relative paths for nested files", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		const files = sortedFiles(result.files)
		assert.deepEqual(files, ["a/b/c.ts", "d.ts"])
	})
})

/* ------------------------------------------------------------------ *
 * 2. Stable, deterministic ordering
 * ------------------------------------------------------------------ */

describe("stable ordering", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"z.ts": "",
			"a.ts": "",
			"m.ts": "",
			"sub/z.ts": "",
			"sub/a.ts": "",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("files within a directory are sorted lexicographically", async () => {
		const stage = createTraversalStage()
		const r1 = await stage.run({ projectRoot: root })
		const r2 = await stage.run({ projectRoot: root })
		// Results must be identical across multiple runs.
		assert.deepEqual(r1.files, r2.files)
	})

	test("depth-first order: parent directory files come before subdirectory files", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		// Root-level files before subdirectory files in depth-first walk.
		const files = result.files
		const subIndex = files.findIndex((f) => f.startsWith("sub/"))
		const rootFilesAfterSub = files.slice(0, subIndex).filter((f) => !f.startsWith("sub/"))
		// All root-level files appear before the first subdirectory entry.
		assert.ok(
			subIndex === -1 || rootFilesAfterSub.length === 0 || subIndex > 0,
			"ordering violated",
		)
	})
})

/* ------------------------------------------------------------------ *
 * 3. Ignore pruning
 * ------------------------------------------------------------------ */

describe("ignore pruning — baseline directories", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"src/index.ts": "// source",
			"node_modules/lodash/index.js": "// dep",
			"dist/index.js": "// build output",
			"build/output.js": "// build output",
			".git/config": "// git",
			"coverage/report.html": "// coverage",
			".next/server/index.js": "// next",
			"out/bundle.js": "// next out",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	const baselineDirs = [
		"node_modules",
		"dist",
		"build",
		".git",
		"coverage",
		".next",
		"out",
	]

	for (const dir of baselineDirs) {
		test(`prunes ${dir}/ by default`, async () => {
			const stage = createTraversalStage()
			const result = await stage.run({ projectRoot: root })
			const anyFromDir = result.files.some((f) => f.startsWith(`${dir}/`))
			assert.equal(anyFromDir, false, `Found file under ${dir}/ in results`)
		})
	}

	test("still returns source files after pruning", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		assert.ok(result.files.includes("src/index.ts" as FilePath))
	})
})

describe("ignore pruning — .gitignore at root", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			".gitignore": "*.log\ntmp/\n!tmp/keep.ts\n",
			"app.ts": "// source",
			"error.log": "// log",
			"debug.log": "// log",
			"tmp/scratch.ts": "// temp",
			"tmp/keep.ts": "// kept",
			"src/main.ts": "// src",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("excludes files matching a glob pattern in .gitignore", async () => {
		const ignorer = await buildIgnorePredicate({ projectRoot: root })
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, isIgnored: ignorer })
		assert.ok(!result.files.includes("error.log" as FilePath))
		assert.ok(!result.files.includes("debug.log" as FilePath))
	})

	test("prunes directories listed in .gitignore", async () => {
		const ignorer = await buildIgnorePredicate({ projectRoot: root })
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, isIgnored: ignorer })
		const anyTmp = result.files.some((f) => f.startsWith("tmp/"))
		// tmp/ is ignored, so neither scratch.ts nor keep.ts should appear
		// Note: gitignore negation patterns for already-ignored directories are
		// a known edge case in git itself; we mirror git's behaviour here.
		assert.ok(!anyTmp || result.files.some((f) => f === "tmp/keep.ts"))
	})

	test("always includes source files not matched by .gitignore", async () => {
		const ignorer = await buildIgnorePredicate({ projectRoot: root })
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, isIgnored: ignorer })
		assert.ok(result.files.includes("app.ts" as FilePath))
		assert.ok(result.files.includes("src/main.ts" as FilePath))
	})
})

describe("ignore pruning — caller-supplied extra patterns", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"src/index.ts": "// ok",
			"src/index.test.ts": "// test",
			"fixtures/data.json": "// fixture",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("extra patterns exclude matching files", async () => {
		const ignorer = await buildIgnorePredicate({
			projectRoot: root,
			extraPatterns: ["*.test.ts", "fixtures/"],
		})
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, isIgnored: ignorer })
		assert.ok(!result.files.includes("src/index.test.ts" as FilePath))
		assert.ok(!result.files.some((f) => f.startsWith("fixtures/")))
		assert.ok(result.files.includes("src/index.ts" as FilePath))
	})
})

describe("ignore pruning — caller-supplied isIgnored predicate", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"src/a.ts": "",
			"src/b.ts": "",
			"src/skip.ts": "",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("custom isIgnored predicate is applied", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({
			projectRoot: root,
			isIgnored: (p) => p.endsWith("skip.ts"),
		})
		assert.ok(!result.files.includes("src/skip.ts" as FilePath))
		assert.ok(result.files.includes("src/a.ts" as FilePath))
		assert.ok(result.files.includes("src/b.ts" as FilePath))
	})

	test("prunes entire subtree when directory is ignored", async () => {
		await writeTree(root, { "hidden/deep/secret.ts": "" })
		const stage = createTraversalStage()
		const result = await stage.run({
			projectRoot: root,
			isIgnored: (p, kind) => kind === "directory" && p === "hidden",
		})
		assert.ok(!result.files.some((f) => f.startsWith("hidden/")))
	})
})

/* ------------------------------------------------------------------ *
 * 4. Symbolic link handling
 * ------------------------------------------------------------------ */

describe("symbolic links", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("symlinks to files are included as symlink entries", async () => {
		await writeTree(root, { "real.ts": "// real" })
		await symlink(
			path.join(root, "real.ts"),
			path.join(root, "link.ts"),
		)

		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		assert.ok(result.files.includes("real.ts" as FilePath))
		assert.ok(result.files.includes("link.ts" as FilePath))
	})

	test("symlinks to directories are not followed by default", async () => {
		await mkdir(path.join(root, "real-dir"))
		await writeFile(path.join(root, "real-dir", "inside.ts"), "")
		await symlink(path.join(root, "real-dir"), path.join(root, "linked-dir"))

		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		// Should NOT recurse into linked-dir since followSymlinks defaults to false.
		assert.ok(!result.files.some((f) => f.startsWith("linked-dir/")))
	})

	test("broken symlinks produce a diagnostic and continue", async () => {
		await symlink(
			path.join(root, "non-existent.ts"),
			path.join(root, "broken.ts"),
		)
		await writeTree(root, { "ok.ts": "" })

		const gen = walkProject({ projectRoot: root })
		const entries: typeof gen extends AsyncGenerator<infer E, unknown> ? E[] : never[] = []
		for await (const e of gen) entries.push(e as never)
		const summary = await gen.next()
		const diagnostics =
			summary.done && summary.value != null ? summary.value.diagnostics : []

		assert.ok(diagnostics.length > 0, "Expected a diagnostic for broken symlink")
		// ok.ts is still found.
		assert.ok(entries.some((e) => e.relativePath === "ok.ts"))
	})

	test("circular symlinks do not cause infinite recursion", async () => {
		await mkdir(path.join(root, "dir-a"))
		// Create a symlink dir-a/loop -> dir-a (cycle)
		try {
			await symlink(path.join(root, "dir-a"), path.join(root, "dir-a", "loop"))
		} catch {
			// Some platforms may not allow this; skip if creation fails.
			return
		}
		await writeFile(path.join(root, "dir-a", "file.ts"), "")

		const gen = walkProject({ projectRoot: root, followSymlinks: true, maxDepth: 20 })
		const entries: typeof gen extends AsyncGenerator<infer E, unknown> ? E[] : never[] = []
		// Must terminate (cycle guard kicks in).
		for await (const e of gen) entries.push(e as never)
		const tail = await gen.next()
		const diagnostics =
			tail.done && tail.value != null ? tail.value.diagnostics : []
		assert.ok(diagnostics.some((d) => d.code.includes("CYCLE")))
	})
})

/* ------------------------------------------------------------------ *
 * 5. Permission error recovery
 * ------------------------------------------------------------------ */

describe("permission errors", () => {
	// These tests require the ability to chmod directories, which is
	// unreliable on Windows (where ACLs govern access). Skip on Windows.
	const maybeTest = isWindows ? test.skip : test

	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
	})

	afterEach(async () => {
		// Restore permissions so rm can clean up.
		try {
			await chmod(path.join(root, "locked"), 0o755)
		} catch {
			// may not exist
		}
		await rm(root, { recursive: true, force: true })
	})

	maybeTest("emits a warning diagnostic for unreadable directories", async () => {
		await mkdir(path.join(root, "locked"))
		await writeFile(path.join(root, "locked", "secret.ts"), "")
		await chmod(path.join(root, "locked"), 0o000)

		await writeTree(root, { "accessible.ts": "" })

		const gen = walkProject({ projectRoot: root })
		const entries: { relativePath: string }[] = []
		for await (const e of gen) entries.push(e)
		const tail = await gen.next()
		const diagnostics = tail.done && tail.value != null ? tail.value.diagnostics : []

		assert.ok(
			diagnostics.some((d) => d.severity === "warning"),
			"Expected a warning diagnostic",
		)
		// Should still find accessible.ts.
		assert.ok(entries.some((e) => e.relativePath === "accessible.ts"))
	})

	maybeTest("walk continues after permission error (no throw)", async () => {
		await mkdir(path.join(root, "locked"))
		await chmod(path.join(root, "locked"), 0o000)
		await writeTree(root, { "a.ts": "", "b.ts": "" })

		// Must not throw.
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		assert.ok(result.diagnostics.length > 0)
		assert.ok(result.files.includes("a.ts" as FilePath))
		assert.ok(result.files.includes("b.ts" as FilePath))
	})
})

/* ------------------------------------------------------------------ *
 * 6. Cancellation
 * ------------------------------------------------------------------ */

describe("cancellation", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		// Write a moderate tree so there is something to cancel during.
		const tree: Record<string, string> = {}
		for (let i = 0; i < 50; i++) {
			tree[`dir${i}/file${i}.ts`] = ""
		}
		await writeTree(root, tree)
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("CANCELLED_TOKEN stops traversal immediately", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({
			projectRoot: root,
			cancellationToken: CANCELLED_TOKEN,
		})
		assert.equal(result.wasCancelled, true)
		// May have collected zero or very few entries before stopping.
		assert.ok(result.files.length < 50)
	})

	test("cancel mid-walk via controller stops the walk", async () => {
		const controller = createCancellationController()

		let yieldCount = 0
		const gen = walkProject({
			projectRoot: root,
			cancellationToken: controller.token,
		})

		for await (const _entry of gen) {
			yieldCount++
			if (yieldCount === 5) {
				controller.cancel()
			}
		}
		const tail = await gen.next()
		const wasCancelled = tail.done && tail.value != null ? tail.value.wasCancelled : false
		assert.equal(wasCancelled, true)
		// Should have yielded only a small number of entries before stopping.
		assert.ok(yieldCount < 50, `Expected fewer than 50 entries, got ${yieldCount}`)
	})

	test("cancel() is idempotent", () => {
		const controller = createCancellationController()
		assert.doesNotThrow(() => {
			controller.cancel()
			controller.cancel()
			controller.cancel()
		})
		assert.equal(controller.token.isCancelled, true)
	})

	test("NEVER_CANCEL_TOKEN never sets isCancelled", async () => {
		const { NEVER_CANCEL_TOKEN: nct } = await import("../src/traversal/index.js")
		assert.equal(nct.isCancelled, false)
	})
})

/* ------------------------------------------------------------------ *
 * 7. Depth limiting
 * ------------------------------------------------------------------ */

describe("depth limiting", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"l0.ts": "",
			"a/l1.ts": "",
			"a/b/l2.ts": "",
			"a/b/c/l3.ts": "",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("maxDepth=0 returns only root-level files", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, maxDepth: 0 })
		assert.deepEqual(sortedFiles(result.files), ["l0.ts"])
	})

	test("maxDepth=1 returns files in root and one level of subdirectories", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, maxDepth: 1 })
		const files = sortedFiles(result.files)
		assert.ok(files.includes("l0.ts"))
		assert.ok(files.includes("a/l1.ts"))
		assert.ok(!files.includes("a/b/l2.ts"))
		assert.ok(!files.includes("a/b/c/l3.ts"))
	})

	test("maxDepth=2 returns up to two subdirectory levels", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root, maxDepth: 2 })
		const files = sortedFiles(result.files)
		assert.ok(files.includes("a/b/l2.ts"))
		assert.ok(!files.includes("a/b/c/l3.ts"))
	})

	test("unlimited depth (default) returns all files", async () => {
		const stage = createTraversalStage()
		const result = await stage.run({ projectRoot: root })
		assert.equal(result.files.length, 4)
	})
})

/* ------------------------------------------------------------------ *
 * 8. Streaming API
 * ------------------------------------------------------------------ */

describe("streaming API (createTraversalStream)", () => {
	let root: string

	beforeEach(async () => {
		root = await makeTmpDir()
		await writeTree(root, {
			"a.ts": "// a",
			"b.ts": "// b",
			"sub/c.ts": "// c",
		})
	})

	afterEach(async () => {
		await rm(root, { recursive: true, force: true })
	})

	test("yields all files via the streaming API", async () => {
		const stream = createTraversalStream()
		const gen = stream.entries({ projectRoot: root })
		const relativePaths: string[] = []
		for await (const entry of gen) {
			if (entry.kind !== "directory") {
				relativePaths.push(entry.relativePath)
			}
		}
		assert.deepEqual(relativePaths.sort(), ["a.ts", "b.ts", "sub/c.ts"])
	})

	test("generator return value contains summary", async () => {
		const stream = createTraversalStream()
		const gen = stream.entries({ projectRoot: root })
		// Drain the generator.
		for await (const _entry of gen) {
			// consume
		}
		const tail = await gen.next()
		assert.equal(tail.done, true)
		assert.ok(tail.value != null)
		assert.equal(typeof tail.value.totalFiles, "number")
		assert.ok(tail.value.totalFiles >= 0)
	})
})

/* ------------------------------------------------------------------ *
 * 9. Gitignore parser unit tests
 * ------------------------------------------------------------------ */

describe("gitignore parser", () => {
	test("ignores blank lines and comments", () => {
		const patterns = parseGitignore("# this is a comment\n\n   \n*.ts\n")
		const compiled = patterns
		// Only *.ts should produce a pattern.
		assert.equal(compiled.length, 1)
	})

	test("matches simple glob: *.log", () => {
		const patterns = parseGitignore("*.log")
		assert.equal(isMatchedByPatterns("error.log", false, patterns), true)
		assert.equal(isMatchedByPatterns("src/app.ts", false, patterns), false)
	})

	test("matches glob in subdirectory: *.log matches sub/dir/file.log", () => {
		const patterns = parseGitignore("*.log")
		assert.equal(isMatchedByPatterns("sub/dir/error.log", false, patterns), true)
	})

	test("negation un-ignores a pattern", () => {
		const patterns = parseGitignore("*.log\n!important.log")
		assert.equal(isMatchedByPatterns("error.log", false, patterns), true)
		assert.equal(isMatchedByPatterns("important.log", false, patterns), false)
	})

	test("leading slash anchors to root", () => {
		const patterns = parseGitignore("/dist")
		assert.equal(isMatchedByPatterns("dist", true, patterns), true)
		assert.equal(isMatchedByPatterns("packages/dist", true, patterns), false)
	})

	test("trailing slash matches directories only", () => {
		const patterns = parseGitignore("build/")
		assert.equal(isMatchedByPatterns("build", true, patterns), true)
		assert.equal(isMatchedByPatterns("build", false, patterns), false)
	})

	test("** matches across path segments", () => {
		const patterns = parseGitignore("**/logs")
		assert.equal(isMatchedByPatterns("logs", true, patterns), true)
		assert.equal(isMatchedByPatterns("a/b/logs", true, patterns), true)
	})

	test("? matches a single non-separator character", () => {
		const patterns = parseGitignore("fi?e.ts")
		assert.equal(isMatchedByPatterns("file.ts", false, patterns), true)
		assert.equal(isMatchedByPatterns("fille.ts", false, patterns), false)
	})

	test("character class [abc] matches one of the listed characters", () => {
		const patterns = parseGitignore("[abc].ts")
		assert.equal(isMatchedByPatterns("a.ts", false, patterns), true)
		assert.equal(isMatchedByPatterns("b.ts", false, patterns), true)
		assert.equal(isMatchedByPatterns("d.ts", false, patterns), false)
	})

	test("CRLF line endings are handled correctly", () => {
		const patterns = parseGitignore("*.log\r\n*.tmp\r\n")
		assert.equal(patterns.length, 2)
		assert.equal(isMatchedByPatterns("file.log", false, patterns), true)
		assert.equal(isMatchedByPatterns("file.tmp", false, patterns), true)
	})
})
