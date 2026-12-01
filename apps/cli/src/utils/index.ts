/**
 * Public surface of the CLI utility layer.
 *
 * Commands depend on these presentation and infrastructure helpers, never on
 * each other's internals. Keeping them behind one barrel makes the utilities
 * easy to evolve without touching command code.
 */

export * from "./colors.js"
export * from "./errors.js"
export * from "./format.js"
export * from "./logger.js"
export * from "./spinner.js"
