/**
 * @devos/scanner — Detection stage (pipeline stage 3)
 *
 * Evidence-based, deterministic detection of language, project type, framework,
 * and package manager. Every detector reports only what it can establish from
 * mechanical signals — never a probabilistic or AI-derived guess.
 *
 * SCAFFOLDING ONLY: contracts declared, no logic implemented.
 */

export * from "./language.js"
export * from "./project-type.js"
export * from "./framework.js"
export * from "./package-manager.js"
