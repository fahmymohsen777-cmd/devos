import assert from "node:assert/strict"
import { test } from "node:test"

import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

import { createAstParser } from "../src/ast/index.js"
import {
	getTreeSitterTree,
	prepareTreeSitterTree,
	releaseTreeSitterTree,
} from "../src/ast/tree-sitter.js"
import { resolvePythonGoImportEdges } from "../src/graph/import-graph.js"
import type { ImportEdge } from "../src/types.js"
import { createExportGraphBuilder } from "../src/graph/export-graph.js"
import { createImportGraphBuilder } from "../src/graph/import-graph.js"
import { createSymbolExtractor } from "../src/graph/symbols.js"
import type { FilePath, LanguageId } from "../src/types.js"

const parser = createAstParser()
const symbols = createSymbolExtractor()
const imports = createImportGraphBuilder()
const exportsBuilder = createExportGraphBuilder()

async function preparedTree(source: string, language: string) {
	const tree = parser.parse(source, language as LanguageId)
	await prepareTreeSitterTree(tree)
	return tree
}

const PYTHON = `"""Module docstring.
def phantom():
    pass
"""
import os
import pkg.sub as ps
from collections import OrderedDict
from .sibling import helper


def real_fn():
    return helper


class Widget:
    def render(self):
        return "x"
`

test("python symbols come from the grammar: docstring code is not a symbol", async () => {
	const tree = await preparedTree(PYTHON, "python")
	const found = symbols.extract("src/app.py" as FilePath, tree)
	const names = found.map((s) => `${s.name}:${s.kind}`)
	assert.ok(names.includes("real_fn:function"))
	assert.ok(names.includes("Widget:class"))
	assert.ok(names.includes("render:function"))
	assert.ok(!names.some((n) => n.startsWith("phantom")), "docstring def must not be extracted")
})

test("python imports are edges even without quotes (invisible to the old patterns)", async () => {
	const tree = await preparedTree(PYTHON, "python")
	const edges = imports.build("src/app.py" as FilePath, tree)
	const specifiers = edges.map((e) =>
		e.to.kind === "external" ? e.to.specifier : `internal:${e.to.path}`,
	)
	assert.ok(specifiers.includes("os"))
	assert.ok(specifiers.includes("pkg.sub"))
	assert.ok(specifiers.includes("collections"))
	// Relative imports stay verbatim dotted specifiers at this stage;
	// resolvePythonGoImportEdges internalizes them (tested below). In
	// v1.2.0 they were mangled into a bogus internal path "src/.sibling".
	assert.ok(specifiers.includes(".sibling"))
})

test("python exports are the top-level functions and classes only", async () => {
	const tree = await preparedTree(PYTHON, "python")
	const found = exportsBuilder.build("src/app.py" as FilePath, tree)
	const names = found.map((e) => e.name)
	assert.deepEqual(new Set(names), new Set(["real_fn", "Widget"]))
})

const GO = `package main

import (
	"fmt"
	"github.com/acme/lib"
)

func main() {}
func Exported() {}
func helper() {}

type Server struct{}
type config struct{}

func (s *Server) Start() {}
func (s *Server) stop() {}
`

test("go symbols cover functions, methods and types", async () => {
	const tree = await preparedTree(GO, "go")
	const found = symbols.extract("main.go" as FilePath, tree)
	const names = found.map((s) => `${s.name}:${s.kind}`)
	for (const expected of [
		"main:function",
		"Exported:function",
		"helper:function",
		"Server:type",
		"config:type",
		"Start:function",
		"stop:function",
	]) {
		assert.ok(names.includes(expected), `missing ${expected}`)
	}
})

test("go imports strip quotes and stay external", async () => {
	const tree = await preparedTree(GO, "go")
	const edges = imports.build("main.go" as FilePath, tree)
	const specifiers = edges.map((e) => (e.to.kind === "external" ? e.to.specifier : "internal"))
	assert.ok(specifiers.includes("fmt"))
	assert.ok(specifiers.includes("github.com/acme/lib"))
})

test("go exports follow the capitalization rule", async () => {
	const tree = await preparedTree(GO, "go")
	const found = exportsBuilder.build("main.go" as FilePath, tree)
	const names = found.map((e) => e.name)
	assert.deepEqual(new Set(names), new Set(["Exported", "Server", "Start"]))
})

