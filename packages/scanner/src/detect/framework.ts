/**
 * @devos/scanner — Framework detection
 *
 * Identifies frameworks in use from declared, mechanical signals (dependencies
 * named in manifests). Records only what can be deterministically confirmed,
 * each with its evidence (the dependency record it came from).
 */

import type { DependencyRecord, FrameworkFact } from "../types.js"

export interface FrameworkDetector {
	/** Detect frameworks from declared dependencies and markers. */
	detect(dependencies: readonly DependencyRecord[]): readonly FrameworkFact[]
}

const BY_DEPENDENCY: Readonly<Record<string, string>> = {
	"react": "React", "react-dom": "React", "next": "Next.js", "vue": "Vue",
	"nuxt": "Nuxt", "@angular/core": "Angular", "svelte": "Svelte",
	"@sveltejs/kit": "SvelteKit", "express": "Express", "@nestjs/core": "NestJS",
	"fastify": "Fastify", "koa": "Koa", "@hapi/hapi": "Hapi",
	"vite": "Vite", "vitest": "Vitest", "jest": "Jest", "mocha": "Mocha",
	"commander": "Commander", "yargs": "yargs", "electron": "Electron",
	"@tauri-apps/api": "Tauri", "astro": "Astro", "gatsby": "Gatsby",
	"remix": "Remix", "@remix-run/node": "Remix", "ember-source": "Ember",
	"backbone": "Backbone", "jquery": "jQuery", "tailwindcss": "Tailwind CSS",
	"prisma": "Prisma", "@prisma/client": "Prisma", "typeorm": "TypeORM",
	"mongoose": "Mongoose", "sequelize": "Sequelize", "drizzle-orm": "Drizzle",
	"graphql": "GraphQL", "@apollo/server": "Apollo GraphQL",
	"socket.io": "Socket.IO", "three": "Three.js",
}

/** Factory for the framework detector. */
export function createFrameworkDetector(): FrameworkDetector {
	return {
		detect(dependencies: readonly DependencyRecord[]): readonly FrameworkFact[] {
			const seen = new Set<string>()
			const facts: FrameworkFact[] = []
			for (const dep of dependencies) {
				const name = BY_DEPENDENCY[dep.name.toLowerCase()]
				if (name === undefined || seen.has(name)) continue
				seen.add(name)
				facts.push({ name, evidence: dep.provenance })
			}
			return facts.sort((a, b) => a.name.localeCompare(b.name))
		},
	}
}
