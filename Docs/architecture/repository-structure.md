# Repository Structure

**Version 1.0**

> This document designs the complete repository structure of DevOS — an enterprise-grade, future-proof monorepo built on Clean Architecture, Domain-Driven Design, and modern TypeScript monorepo practice. It defines the responsibility of every directory, the boundaries between packages, the naming conventions, and the dependency rules that keep the codebase faithful to the architecture. It contains no code and no implementation — it defines *where things live, what each part owns, and how the parts may depend on one another*, conceptually and structurally.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, `PROVIDER_SDK_SPECIFICATION.md`, `PLUGIN_SYSTEM_SPECIFICATION.md`, `TESTING_STRATEGY.md`, `DEPLOYMENT_SPECIFICATION.md`, and `ROADMAP.md`. The package boundaries here are the physical expression of the Domain Model's objects, the module contracts of `API_CONTRACTS.md`, and the layering of `SYSTEM_DESIGN.md`. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles, this document contains no code, no configuration files, and no implementation — structure, boundaries, and rules only.

---

## Executive Summary

The way a codebase is organized is not a clerical matter; it is architecture made physical. A repository whose structure mirrors its architecture makes the right things easy and the wrong things hard — dependencies flow in one direction, responsibilities have one home, and the boundaries a developer sees on disk are the same boundaries the architecture promises. A repository whose structure fights its architecture invites exactly the entanglement, hidden coupling, and erosion of guarantees that the specifications exist to prevent. For a platform meant to last a decade, the repository structure is therefore a first-class design artifact, chosen as deliberately as any contract.

DevOS is organized as a **single monorepo** containing many small, focused, independently reasoned packages, one application surface, and the supporting documentation, scripts, tests, and examples around them. The monorepo gives DevOS atomic changes across contract and consumer, a single source of truth for every boundary, and coherent versioning of a system whose parts must evolve together — while the strict package boundaries within it preserve the loose coupling, single ownership, and dependency discipline that `API_CONTRACTS.md` and `SYSTEM_DESIGN.md` require. The result is one repository that behaves like a well-contracted collection of modules, not a tangled ball of code.

The structure is governed by three ideas working together. **Clean Architecture** dictates that dependencies point inward, toward the domain, and never outward toward mechanism. **Domain-Driven Design** dictates that the code is organized around the Domain Model's ubiquitous language, with each bounded context owning its concepts. **Modern TypeScript monorepo practice** dictates that each package is an explicit, independently buildable unit with a declared public surface and declared dependencies. This document defines the top-level layout, the responsibility of every directory, the layered package taxonomy, the naming conventions, the dependency rules, the package dependency diagram, the full repository tree, the reasoning behind the design, and the strategy for expanding it without ever compromising the architecture.

---

## Guiding Principles

Eight principles govern every structural decision in this document. They are the structural expression of the Engineering Principles.

- **Structure mirrors architecture.** The packages on disk are the modules in `SYSTEM_DESIGN.md` and the objects in `DOMAIN_MODEL.md`. If the architecture has a boundary, the repository has a boundary in the same place.
- **Dependencies point inward.** Following Clean Architecture, outer layers depend on inner layers and never the reverse. The domain depends on nothing; mechanism depends on the domain.
- **One responsibility, one home.** Every concept lives in exactly one package. There is a single, obvious place for each responsibility, and duplication across packages is a defect.
- **Depend on contracts, not implementations.** Packages depend on declared contracts and public surfaces, never on another package's internals — the structural form of the Capability Boundaries in `API_CONTRACTS.md`.
- **Boundaries are explicit.** Every package declares what it exposes and what it depends on. Nothing is shared implicitly; there are no reach-throughs and no ambient globals.
- **The core is independent.** The domain and application core know nothing of the CLI, storage mechanism, providers, or plugins. Mechanism is replaceable around a stable center, exactly as the Roadmap's Architectural Continuity requires.
- **Small, focused packages.** Each package does one cohesive thing well. Large, multi-purpose packages are split; a package that is hard to name is doing too much.
- **Consistency is a feature.** Naming, layout, and dependency rules are uniform across the whole repository, so any engineer can navigate any package by knowing the conventions once.

---

## Top-Level Layout

