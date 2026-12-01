import assert from "node:assert/strict"
import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { test } from "node:test"

import { Scanner } from "../src/scanner.js"

async function scanDeps(files: Record<string, string>) {
	const dir = await mkdtemp(path.join(tmpdir(), "devos-deps-"))
	for (const [name, content] of Object.entries(files)) {
		await writeFile(path.join(dir, name), content, "utf8")
	}
	const result = await new Scanner({}).scan(dir)
	return result.dependencyGraph.dependencies.map((d) => `${d.name}|${d.kind}`).sort()
}

test("dependency discovery reads requirements.txt, skipping options and URLs", async () => {
	const deps = await scanDeps({
		"requirements.txt":
			"# comment\nrequests>=2.31\nflask[async]>=3.0 ; python_version >= \"3.9\"\n-r other.txt\ngit+https://example.com/lib.git\nuvicorn\n",
	})
	assert.deepEqual(deps, ["flask|runtime", "requests|runtime", "uvicorn|runtime"])
})

test("dependency discovery reads pyproject.toml project and optional dependencies", async () => {
	const deps = await scanDeps({
		"pyproject.toml":
			'[project]\nname = "demo"\ndependencies = [\n  "numpy>=1.26",\n  "pydantic[email]",\n]\n\n[project.optional-dependencies]\ntest = ["pytest>=8"]\n',
	})
	assert.deepEqual(deps, ["numpy|runtime", "pydantic|runtime", "pytest|optional"])
})

test("dependency discovery reads go.mod require blocks and single lines", async () => {
	const deps = await scanDeps({
		"go.mod":
			"module example.com/demo\n\ngo 1.22\n\nrequire github.com/gin-gonic/gin v1.9.1\n\nrequire (\n\tgithub.com/lib/pq v1.10.9 // indirect\n\tgolang.org/x/text v0.14.0\n)\n",
	})
	assert.deepEqual(deps, [
		"github.com/gin-gonic/gin|runtime",
		"github.com/lib/pq|runtime",
		"golang.org/x/text|runtime",
	])
})

test("dependency discovery still reads package.json alongside the new manifests", async () => {
	const deps = await scanDeps({
		"package.json": JSON.stringify({ dependencies: { react: "^19" } }),
		"requirements.txt": "requests\n",
	})
	assert.deepEqual(deps, ["react|runtime", "requests|runtime"])
})
