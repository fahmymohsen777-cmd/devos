import assert from "node:assert/strict"
import { test } from "node:test"

import { createAstParser } from "../src/ast/index.js"
import { prepareTreeSitterTree } from "../src/ast/tree-sitter.js"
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
	assert.ok(specifiers.some((s) => s.startsWith("internal:") && s.endsWith("sibling")))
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