The repository root separates concerns into a small number of purpose-clear top-level directories. Each answers a different question about the project.

- **`apps/`** — *deployable surfaces.* The runnable entry points DevOS ships to developers. Apps compose packages into a usable product; they contain orchestration and wiring, not domain logic. In Version 1.0 the sole app is the CLI.
- **`packages/`** — *the system itself.* The libraries that make up DevOS: the domain, the contracts, the application core, and every capability module. Nearly all of DevOS's substance lives here, as many small, focused, independently reasoned packages.
- **`docs/`** — *the source of truth.* The specification set and supporting documentation. In a system that derives knowledge from documentation, docs are not an afterthought; they are authoritative, and this very document lives here.
- **`scripts/`** — *repository operations.* Conceptual home for the maintenance and workflow operations that operate on the repository itself — building, checking, and releasing — kept separate from the product so operational tooling never leaks into shipped packages.
- **`tests/`** — *cross-cutting verification.* The home for verification that spans package boundaries — integration, end-to-end, and system-level suites from `TESTING_STRATEGY.md`. Unit and module tests live with the package they verify; only cross-cutting tests live here.
- **`examples/`** — *demonstrations.* Self-contained sample projects and usage scenarios showing how DevOS is used, kept isolated from the product so examples can never become a dependency of it.

This separation means every file has an obvious home: a deployable surface is an app, a unit of the system is a package, an authoritative document is in docs, a repository operation is a script, a cross-cutting test is in tests, and a demonstration is an example. There is never ambiguity about where something belongs.

---

## The `apps/` Directory

`apps/` holds the deployable surfaces of DevOS — the things a developer actually runs. An app is a **composition root**: it wires together the packages it needs, adapts them to a delivery surface, and provides the entry point, but it holds no domain logic, no knowledge rules, no memory rules, and no security rules of its own. Everything an app does of substance, it does by composing packages. This keeps surfaces thin and swappable, and it guarantees that the intelligence of DevOS lives in reusable packages rather than being trapped in a particular front end.

- **`apps/cli/`** — The command-line application, the primary developer interface per `CLI_SPECIFICATION.md` and the CLI-first principle. It owns command parsing, developer interaction, and presentation of results, and it composes the application core and capability packages to do real work. It defines *how the developer talks to DevOS*, never *what DevOS knows or decides*.

Because apps are composition roots, adding a future surface — for instance an additional interface described in the Roadmap — means adding a sibling under `apps/` that composes the same packages, with zero change to the packages themselves. Surfaces multiply; the core does not.

---

## The `packages/` Directory

`packages/` is where DevOS lives. It is organized into **layers** that follow Clean Architecture, from the dependency-free center outward to replaceable mechanism. The layer a package belongs to determines what it is allowed to depend on (see Dependency Rules). The layers are: the **Domain Layer** (the center), the **Contracts Layer**, the **Foundation Layer** (shared primitives), the **Application Layer** (the core), the **Capability Layer** (the modules), and the **Extensibility Layer** (the provider and plugin SDKs and hosts).

### Domain Layer

- **`packages/domain/`** (`@devos/domain`) — The heart of DevOS and the physical home of `DOMAIN_MODEL.md`. It contains the entities, value objects, and ubiquitous language — Project, Repository, Knowledge Graph, Node, Relationship, Confidence, Memory, Context Pack, Provider, Route, and the rest — as pure domain concepts. **It depends on nothing.** It is the innermost circle of Clean Architecture: every other package may depend on it, and it may depend on no other package. It defines the meaning that the whole system shares.

### Contracts Layer

- **`packages/contracts/`** (`@devos/contracts`) — The physical home of `API_CONTRACTS.md`: the declared contracts between modules — their inputs, outputs, preconditions, postconditions, guarantees, and error contracts — expressed as boundaries, not implementations. Every capability package *implements* the contracts here, and every consumer *depends on* them, which is precisely how modules depend on contracts rather than each other. It depends only on the domain.

### Foundation Layer

- **`packages/kernel/`** (`@devos/kernel`) — Shared, dependency-light primitives used across the system: result and error types, identifiers, the shared vocabulary of failure classification from `API_CONTRACTS.md`, and other cross-cutting building blocks. It is deliberately tiny and stable, depends only on the domain, and holds no capability logic — it exists so common primitives are defined once rather than duplicated.

