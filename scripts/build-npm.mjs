// Bundle the CLI into a single self-contained file for npm publishing.
// All workspace packages and npm dependencies are inlined, so the published
// `devos-os` package installs with zero dependency resolution.
import { build } from "esbuild"
import { chmodSync } from "node:fs"

await build({
	entryPoints: ["apps/cli/dist/index.js"],
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node20",
	outfile: "npm/dist/devos.mjs",
})
chmodSync("npm/dist/devos.mjs", 0o755)
console.log("npm bundle written: npm/dist/devos.mjs")
