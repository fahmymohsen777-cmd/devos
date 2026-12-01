# System Design

**Version 1.0**

> Companion to `VISION.md`, `PRD.md`, and `ARCHITECTURE.md`. The Vision defines *why DevOS exists*; the PRD defines *what v1 must be*; the Architecture defines *how the system is organized*; this document defines *how the internal parts communicate*. Where any conflict appears, those three prevail and this document must be corrected. This is a system design document: it specifies internal modules, boundaries, contracts, and flows — not code, folder layout, technologies, or implementation.

---

## Executive Summary

This document is the implementation blueprint for DevOS v1.0. It translates the reference architecture into a concrete internal structure: the layers the system is divided into, the modules that live in each layer, how those modules are allowed to depend on and talk to one another, and the rules that keep the whole coherent as it grows.

The design follows directly from the Architecture's Core Rule: the **Context Engine is the center**, and every module either produces, stores, improves, or consumes context. Internally this becomes a strict dependency and communication discipline — modules do not reach across boundaries freely, no module contacts a provider except through the mediator, and secrets live in exactly one place. The system communicates through two complementary mechanisms: **direct contract calls** for synchronous request/response work orchestrated by the Core, and an **internal event flow** for reactive updates such as re-scanning after a project changes.

The target qualities — modular, testable, extensible, secure, maintainable, replaceable, scalable — are achieved by keeping each module single-responsibility, hiding it behind a stable contract, owning its state locally, and injecting its dependencies rather than letting it construct them. The design deliberately stops short of overengineering: no capability, indirection, or seam exists in v1 unless the PRD scope requires it.

---

## Design Philosophy

- **One responsibility per module.** Each module has a single, clearly stated job and a single reason to change.
- **Communicate through contracts, not internals.** Modules depend on each other's published contracts, never on how those contracts are fulfilled.
- **The Context Engine is the hub.** Understanding flows into it and out of it; modules do not exchange project knowledge behind its back.
- **Mediate the dangerous edges.** All provider contact goes through one module; all secrets live in one module. These are the two non-negotiable chokepoints.
- **Prefer explicit flow.** Synchronous work is orchestrated by the Core; asynchronous reactions travel as events. Nothing communicates by hidden side effects.
- **Own your state, borrow everything else.** A module owns exactly the state its responsibility requires and reads others' state only through their contracts.
- **Design for replacement.** Any module should be replaceable by an alternative that honors the same contract without disturbing the rest.
- **No speculative machinery.** Extension seams exist where the roadmap needs them; everything else waits until it is actually required.

---

## System Layers

The internal system is divided into layers, from the developer inward and outward to providers:

1. **Interface Layer.** The single developer-facing surface. It captures intent and renders results. It contains no business logic.
2. **Coordination Layer.** The orchestration center that interprets intent, sequences modules, and enforces ordering guarantees. It performs no domain work itself.
3. **Understanding Layer.** The heart of the system: the modules that build, hold, and refine project understanding. All value ultimately depends on this layer.
4. **Production Layer.** Modules that produce raw understanding from the project (analysis inputs to the Understanding Layer).
5. **Consumption Layer.** Modules that consume understanding to do useful work for the developer.
6. **Mediation Layer.** The single module that governs all contact with external models and enforces efficiency.
7. **Provider Edge.** The boundary that isolates every external model behind one uniform contract.
8. **Cross-Cutting Layer.** Concerns that apply everywhere: Security, Configuration, Logging, and the Event system.
9. **Foundation Layer.** Shared primitives and utilities with no domain knowledge, usable by any layer.

Layers constrain dependency direction: interface and coordination sit above the domain; the understanding core sits at the center; the mediation layer and provider edge sit at the outer boundary; cross-cutting and foundation are available to all but depend on none of the domain layers.

---

## Internal Modules

**CLI (Interface).** Captures developer commands, validates surface-level input shape, and presents results and errors. Owns presentation only. Contains no domain logic and holds no understanding.

**Core (Coordination).** Interprets a command into a task, determines which modules are required, sequences them, and enforces ordering guarantees (understanding before generation; documentation before implementation). Owns orchestration and nothing else.

**Scanner (Production).** Performs local, read-only analysis of the project and emits raw understanding for the Context module. Owns the analysis pass. Never generates, mutates the project, or calls a model.

**Memory (Understanding).** The durable, portable, inspectable store of project understanding. Owns the persisted knowledge and its lifecycle. Never decides what to select or generate, and never holds secrets.