### Application Layer

- **`packages/core/`** (`@devos/core`) — The Core Engine of `SYSTEM_DESIGN.md`: the orchestrator that owns the request lifecycle (Request → Validation → Execution → Result → Verification) and the event flow across modules. It composes capabilities *through their contracts* to fulfill developer intent, and it depends only on the domain, the contracts, and the kernel — never on any capability's implementation. It is the application layer that coordinates without knowing mechanism.

### Capability Layer

Each capability package is one module from `SYSTEM_DESIGN.md` and one bounded context from DDD. Each *implements* the contracts it owns, *depends on* the contracts it consumes, and never reaches into another capability directly.

- **`packages/knowledge/`** (`@devos/knowledge`) — The Knowledge Graph: deterministic derivation of structured truth from documentation, with provenance and confidence, per `KNOWLEDGE_GRAPH_SPECIFICATION.md`.
- **`packages/memory/`** (`@devos/memory`) — Project Memory: validated, confidence-scored learned experience, subordinate to knowledge, per `PROJECT_MEMORY_SPECIFICATION.md`.
- **`packages/context/`** (`@devos/context`) — The Context Compiler and Context Assembly pipeline that produces minimal, secret-free Context Packs and the Context Score, per `AI_CONTEXT_ENGINE.md`.
- **`packages/provider-router/`** (`@devos/provider-router`) — Deterministic, policy-driven routing of requests to providers per `PROVIDER_SDK_SPECIFICATION.md`; it decides *which* provider, never how a provider works.
- **`packages/security/`** (`@devos/security`) — The Security Engine: secret isolation, validation before execution, risk analysis, and human-approval gating per `SECURITY.md`. Every dangerous path passes through here.
- **`packages/storage/`** (`@devos/storage`) — The Storage Layer: faithful, non-destructive persistence, immutable snapshots, integrity, and deterministic recovery per `DATABASE_DESIGN.md`. It persists on behalf of owning modules and is the only package that persists.
- **`packages/config/`** (`@devos/config`) — Configuration: the developer's owned settings and policies, read by other modules through its contract.
- **`packages/diagnostics/`** (`@devos/diagnostics`) — Diagnostics: developer-owned health, integrity, confidence, and performance signals per `DEPLOYMENT_SPECIFICATION.md`, containing no secrets and leaking no project content.

### Extensibility Layer

- **`packages/provider-sdk/`** (`@devos/provider-sdk`) — The Provider Abstraction Layer contract: the conceptual boundary every AI provider satisfies, per `PROVIDER_SDK_SPECIFICATION.md`. Provider integrations conform to this; the core consumes normalized intelligence through it.
- **`packages/plugin-sdk/`** (`@devos/plugin-sdk`) — The plugin contract surface and the Plugin Capability Manifest definition, per `PLUGIN_SYSTEM_SPECIFICATION.md`. Third-party extensions are written against this.
- **`packages/plugin-host/`** (`@devos/plugin-host`) — The Plugin Manager: discovery, verification, manifest evaluation, permission enforcement, isolation, and failure containment for plugins. It enforces the boundaries the plugin SDK declares.

---

## The `docs/`, `scripts/`, `tests/`, and `examples/` Directories

- **`docs/`** — The authoritative specification set and supporting documentation. In DevOS, documentation is the source from which knowledge is derived, so it is treated as a first-class, authoritative artifact rather than a courtesy. It contains the full family of specifications (Vision through Roadmap, and this document), organized so the canonical documents are easy to find and cross-reference. Documentation evolves with the system per the Roadmap's rules; drift between docs and reality is treated as a defect.
- **`scripts/`** — The conceptual home for operations performed *on* the repository — building, verifying, and releasing the monorepo — kept strictly separate from shipped product code so that repository tooling can never become a runtime dependency of a package or app. Scripts serve the developers of DevOS, not the runtime of DevOS.
- **`tests/`** — The home for verification that crosses package boundaries: the integration, end-to-end, performance, and security suites of `TESTING_STRATEGY.md` that exercise several packages together. Unit and module tests live *inside* the package they verify, close to the code; only cross-cutting verification lives here, so the layer that proves the whole system behaves is distinct from the layers that prove each part.
- **`examples/`** — Self-contained demonstration projects showing how DevOS is initialized and used. Examples consume DevOS exactly as a real developer would, are isolated from the product, and are never depended upon by any app or package — so a demonstration can never accidentally become part of the system.