const edge = (from: string, specifier: string): ImportEdge =>
	({
		from,
		to: { kind: "external", specifier },
		provenance: { file: from, stage: "graph" },
	}) as ImportEdge

test("python resolver internalizes relative and absolute imports that land on scanned files", () => {
	const fileSet = new Set(["src/app.py", "src/sibling.py", "pkg/utils.py", "main.py"])
	const resolved = resolvePythonGoImportEdges(
		[
			edge("src/app.py", ".sibling"),
			edge("main.py", "pkg.utils"),
			edge("src/app.py", "os"),
			edge("src/app.py", "..outside"),
		],
		fileSet,
		"/nonexistent-root",
	)
	const bySpecifier = new Map(
		resolved.map((e) => [
			e.to.kind === "external" ? e.to.specifier : "internal",
			e.to.kind === "internal" ? e.to.path : e.to.specifier,
		]),
	)
	assert.equal(bySpecifier.get("internal"), "pkg/utils.py") // last internal wins in this map; check individually below
	const internalPaths = resolved
		.filter((e) => e.to.kind === "internal")
		.map((e) => (e.to.kind === "internal" ? e.to.path : ""))
	assert.ok(internalPaths.includes("src/sibling.py"))
	assert.ok(internalPaths.includes("pkg/utils.py"))
	assert.ok(
		resolved.some((e) => e.to.kind === "external" && e.to.specifier === "os"),
		"stdlib stays external",
	)
})

test("go resolver internalizes module-internal packages via go.mod", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "devos-go-"))
	await writeFile(path.join(root, "go.mod"), "module example.com/app\n\ngo 1.22\n", "utf8")
	const fileSet = new Set(["main.go", "util/util.go"])
	const resolved = resolvePythonGoImportEdges(
		[edge("main.go", "example.com/app/util"), edge("main.go", "fmt")],
		fileSet,
		root,
	)
	assert.equal(resolved[0]?.to.kind, "internal")
	if (resolved[0]?.to.kind === "internal") assert.equal(resolved[0].to.path, "util/util.go")
	assert.equal(resolved[1]?.to.kind, "external")
})

test("tree-sitter lifecycle: release frees the parse and re-prepare restores it", async () => {
	const tree = await preparedTree(PYTHON, "python")
	assert.notEqual(getTreeSitterTree(tree), undefined)
	releaseTreeSitterTree(tree)
	assert.equal(getTreeSitterTree(tree), undefined)
	await prepareTreeSitterTree(tree)
	assert.notEqual(getTreeSitterTree(tree), undefined)
	const names = symbols.extract("src/app.py" as FilePath, tree).map((s) => s.name)
	assert.ok(names.includes("real_fn"))
	releaseTreeSitterTree(tree)
})

test("python resolver tries the src/ layout base for absolute imports", () => {
	const fileSet = new Set(["src/main.py", "src/pkg/core.py"])
	const resolved = resolvePythonGoImportEdges(
		[edge("src/main.py", "pkg.core")],
		fileSet,
		"/nonexistent-root",
	)
	assert.equal(resolved[0]?.to.kind, "internal")
	if (resolved[0]?.to.kind === "internal") {
		assert.equal(resolved[0].to.path, "src/pkg/core.py")
	}
})

test("go resolver prefers a package file over a *_test.go file", async () => {
	const root = await mkdtemp(path.join(tmpdir(), "devos-go2-"))
	await writeFile(path.join(root, "go.mod"), "module example.com/app\n", "utf8")
	const withReal = resolvePythonGoImportEdges(
		[edge("main.go", "example.com/app/util")],
		new Set(["main.go", "util/a_test.go", "util/util.go"]),
		root,
	)
	assert.equal(withReal[0]?.to.kind, "internal")
	if (withReal[0]?.to.kind === "internal") assert.equal(withReal[0].to.path, "util/util.go")
	const onlyTest = resolvePythonGoImportEdges(
		[edge("main.go", "example.com/app/util")],
		new Set(["main.go", "util/a_test.go"]),
		root,
	)
	assert.equal(onlyTest[0]?.to.kind, "internal")
	if (onlyTest[0]?.to.kind === "internal") {
		assert.equal(onlyTest[0].to.path, "util/a_test.go")
	}
})