**Context (Understanding).** The Context Engine. Transforms raw analysis into structured understanding and selects the minimal sufficient context for a task. Owns understanding construction and selection. Never persists long-term state itself (that is Memory) and never contacts providers.

**Token Intelligence (Mediation).** The sole path to any model. Performs local analysis, context selection coordination, compression, routing, caching, and response validation/storage. Owns the efficiency discipline. Never embeds secrets into context and never lets another module bypass it to a provider.

**Provider (Provider Edge).** Presents one uniform contract to many external models and isolates their specifics. Owns provider abstraction. Never leaks provider-specific assumptions upward and never stores understanding or owns keys.

**Documentation (Consumption).** Produces and maintains documentation derived from understanding. Owns documentation generation. Never reads raw project artifacts in place of understanding and never reaches a provider except through Token Intelligence.

**Doctor (Consumption).** Inspects setup, Memory integrity, understanding freshness, and configuration validity, and reports actionable findings. Owns diagnostics. Never silently mutates state.

**Logging (Cross-Cutting).** Records actions, decisions, usage, and events for observability and audit. Owns the record. Never records secrets or sensitive content.

**Configuration (Cross-Cutting).** Holds portable, inspectable settings and AI Rules. Owns configuration state. Never holds secrets and never makes orchestration decisions.

**Security (Cross-Cutting).** Owns secrets and keys, enforces trust boundaries, and validates untrusted output. The single custodian of anything sensitive. Never writes secrets into logs, memory, context, configuration, or payloads.

**Events (Cross-Cutting).** The internal event channel over which reactive notifications travel between modules. Owns event delivery. Carries notifications, never secrets or bulk understanding.

**Shared (Foundation).** Common domain-neutral contracts and types that let modules speak a consistent language. Owns shared definitions. Contains no behavior tied to any single module's responsibility.

**Utilities (Foundation).** Generic, domain-agnostic helpers usable anywhere. Owns nothing stateful. Never encodes business rules or module-specific logic.

---

## Dependency Rules

**Permitted dependencies:**
- **CLI** depends only on **Core** (and Foundation). It knows no domain module directly.
- **Core** may depend on the domain modules it orchestrates: **Scanner, Context, Memory, Documentation, Doctor, Token Intelligence** — through their contracts.
- **Context** may depend on **Memory** (to read/refine stored understanding) and on **Scanner** output (delivered via contract/event).
- **Documentation** and **Doctor** depend on **Context** (and, for generation, on **Token Intelligence**). They do not touch Memory directly; they go through Context.
- **Token Intelligence** depends on **Context** (for selection), **Provider** (to reach models), and **Security** (for keys at the boundary).
- **Provider** depends on **Security** only to receive keys at call time.
- **All modules** may depend on **Cross-Cutting** (Logging, Configuration, Events, Security via defined contracts) and on **Foundation** (Shared, Utilities).

**Must never communicate directly:**
- **CLI ↔ any domain module** (must go through Core).
- **Any module ↔ Provider**, except **Token Intelligence** (no direct provider access from Documentation, Context, Core, or anywhere else).
- **Consumers (Documentation, Doctor) ↔ Memory** directly (they read understanding through Context).
- **Any module ↔ secrets/keys** directly, except **Security** (which is the sole custodian).
- **Cross-Cutting and Foundation → domain modules** (they must never depend upward on domain logic).
- **Scanner ↔ Provider or models** (Scanner is local and model-free).

Dependencies always point toward the center (understanding) and toward stable abstractions; they never point back up toward the interface.

---

## Internal Event Flow

Reactive updates travel as events through the Events channel; the Core subscribes and sequences the resulting work. The canonical flow when a project changes:

```
Project Changed
      ↓
   Scanner        (local analysis of what changed)
      ↓
   Memory         (understanding updated incrementally, stale parts invalidated)
      ↓
 Context Refresh  (structured understanding rebuilt/refined from updated Memory)
      ↓
    Done          (fresh understanding available; consumers may now proceed)
```

Other representative flows follow the same discipline:

```
Provider Unavailable
      ↓
Token Intelligence   (detects failure at the edge)
      ↓
  Route/Fallback      (alternate route or cached/local result)
      ↓
   Logged + Reported
```

```
Documentation Requested
      ↓
     Core            (verifies understanding is fresh; refreshes if not)
      ↓
 Context Selection   (minimal sufficient understanding)
      ↓
Token Intelligence   (only if model assistance is required)
      ↓
 Documentation Built + Validated + Stored
```