---

## Naming Conventions

Uniform naming lets any engineer navigate any part of the repository by learning the rules once.

- **Package scope.** Every package is namespaced under a single organization scope — `@devos/` — so DevOS packages are always unambiguous and never collide with external ones.
- **Package names.** Package names are lowercase, hyphenated, singular where natural, and named for their *responsibility*, not their type — `@devos/knowledge`, `@devos/provider-router`, `@devos/plugin-host`. A package name matches its directory name under `packages/`.
- **Directories.** Directories are lowercase and hyphenated (`kebab-case`) throughout — `apps/`, `packages/provider-sdk/`, `docs/`. The directory structure is predictable and case-consistent across every platform.
- **Apps.** Apps are named for the surface they provide — `apps/cli/` — not for the technology behind them, so a surface can be re-implemented without being renamed.
- **Documents.** Specification documents in `docs/` follow the established family conventions; each has a clear title and a stable name so cross-references between documents remain durable.
- **Ubiquitous language.** Names everywhere — packages, directories, and concepts — use the vocabulary of `DOMAIN_MODEL.md`. The words on disk are the words in the domain, so the code speaks the same language as the specifications.
- **Boundaries in names.** Contract-bearing packages are named for the boundary they define (`contracts`, `provider-sdk`, `plugin-sdk`), making it obvious at a glance which packages are boundaries to depend on and which are implementations behind them.
- **Consistency over cleverness.** Names are descriptive and boring by design. A predictable name that states responsibility always beats a clever one that obscures it.

---

## Dependency Rules

Dependency direction is the backbone of the whole structure. These rules are enforced, not merely encouraged; a violation is an architectural defect.

- **The dependency graph is acyclic.** There are no circular dependencies between packages, ever — the structural counterpart to the Domain Model's no-ownership-cycles rule. Cycles are forbidden and detectable.
- **Dependencies point inward.** Following Clean Architecture, packages depend only toward the center. The permitted direction is: **apps → extensibility / capability → application core → contracts → domain**, with the foundation kernel available to inner and middle layers and the domain depending on nothing.
- **The domain depends on nothing.** `@devos/domain` is the innermost circle and imports no other DevOS package. Everything may depend on it; it depends on nothing.
- **Depend on contracts, not implementations.** Capability packages depend on `@devos/contracts` and on the SDK boundary packages — never on each other's internals. One capability never imports another capability directly; they meet only through contracts, exactly as `API_CONTRACTS.md` requires.
- **The core composes; it does not reach in.** `@devos/core` orchestrates capabilities through their contracts and never depends on a capability's implementation package. Swapping how a capability is built never touches the core.
- **Apps depend outward-in only.** An app may depend on the core, the contracts, and the capability and extensibility packages it composes, but no package ever depends on an app. Nothing in `packages/` knows that `apps/cli/` exists.
- **Storage is the only persistence.** Only `@devos/storage` persists state, and it does so on behalf of owning modules through its contract. No other package reads or writes persistence directly, per `DATABASE_DESIGN.md`.
- **Security is unavoidable, never depended-around.** Dangerous operations route through `@devos/security` by contract; no package may take a privileged path that bypasses it, per `SECURITY.md`.
- **Plugins and providers depend only on SDK boundaries.** Extensions depend on `@devos/plugin-sdk` or `@devos/provider-sdk` and never on internal capability packages, so foreign code reaches DevOS only through the isolated, permissioned surfaces those SDKs define.
- **Every dependency is explicit.** A package declares every DevOS package it depends on; there are no implicit, ambient, or reach-through dependencies. What a package may touch is exactly what it declares.

---

## Package Dependency Diagram

The diagram shows permitted dependency directions. All arrows point inward, toward the domain; there are no cycles. Capabilities meet only through the contracts and SDK boundaries.

