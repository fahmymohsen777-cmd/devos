// Example DevOS plugin — plain ESM, no build step.
// The module default-exports a Plugin: manifest + activate + deactivate.
export default {
	manifest: {
		name: "hello-plugin",
		version: "1.0.0",
		description: "Example DevOS plugin: logs a greeting on activation.",
		capabilities: ["greet:log"],
		permissions: [],
	},
	async activate(context) {
		context.log("hello-plugin activated — hello from the plugin system!")
		return { ok: true, value: undefined }
	},
	async deactivate() {
		return { ok: true, value: undefined }
	},
}
