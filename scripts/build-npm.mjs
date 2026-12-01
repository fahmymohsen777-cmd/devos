// Bundle the CLI into a single file for npm publishing. Workspace packages
// and npm dependencies are inlined, except `typescript` (the compiler does
// dynamic require() of Node builtins, which an ESM bundle cannot serve)
// and `web-tree-sitter` (its runtime locates its own .wasm by module
// path). Both ship as real dependencies of the published package, as do
// the tree-sitter grammar packages, whose .wasm files the scanner finds
// through Node module resolution at runtime.
import { build } from "esbuild"
import { chmodSync } from "node:fs"

await build({
	entryPoints: ["apps/cli/dist/index.js"],
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node20",
	outfile: "npm/dist/devos.mjs",
	external: ["typescript", "web-tree-sitter"],
})
chmodSync("npm/dist/devos.mjs", 0o755)
console.log("npm bundle written: npm/dist/devos.mjs")