```mermaid
flowchart TD
    subgraph APPS["apps/ — deployable surfaces"]
        CLI["@devos/cli"]
    end

    subgraph EXT["Extensibility Layer"]
        PSDK["@devos/provider-sdk"]
        PLSDK["@devos/plugin-sdk"]
        PLHOST["@devos/plugin-host"]
    end

    subgraph CAP["Capability Layer"]
        KNOW["@devos/knowledge"]
        MEM["@devos/memory"]
        CTX["@devos/context"]
        ROUTE["@devos/provider-router"]
        SEC["@devos/security"]
        STORE["@devos/storage"]
        CONF["@devos/config"]
        DIAG["@devos/diagnostics"]
    end

    subgraph APP["Application Layer"]
        CORE["@devos/core"]
    end

    subgraph CONTRACT["Contracts Layer"]
        CONTRACTS["@devos/contracts"]
    end

    subgraph FOUND["Foundation Layer"]
        KERNEL["@devos/kernel"]
    end

    subgraph DOM["Domain Layer (center)"]
        DOMAIN["@devos/domain"]
    end

    CLI --> CORE
    CLI --> CONTRACTS
    CLI --> PLHOST

    PLHOST --> PLSDK
    PLHOST --> CONTRACTS
    ROUTE --> PSDK

    CORE --> CONTRACTS
    CORE --> KERNEL

    KNOW --> CONTRACTS
    MEM --> CONTRACTS
    CTX --> CONTRACTS
    ROUTE --> CONTRACTS
    SEC --> CONTRACTS
    STORE --> CONTRACTS
    CONF --> CONTRACTS
    DIAG --> CONTRACTS

    PSDK --> CONTRACTS
    PLSDK --> CONTRACTS

    CONTRACTS --> DOMAIN
    KERNEL --> DOMAIN
    CORE --> DOMAIN
```

Every arrow points toward the center; no arrow returns outward, and no package depends on an app. The domain sits alone at the core, depended upon by all and depending on none.

---

## Repository Tree

The following tree shows the complete Version 1.0 structure. It is illustrative of organization and boundaries — not a file listing — and contains no implementation.

```text
devos/
├─ apps/                          # Deployable surfaces (composition roots)
│  └─ cli/                        # @devos/cli — command-line interface (CLI_SPECIFICATION)
│     ├─ src/                     #   command parsing, interaction, presentation (wiring only)
│     └─ tests/                   #   unit/module tests for the CLI surface
│
├─ packages/                      # The system itself — small, focused, contracted packages
│  ├─ domain/                     # @devos/domain — DOMAIN_MODEL; depends on nothing (center)
│  │  ├─ src/                     #   entities, value objects, ubiquitous language
│  │  └─ tests/
│  ├─ contracts/                  # @devos/contracts — API_CONTRACTS; module boundaries
│  │  ├─ src/
│  │  └─ tests/
│  ├─ kernel/                     # @devos/kernel — shared primitives (result, error, ids)
│  │  ├─ src/
│  │  └─ tests/
│  ├─ core/                       # @devos/core — Core Engine; request lifecycle & event flow
│  │  ├─ src/
│  │  └─ tests/
│  ├─ knowledge/                  # @devos/knowledge — Knowledge Graph (KNOWLEDGE_GRAPH_SPEC)
│  │  ├─ src/
│  │  └─ tests/
│  ├─ memory/                     # @devos/memory — Project Memory (PROJECT_MEMORY_SPEC)
│  │  ├─ src/
│  │  └─ tests/
│  ├─ context/                    # @devos/context — Context Compiler & Assembly (AI_CONTEXT_ENGINE)
│  │  ├─ src/
│  │  └─ tests/
│  ├─ provider-router/            # @devos/provider-router — deterministic routing
│  │  ├─ src/
│  │  └─ tests/
│  ├─ security/                   # @devos/security — Security Engine (SECURITY)
│  │  ├─ src/
│  │  └─ tests/
│  ├─ storage/                    # @devos/storage — Storage Layer (DATABASE_DESIGN); only persistence
│  │  ├─ src/
│  │  └─ tests/
│  ├─ config/                     # @devos/config — developer-owned configuration
│  │  ├─ src/
│  │  └─ tests/
│  ├─ diagnostics/                # @devos/diagnostics — health/integrity/confidence signals
│  │  ├─ src/
│  │  └─ tests/
│  ├─ provider-sdk/               # @devos/provider-sdk — Provider Abstraction Layer contract
│  │  ├─ src/
│  │  └─ tests/
│  ├─ plugin-sdk/                 # @devos/plugin-sdk — plugin contract & Capability Manifest
│  │  ├─ src/
│  │  └─ tests/
│  └─ plugin-host/                # @devos/plugin-host — Plugin Manager; isolation & enforcement
│     ├─ src/
│     └─ tests/
│
├─ docs/                          # Authoritative specifications (source of truth)
│  ├─ vision.md
│  ├─ prd.md
│  ├─ architecture.md
│  ├─ system-design.md
│  ├─ engineering-principles.md
│  ├─ technical-decisions.md
│  ├─ security.md
│  ├─ ai-context-engine.md
│  ├─ cli-specification.md
│  ├─ domain-model.md
│  ├─ knowledge-graph-specification.md
│  ├─ project-memory-specification.md
│  ├─ database-design.md
│  ├─ api-contracts.md
│  ├─ provider-sdk-specification.md
│  ├─ plugin-system-specification.md
│  ├─ testing-strategy.md
│  ├─ deployment-specification.md
│  ├─ roadmap.md
│  └─ repository-structure.md      # this document
│
├─ scripts/                       # Operations ON the repository (build, check, release)
│
├─ tests/                         # Cross-cutting verification (integration, e2e, perf, security)
│  ├─ integration/
│  ├─ e2e/
│  ├─ performance/
│  └─ security/
│
└─ examples/                      # Self-contained demonstrations (never depended upon)
```

