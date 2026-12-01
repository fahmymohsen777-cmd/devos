/**
 * @devos/scanner — Public surface
 *
 * The single entry point for the DevOS Scanner package. Consumers depend on
 * this module (and the documented subpath exports), never on stage internals.
 *
 * Authoritative design: docs/scanner-architecture.md
 */

/* Core contracts and orchestrator */
export * from "./types.js"
export * from "./constants.js"
export * from "./scanner.js"

/* Pipeline stages, exposed as namespaces to keep boundaries explicit */
export * as traversal from "./traversal/index.js"
export * as ignore from "./ignore/index.js"
export * as classify from "./classify/index.js"
export * as detect from "./detect/index.js"
export * as hash from "./hash/index.js"
export * as git from "./git/index.js"
export * as cache from "./cache/index.js"
export * as metadata from "./metadata/index.js"
export * as graph from "./graph/index.js"
export * as ast from "./ast/index.js"
export * as utils from "./utils/index.js"