Events notify; they never carry secrets and never move bulk understanding. Modules react to events through their own contracts, and the Core remains the authority on ordering.

---

## Internal APIs

Modules communicate exclusively through published contracts — stable, minimal descriptions of what a module accepts and returns — never through each other's internals. Contracts are described here at the level of intent, not signature.

- **CLI → Core:** "Here is an interpreted developer intent; return a result or a structured error."
- **Core → Scanner:** "Analyze the project (or the changed portion); return raw understanding."
- **Core → Context / Context → Memory:** "Given raw understanding, build/refine structured understanding and persist it"; "Given a task, return the minimal sufficient context."
- **Core → Consumers (Documentation, Doctor):** "Perform this consumption task using current understanding; return output or findings."
- **Consumers / Core → Token Intelligence:** "Fulfill this task; you decide local-vs-model, selection, compression, routing, and caching; return a validated result."
- **Token Intelligence → Provider:** "Execute this prepared request against an appropriate model; return the raw response."
- **Provider / Token Intelligence → Security:** "Provide the credential for this call" (supplied only at the boundary, never surfaced upward).
- **Any module → Configuration:** "Give me the settings/AI Rules I am permitted to read."
- **Any module → Logging / Events:** "Record this action" / "Publish or subscribe to this notification."

Two communication styles coexist: **synchronous contract calls** (request/response, orchestrated by Core) and **asynchronous events** (fire-and-react, via the Events channel). A contract is the only thing another module is allowed to know about a peer.

---

## State Management

State ownership is explicit and exclusive:

- **Memory owns project understanding** — the durable knowledge of a project. No other module persists understanding.
- **Context owns transient understanding-in-use** — selections and structured views derived for the current task. It does not persist long-term.
- **Security owns secrets and keys** — exclusively. No other module stores or caches them.
- **Configuration owns settings and AI Rules** — portable, inspectable, secret-free.
- **Token Intelligence owns the response/analysis cache** — derived results, never secrets.
- **Logging owns the record of events and actions** — secret-free.
- **Core owns per-task orchestration state** — the in-flight coordination of a single task, discarded when the task completes.

**Who never owns what:** CLI owns no domain state. Consumers own no understanding (they borrow it via Context). No module except Security owns secrets. No module except Memory owns durable understanding. Foundation and Cross-Cutting modules own no domain state at all. State is read across boundaries only through the owner's contract — never by reaching into another module's store.

---

## Caching Strategy

Caching exists to serve token efficiency and responsiveness, and is bounded to its owners. Understanding-level caching is a property of **Memory** (frequently used understanding kept ready and refined incrementally). Task-level caching — prior selections, compressed context, and validated responses — is owned by **Token Intelligence**, which consults the cache before any model call so identical or overlapping work is never paid for twice. Caches are invalidated by the same events that mark understanding stale (project change → scan → invalidate → refresh). No cache ever stores secrets, and every cache entry must be safe to discard and rebuild.

---

## Error Handling Strategy

Errors are structured, contextual, and honest. Each module reports failures through its contract as typed, meaningful outcomes rather than opaque failures, and the Core decides how a task degrades. Failures fall into clear categories — recoverable (retry, route elsewhere, fall back to local/cache), user-actionable (surface a clear message and next step), and integrity-threatening (contain, invalidate, refuse to trust). Model output is always treated as an untrusted result to be validated before it can influence state. No error is ever swallowed silently; every failure is logged and, when it affects the developer, surfaced through the CLI with an actionable explanation. A failing module must never leave Memory or configuration in a corrupt state.

---

## Logging Strategy

Logging is a cross-cutting record owned solely by the Logging module and available to all through a contract. Every significant action, orchestration decision, event, and model interaction is recorded with enough context to reconstruct what happened and why. Records capture decisions and usage — including token usage and routing choices — but never secrets, keys, or sensitive project content; the Security boundary applies to logs as strictly as anywhere else. Logs are structured for both human reading and machine inspection so they can serve observability and auditability without a separate mechanism.

---

## Observability Strategy

DevOS must be able to explain itself. Observability rests on three pillars, all fed from the same secret-free records: **actions** (what the system did), **decisions** (why it did it — selection, compression, routing, local-vs-model), and **usage** (what it cost, especially tokens). Doctor provides an on-demand view of system and understanding health on top of these signals. The guiding requirement is that a developer can always answer "what did DevOS do, why, and what did it cost" without inspecting internals — satisfying the PRD's observability, auditability, and token-visibility requirements.

---

## Package Boundaries