---

## Why This Structure Was Chosen

Every major choice here exists to protect a guarantee the specifications make.

- **Why a monorepo.** DevOS's packages must evolve together and honor shared contracts. A monorepo makes a contract change and its consumers a single atomic change, keeps one source of truth for every boundary, and lets the whole system be verified together per `TESTING_STRATEGY.md`. It gives coherence without sacrificing the internal boundaries that keep packages loosely coupled.
- **Why many small packages instead of one.** Small, focused packages enforce single responsibility physically, make dependencies explicit, keep build and test scopes tight, and let a package's implementation be replaced without touching its consumers. A monolith would let hidden coupling grow unchecked; the package boundaries are guardrails the compiler and dependency graph can enforce.
- **Why Clean Architecture layering.** Pointing all dependencies inward keeps the domain and core independent of mechanism — CLI, storage, providers, and plugins can all change or be replaced without disturbing the center. This is the structural guarantee behind the Roadmap's Architectural Continuity: the architecture stays recognizable because the code cannot let mechanism invade the core.
- **Why DDD bounded contexts.** Organizing packages around the Domain Model's language means the repository speaks the same words as the specifications, each concept has exactly one home, and the boundaries between capabilities are meaningful rather than arbitrary. Engineers reason about the code the same way they reason about the domain.
- **Why a separate contracts package.** Elevating contracts to their own package makes “depend on contracts, not implementations” physically true: consumers import the contract package, implementations live elsewhere, and the two can evolve under the compatibility rules of `API_CONTRACTS.md` without entangling.
- **Why SDK boundary packages for providers and plugins.** Giving extensibility its own explicit surfaces means foreign code — providers and plugins — can only ever reach DevOS through isolated, permissioned boundaries, exactly as `PROVIDER_SDK_SPECIFICATION.md` and `PLUGIN_SYSTEM_SPECIFICATION.md` require. Isolation is structural, not merely behavioral.
- **Why docs are first-class.** Because DevOS derives knowledge from documentation, the specifications are authoritative and live at the top level, kept coherent as the system evolves. The structure treats documentation as the source of truth it actually is.
- **Why apps are thin composition roots.** Keeping surfaces free of domain logic means new surfaces can be added and old ones replaced without risk to the system's intelligence, and it guarantees the CLI-first surface is never a place where rules secretly live.

The through-line: the structure makes the architecture's guarantees the path of least resistance, and makes violating them visibly wrong.

---

## Future Expansion Strategy

The structure is designed to grow at its edges without disturbing its center, exactly as the Roadmap prescribes.

