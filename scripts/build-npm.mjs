// Bundle the CLI into a single file for npm publishing. Workspace packages
// and npm dependencies are inlined, except `typescript`: the compiler does
// dynamic require() of Node builtins, which an ESM bundle cannot serve, so
// it ships as the one real dependency of the published package.
import { build } from "esbuild"
import { chmodSync } from "node:fs"

await build({
	entryPoints: ["apps/cli/dist/index.js"],
	bundle: true,
	platform: "node",
	format: "esm",
	target: "node20",
	outfile: "npm/dist/devos.mjs",
	external: ["typescript"],
})
chmodSync("npm/dist/devos.mjs", 0o755)
console.log("npm bundle written: npm/dist/devos.mjs")