Each module is a self-contained unit behind a published contract, and its boundary is the contract — nothing outside a module may depend on its internals. Boundaries are enforced by the dependency rules: dependencies flow toward the center and toward stable abstractions, never upward or sideways into internals. Because every module hides behind a contract and owns its own state, a future extraction of any module into an independently versioned package requires no change to its consumers. Cross-cutting and foundation modules are boundary-safe by construction: they expose contracts and depend on no domain module, so they can be shared without creating cycles.

---

## Monorepo Strategy

DevOS is developed as a **modular monorepo**: many independent modules with strict boundaries, evolved together in one place. This is deliberate. The modules share contracts and must stay mutually consistent; a monorepo lets a change to a contract and all of its consumers move atomically, so boundaries can be refactored with confidence. It keeps the whole system buildable and testable as a unit, makes the dependency rules enforceable across the entire codebase, and avoids premature fragmentation into separately released packages before the boundaries have proven stable. Modularity gives replaceability and isolation; the monorepo gives coherence and coordinated change — together they provide the benefits of packages without the early cost of splitting them apart.

---

## Dependency Injection Philosophy

Modules declare the contracts they need; they never construct their own dependencies. Dependencies are provided from the outside at composition time, which is what makes modules testable (dependencies can be substituted), replaceable (any implementation of a contract will do), and boundary-safe (a module cannot secretly reach past a contract to build something concrete). This is especially important at the two chokepoints: Token Intelligence receives the Provider and Security contracts rather than creating them, and consumers receive Context rather than Memory. Injection is kept simple and explicit — enough to decouple modules, not so much that wiring becomes its own subsystem. Composition of the whole system happens in one clear place; modules themselves remain unaware of how they are assembled.

---

## Testing Strategy

Testing mirrors the module boundaries. Each module is tested in isolation against its contract, with injected substitutes standing in for its dependencies — so a module's behavior is verified without its neighbors. Contract-level tests confirm that each module honors the shape and guarantees its consumers rely on. Flow-level tests exercise the key event and request lifecycles (project-changed refresh, understanding-before-generation ordering, provider-failure fallback) across module boundaries. Security-critical guarantees — secrets never leaving Security, no provider contact outside Token Intelligence, output always validated — are treated as first-class test targets. The strategy stays high-level by design: test at boundaries, prove the contracts and the flows, and rely on injection to keep tests fast and isolated.

---

## Extension Strategy

New modules are added the same way existing ones fit: pick the correct layer, define a contract, obey the dependency rules, and receive dependencies by injection. Concretely:

- **A new producer of understanding** publishes results to Context through the same contract Scanner uses.
- **A new consumer of understanding** reads through Context (never Memory directly) and reaches models only through Token Intelligence.
- **A new provider** implements the Provider contract; nothing above the provider edge changes.
- **A new cross-cutting concern** exposes a contract and depends on no domain module.

Because boundaries, ownership, and dependency direction are fixed, a new module is an addition at a defined seam — never a modification of the center. Any extension that would require bypassing Context, touching secrets outside Security, or reaching a provider outside Token Intelligence is rejected by design.

---

## Golden Rules

These rules are immutable. Any change that violates one is wrong by definition, regardless of convenience.

1. **Modules never bypass the Context Engine.** Understanding is read and refined only through Context.
2. **The Security Layer always owns secrets.** No other module stores, caches, logs, or forwards keys or secrets.
3. **No provider-specific logic exists outside the Provider Layer.** Everything above the provider edge is provider-neutral.
4. **All model contact flows through Token Intelligence.** No module reaches a provider directly.
5. **Project Memory owns knowledge.** No other module persists project understanding.
6. **The CLI never contains business logic.** It captures intent and presents results; nothing more.
7. **Context before prompting.** No model is ever called without deliberately selected, minimal context.
8. **Understanding before generation.** No generative task proceeds without fresh, relevant understanding.
9. **Dependencies point toward the center and toward contracts.** Never upward toward the interface, never into internals.
10. **Model output is untrusted until validated.** Generated results influence state only after validation.
11. **Local responsibilities work offline.** Scanning, understanding, memory, selection, and diagnostics never require a network.
12. **Every module hides behind a contract and receives its dependencies.** No module constructs its own collaborators or exposes its internals.

---

*This system design is a living engineering document and evolves alongside `VISION.md`, `PRD.md`, and `ARCHITECTURE.md`. It defines how DevOS v1.0's internal parts are structured and communicate; it does not prescribe code, folder layout, technology, or implementation.*