- **New capabilities become new packages.** A new module joins as a new package in the Capability Layer that implements the contracts it owns and depends only on the contracts it consumes. The domain, core, and existing capabilities are untouched. Growth is additive.
- **New surfaces become new apps.** A future interface joins as a new composition root under `apps/`, composing existing packages. No package changes to gain a surface, and no package ever learns that the surface exists.
- **New providers and plugins live outside the core.** New provider integrations conform to `@devos/provider-sdk` and new extensions to `@devos/plugin-sdk`; they add capability at the edges through isolated boundaries, never by modifying core or capability packages — the structural form of the Roadmap's “growth favors the edges.”
- **Contracts evolve deliberately and compatibly.** Contract changes happen in `@devos/contracts` under the versioning and compatibility discipline of `API_CONTRACTS.md`, so consumers are never silently broken and breaking changes remain rare, deliberate, and migration-backed.
- **Splitting when a package grows.** If a package accumulates more than one responsibility, it is split into smaller packages along the new boundary rather than allowed to sprawl — keeping the “one responsibility, one home” principle true over time.
- **The center stays stable.** The domain, contracts, kernel, and core are expected to change slowly and carefully; most evolution happens in the capability and extensibility layers and in apps. Stability radiates from the center outward, which is what makes decades of growth safe.
- **The rules never bend for growth.** Every future package obeys the same dependency rules, naming conventions, and boundary discipline. Expansion adds nodes to the graph; it never adds a cycle, a reach-through, or a mechanism dependency into the core.

The structure can therefore absorb a decade of new capabilities, surfaces, providers, and plugins while the architecture a developer met at Version 1 stays recognizable — which is the entire promise of Architectural Continuity, made physical in the repository.

---

## Golden Repository Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Structure mirrors architecture.** Every architectural boundary has a boundary on disk in the same place.
2. **Dependencies point inward.** Outer layers depend on inner layers; the domain depends on nothing.
3. **The dependency graph is acyclic.** No circular dependencies between packages, ever.
4. **One responsibility, one home.** Every concept lives in exactly one package; duplication is a defect.
5. **Depend on contracts, not implementations.** Capabilities meet only through the contracts and SDK boundaries.
6. **Capabilities never import each other.** No capability package depends on another's internals.
7. **The core composes but never reaches in.** `@devos/core` orchestrates through contracts, not implementations.
8. **No package depends on an app.** Apps are composition roots; nothing in `packages/` knows they exist.
9. **Only storage persists.** All persistence goes through `@devos/storage`, on behalf of owning modules.
10. **Security is never bypassed structurally.** Dangerous paths route through `@devos/security` by contract.
11. **Providers and plugins depend only on SDK boundaries.** Foreign code reaches DevOS only through isolated surfaces.
12. **Every dependency is explicit.** No implicit, ambient, or reach-through dependencies.
13. **Every package is scoped `@devos/` and named for its responsibility.** Names use the ubiquitous language.
14. **Directories are kebab-case and predictable.** Naming and layout are uniform across the whole repository.
15. **Unit and module tests live with their package.** Only cross-cutting verification lives in `tests/`.
16. **Docs are authoritative and first-class.** The specifications are the source of truth and stay coherent.
17. **Examples are isolated.** Nothing in the product ever depends on `examples/`.
18. **Scripts never leak into the product.** Repository operations are separate from shipped packages.
19. **New capability becomes a new package; new surface becomes a new app.** Growth is additive at the edges.
20. **The center stays stable.** Domain, contracts, kernel, and core evolve slowly and deliberately.
21. **Packages are small and focused.** A package that is hard to name is split, never allowed to sprawl.
22. **The rules never bend for growth.** Expansion adds nodes, never cycles, reach-throughs, or core mechanism dependencies.

---

*This document defines the repository structure of DevOS. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, `PROVIDER_SDK_SPECIFICATION.md`, `PLUGIN_SYSTEM_SPECIFICATION.md`, `TESTING_STRATEGY.md`, `DEPLOYMENT_SPECIFICATION.md`, and `ROADMAP.md`. It defines an enterprise-grade TypeScript monorepo built on Clean Architecture and Domain-Driven Design — dependencies pointing inward, boundaries explicit, the core independent of mechanism, and growth confined to the edges — and contains no code, configuration, or implementation.*
