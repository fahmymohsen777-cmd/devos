# Architecture

**Version 1.0**

> Companion to `VISION.md` and `PRD.md`. The Vision defines *why DevOS exists*; the PRD defines *what v1 must be*; this document defines *how the system is organized*. Where any conflict appears, the Vision and PRD prevail and this document must be corrected. This is an architecture document only — it describes responsibilities, boundaries, and flows, not implementation, technologies, or code.

---

## Executive Summary

DevOS is architected as a **context-centric system**, not a model-centric one. Its purpose is to build, preserve, and exploit a durable understanding of software projects so that AI-assisted work becomes organized, secure, token-efficient, and provider-independent.

The single organizing idea of this architecture is the **Core Rule**: the Context Engine is the center of the system, and every component either **produces context, stores context, improves context, or consumes context**. AI models are treated as replaceable consumers of context at the edge of the system — never as its center. DevOS is designed around *project understanding*, and models are one of several ways that understanding is put to use.

The system is CLI-first (every capability is exposed as a command), local-first (understanding is built and stored on the developer's machine), and security-first (secrets and keys never enter model context). Components are modular and composed rather than duplicated, so capabilities can be added or replaced without reworking the whole. This document establishes the components, their responsibilities and prohibitions, the lifecycles that move context through the system, and the constraints every contributor must respect.

---

## Architectural Goals

1. **Make the Context Engine the architectural center.** All data flow orbits project understanding.
2. **Keep understanding durable and local.** Project knowledge persists across sessions and lives on the developer's machine by default.
3. **Spend model calls deliberately.** The architecture must make it structurally hard to send wasteful context to a provider.
4. **Isolate the AI providers behind a stable boundary.** No component above that boundary depends on the identity of a specific provider.
5. **Contain secrets within a dedicated trust boundary.** Keys and project secrets never cross into context or provider payloads.
6. **Compose capabilities from independent components.** Each has one clear responsibility and can evolve or be replaced in isolation.
7. **Degrade gracefully.** Loss of network, a provider, or freshness must never destroy understanding or block local work.
8. **Leave room to grow.** Future capabilities attach through defined extension points rather than modifications to the core.

---

## High-Level System Overview

DevOS is a layered system with the Context Engine at its core. Conceptually it is organized into concentric responsibilities:

- **Interface layer** — the CLI, the single entry point through which developers issue every command.
- **Coordination layer** — the Core Engine, which interprets commands, orchestrates components, and enforces order of operations (understanding before generation).
- **Understanding core** — the Context Engine and Project Memory, which build, hold, and refine project understanding. This is the center of the system.
- **Producers of context** — the Project Scanner (and, over time, other analyzers) that feed raw understanding into the core.
- **Consumers of context** — the Documentation Engine, Doctor, and any AI-assisted task, which draw from the core to do useful work.
- **Efficiency mediator** — the Token Intelligence Engine, which sits between the understanding core and any AI provider and governs what is sent and where.
- **Provider boundary** — the AI Provider Layer, an abstraction that isolates every external model behind one consistent interface.
- **Cross-cutting layers** — Security, Configuration, and Logging, which apply across all of the above.
- **Future Extension Layer** — defined seams through which later capabilities attach without altering the core.

The defining relationship is one-directional in spirit: producers feed the understanding core, consumers read from it, and only the Token Intelligence Engine — never a consumer directly — mediates contact with external providers. Nothing reaches a provider except through that mediation, and nothing bypasses the Security layer to do so.

---

## Core Components

**CLI.** The sole developer-facing interface. It accepts commands, presents results, and exposes every DevOS capability. It is the product's primary surface; all functionality must be reachable here before any other surface is considered.

**Core Engine.** The coordinator. It interprets commands, sequences the components required to fulfill them, and enforces the system's ordering guarantees — most importantly that understanding precedes generation. It owns orchestration, not understanding.

**Context Engine.** The center of the architecture. It transforms raw analysis into structured project understanding and selects the minimal sufficient context for any task. It decides *what matters* about a project and *what to surface* for a given need.

**Project Memory.** The durable store of understanding. It persists the structured knowledge the Context Engine builds, refines it incrementally over time, and makes it inspectable, portable, and owned by the developer.

**Project Scanner.** The primary producer of raw understanding. It analyzes a repository locally — structure, dependencies, conventions, entry points, existing documentation — and hands results to the Context Engine. It observes; it does not generate.

**Documentation Engine.** A consumer of understanding. It produces and maintains project documentation derived from what the system understands, and keeps that documentation aligned with the evolving project.

**Doctor.** A diagnostic consumer. It inspects the health of the DevOS setup, the integrity of Project Memory, the freshness of understanding, and the validity of configuration, and reports clear, actionable findings.

**Token Intelligence Engine.** The efficiency mediator between understanding and any external model. It performs local analysis, selects and compresses context, routes requests to an appropriate model, manages caching, and records responses. No context reaches a provider except through this component.

**AI Provider Layer.** The provider boundary. It presents one consistent interface to many external models and isolates the rest of the system from any provider's specifics. It is a replaceable edge, never a dependency of the core.

**Security Layer.** A cross-cutting guardian. It owns secrets and keys, enforces trust boundaries, validates untrusted output, and ensures nothing sensitive enters context or provider payloads.

**Configuration Layer.** A cross-cutting authority for settings — provider selection, AI Rules, and project preferences — in a portable, inspectable form owned by the developer.

**Logging Layer.** A cross-cutting record. It captures actions, decisions, token usage, and significant events for observability and auditability, without ever recording secrets.

**Future Extension Layer.** A set of defined seams reserved for later capabilities (teams, plugins, additional surfaces, agents). In v1 it exists as boundaries and contracts, not features.

---

## Component Responsibilities

**CLI**
- Owns: command intake, help, and result presentation across all capabilities.
- Never: performs analysis, holds understanding, or contacts a provider directly. It delegates everything to the Core Engine.

**Core Engine**
- Owns: interpreting commands, orchestrating components, enforcing ordering (understanding before generation, documentation before implementation).
- Never: builds understanding itself, stores project knowledge, or talks to providers directly. It coordinates; it does not do the work of specialized components.

**Context Engine**
- Owns: turning raw analysis into structured understanding, and selecting minimal sufficient context per task.
- Never: persists its own long-term store (that is Project Memory), calls providers, or handles secrets.

**Project Memory**
- Owns: durable, incremental, inspectable, portable storage of understanding; its own lifecycle (creation, update, invalidation, deletion, export, import).
- Never: makes selection or generation decisions, and never stores secrets or API keys.

**Project Scanner**
- Owns: local, read-only analysis of the repository and delivery of raw results to the Context Engine.
- Never: generates content, mutates the project, or calls an AI model.

**Documentation Engine**
- Owns: generation and maintenance of documentation from existing understanding.
- Never: reads raw code in place of understanding, or contacts a provider except through the Token Intelligence Engine.

**Doctor**
- Owns: health and integrity checks and actionable reporting.
- Never: silently repairs state without surfacing it, or modifies memory without explicit intent.

**Token Intelligence Engine**
- Owns: local analysis, context selection and compression, model routing, caching, and response storage — the sole path to any provider.
- Never: embeds secrets or keys into context, or lets a consumer bypass it to reach a provider.

**AI Provider Layer**
- Owns: a uniform interface to external models and isolation of provider specifics.
- Never: leaks provider-specific assumptions upward, stores project understanding, or manages keys itself (it requests them through the Security Layer at the boundary).

**Security Layer**
- Owns: secrets, keys, trust boundaries, output validation, and access constraints.
- Never: writes secrets into logs, memory, context, or provider payloads.

**Configuration Layer**
- Owns: portable, inspectable settings and AI Rules.
- Never: stores secrets (those belong to the Security Layer) or makes runtime orchestration decisions.

**Logging Layer**
- Owns: observable, auditable records of actions, decisions, and usage.
- Never: records secrets, keys, or sensitive project content.

**Future Extension Layer**
- Owns: the contracts and seams for later growth.
- Never: introduces v1 runtime behavior or dependencies into the core.

---

## Data Flow

The lifecycle from `npx devos init` to a completed AI request:

1. **Initialization.** The developer runs `devos init`. The Core Engine, via the Configuration Layer, establishes a portable project workspace for memory and settings. No provider or key is required.
2. **Scanning.** The Core Engine invokes the Project Scanner, which analyzes the repository locally and produces raw understanding.
3. **Understanding.** The Context Engine transforms scan results into structured understanding.
4. **Persistence.** That understanding is written into Project Memory, where it becomes durable and inspectable.
5. **Configuration.** The developer optionally connects providers (keys held by the Security Layer) and defines AI Rules (held by the Configuration Layer).
6. **Task intent.** The developer issues a command that requires AI assistance. The Core Engine confirms understanding exists and is fresh, invoking a scan/refresh first if needed.
7. **Mediation.** The Core Engine routes the task to the Token Intelligence Engine, which reads from Project Memory via the Context Engine, selects minimal context, compresses it, checks the cache, and chooses a route.
8. **Provider call.** If a model call is warranted, the request crosses the AI Provider Layer boundary — with secrets supplied and shielded by the Security Layer, never embedded in context.
9. **Validation and storage.** The response returns through the Token Intelligence Engine, is validated as untrusted output, stored/cached, and any resulting understanding is fed back into Project Memory.
10. **Presentation.** The Core Engine returns the result to the CLI, and the Logging Layer records the action, decisions, and token usage throughout.

---

## Request Lifecycle

When a developer asks DevOS to perform a task:

1. **Intake.** The CLI captures the command and passes it to the Core Engine.
2. **Interpretation.** The Core Engine determines the task's intent and the components required.
3. **Understanding check.** It verifies that relevant, fresh understanding exists in Project Memory. If understanding is missing or stale, it triggers scanning/refresh before proceeding — enforcing *understanding before generation*.
4. **Rules application.** Applicable AI Rules from the Configuration Layer are applied to constrain behavior.
5. **Context assembly.** The Token Intelligence Engine, drawing on the Context Engine, assembles the minimal sufficient context and applies compression.
6. **Route decision.** It decides whether the task can be satisfied locally or requires a model, and if so, which route is appropriate. Cache is consulted first.
7. **Boundary crossing.** If a provider is needed, the request passes through the AI Provider Layer with secrets protected by the Security Layer.
8. **Validation.** The response is treated as untrusted and validated before it is allowed to influence anything.
9. **Feedback.** New understanding is written back to Project Memory; responses are cached.
10. **Response and record.** The result is returned via the CLI and the interaction is logged for observability and audit.

---

## Project Memory Lifecycle

- **Creation.** Established at initialization and populated the first time the Context Engine produces structured understanding from a scan.
- **Updates.** Refined incrementally as the project changes; DevOS revises existing understanding rather than relearning from scratch.
- **Caching.** Frequently used understanding and derived results are kept readily available to avoid repeated work.
- **Invalidation.** When the underlying project changes in ways that make stored understanding stale, the affected portions are marked invalid and scheduled for refresh rather than trusted blindly.
- **Deletion.** The developer can remove memory entirely; deletion is explicit and complete, reflecting developer ownership.
- **Export.** Memory can be exported in a portable form so it can move between machines or be handed over.
- **Import.** Exported memory can be imported to restore or transfer understanding without rescanning from zero.

Project Memory never holds secrets or keys, and every operation on it is inspectable.

---

## Context Lifecycle

- **Scanning.** Raw project signals are gathered locally by the Project Scanner.
- **Analysis.** The Context Engine interprets those signals into structured understanding.
- **Compression.** Understanding is distilled into dense, high-signal representations suitable for reuse and for feeding models economically.
- **Selection.** For a given task, only the minimal sufficient context is chosen from what is known.
- **Caching.** Selected and compressed context, and prior results, are retained for reuse.
- **Reuse.** Subsequent tasks build on existing context rather than rebuilding it, which is the source of DevOS's compounding efficiency.
- **Expiration.** Context that no longer reflects the project is expired and refreshed, so stale understanding is never silently reused.

---

## Token Intelligence Lifecycle

The Token Intelligence Engine governs every interaction that might reach a model, in this order:

1. **Local Analysis.** Attempt to satisfy the task locally; engage a model only when it adds value local analysis cannot.
2. **Context Selection.** Assemble the minimal sufficient context from Project Memory via the Context Engine.
3. **Compression.** Reduce that context to its densest faithful form without discarding what the task requires.
4. **Routing.** Choose the appropriate provider/model for the task, matching capability and cost to need.
5. **Caching.** Consult the cache first; reuse prior analysis or responses instead of paying twice.
6. **AI Request.** If still required, issue the request across the AI Provider Layer, with secrets shielded by the Security Layer.
7. **Response Storage.** Validate the response, cache it, and feed any resulting understanding back into Project Memory.

The invariant: reduce token usage without reducing output quality, and make usage and savings observable.

---

## Multi-Provider Architecture

DevOS supports multiple providers — Claude, OpenAI, Gemini, Bedrock, OpenRouter, and Ollama among them — by isolating all of them behind the AI Provider Layer. This boundary presents one consistent interface to the rest of the system, so no component above it depends on which provider is in use.

Provider choice is a configuration concern, not an architectural one. The Token Intelligence Engine routes each task to an appropriate provider; the developer supplies their own keys, held by the Security Layer and never embedded in context. Because understanding lives in Project Memory and is provider-neutral, switching or combining providers requires no change to how a project is understood or stored.

This is how DevOS avoids vendor lock-in structurally: the system's value — project understanding — is independent of any model, models are interchangeable at the edge, and adopting a new or cheaper provider is a matter of configuration and a provider adapter, not a rewrite.

---

## Security Architecture

Security is a cross-cutting concern owned by the Security Layer and enforced at defined trust boundaries.

- **Secrets.** Project secrets are contained within the Security Layer and never flow into context, memory, logs, or provider payloads.
- **Keys.** Provider API keys are owned by the developer, held by the Security Layer, and supplied to the provider boundary only at the moment of a call. They are never embedded in prompts or context. **API keys are never exposed.**
- **Permissions.** Every component operates with the least access required for its responsibility.
- **Validation.** All model output is treated as untrusted input and validated before it is allowed to act or influence understanding.
- **Isolation.** Secrets, understanding, configuration, and logs occupy separate domains so a weakness in one does not compromise the others.
- **Auditability.** Significant actions and AI interactions are recorded in an inspectable form, without secrets, so they can be traced and reviewed.
- **Least Privilege.** The default posture everywhere; broad access is never granted for convenience.
- **Trust Boundaries.** The clearest boundaries are between the understanding core and the provider edge, and between the Security Layer and everything else. Nothing sensitive crosses outward; nothing untrusted crosses inward unchecked.

---

## Local vs Remote Responsibilities

**Always local (must never require a provider or network):**
- Initialization and configuration.
- Project scanning and analysis.
- Construction, storage, refinement, export, and import of understanding in Project Memory.
- Context selection and compression.
- Cache lookups and diagnostics via Doctor.
- Custody of secrets and keys.

**May involve a remote provider (only through the Token Intelligence Engine and AI Provider Layer):**
- Generation tasks that require a model's capabilities.
- Documentation generation steps that genuinely need model assistance beyond local synthesis.

The rule is explicit: understanding is always built and kept locally; models are engaged only for the narrow step where they add unique value, and only through mediation.

---

## Failure Recovery

**A provider fails.** The AI Provider Layer surfaces the failure; the Token Intelligence Engine may route to an alternative provider where configured, or fall back to local results and cached responses. The failure is reported clearly; understanding is unaffected.

**Network is unavailable.** All local responsibilities continue to function. Tasks that require a model are deferred or degraded gracefully with a clear explanation. DevOS remains usable for scanning, understanding, inspection, and diagnostics offline.

**Memory becomes corrupted.** Doctor detects integrity problems. Affected understanding is invalidated and can be rebuilt from a fresh scan or restored from an export. Corruption is contained and never silently trusted.

**Documentation becomes outdated.** The Context Engine's expiration and invalidation mechanisms mark documentation-relevant understanding stale; the Documentation Engine regenerates from refreshed understanding. Stale documentation is flagged rather than presented as current.

---

## Scalability Strategy

The architecture scales along two axes without rewrites.

- **Project scale.** Because understanding is structured, incremental, and cached, growth in project size is absorbed by refining existing understanding and selecting minimal context rather than reprocessing everything. Behavior degrades gracefully as projects grow.
- **Capability scale.** Because the system is composed of single-responsibility components communicating across stable boundaries, new producers and consumers of context can be added without disturbing the core. The Context Engine remains the fixed center; capabilities attach around it.

The provider boundary means model scale (more or better models) is absorbed at the edge, and the Future Extension Layer means new surfaces and features attach at defined seams rather than by modifying existing components.

---

## Extension Strategy

- **New providers** are added by implementing the AI Provider Layer's interface. Nothing above the boundary changes; provider selection remains configuration.
- **New producers of context** (additional analyzers) attach by feeding the Context Engine through the same contract the Project Scanner uses.
- **New consumers of context** (future capabilities) attach by reading from Project Memory via the Context Engine, exactly as the Documentation Engine and Doctor do.
- **New surfaces** (future GUIs, editor integrations) attach above the Core Engine as alternative interfaces — always after the CLI.
- **Future capabilities** (teams, plugins, agents) attach through the Future Extension Layer's defined seams without altering the understanding core.

The guiding rule: extend by composition at defined boundaries, never by duplicating or bypassing the core.

---

## Architecture Decision Records

**ADR-1: The Context Engine is the architectural center.**
- *Decision:* Organize the entire system around project understanding, with all components producing, storing, improving, or consuming context.
- *Reason:* The core problem is wasted, rebuilt context; centering understanding attacks it directly.
- *Benefits:* Coherent structure, compounding efficiency, provider independence, clear component roles.
- *Tradeoffs:* Requires disciplined boundaries and upfront investment in understanding before value appears.

**ADR-2: Models live behind a provider boundary and are never the center.**
- *Decision:* Isolate all external models behind the AI Provider Layer.
- *Reason:* Prevent vendor lock-in and keep the system's value independent of any model.
- *Benefits:* Interchangeable providers, configuration-level switching, insulation from provider change.
- *Tradeoffs:* An abstraction that must accommodate diverse provider capabilities without leaking specifics.

**ADR-3: All provider contact is mediated by the Token Intelligence Engine.**
- *Decision:* No component may reach a provider directly; all model contact flows through one mediator.
- *Reason:* Make token efficiency and safety structural rather than optional.
- *Benefits:* Consistent selection, compression, caching, routing, and validation; a single control point.
- *Tradeoffs:* A critical component that must remain fast and reliable; a potential bottleneck if poorly bounded.

**ADR-4: Local-first understanding.**
- *Decision:* Build and store understanding on the developer's machine; involve providers only for narrow generation steps.
- *Reason:* Privacy, offline capability, control, and cost.
- *Benefits:* Works offline, protects code, reduces dependence on external services.
- *Tradeoffs:* Local processing responsibilities and resource use on the developer's machine.

**ADR-5: Secrets are confined to a dedicated Security Layer.**
- *Decision:* Keys and secrets are owned solely by the Security Layer and never enter context, memory, logs, or payloads.
- *Reason:* A leak of code or credentials would be severe and unacceptable.
- *Benefits:* Clear trust boundary, auditable handling, minimized blast radius.
- *Tradeoffs:* Strict boundaries add coordination overhead for any component needing a credentialed action.

**ADR-6: CLI-first single interface.**
- *Decision:* Expose every capability through the CLI before any other surface.
- *Reason:* Scriptability, composability, and a single well-defined entry point.
- *Benefits:* Automatable, consistent, testable surface; simpler reasoning about behavior.
- *Tradeoffs:* Narrower initial audience; GUIs deferred.

**ADR-7: Understanding before generation is enforced by the Core Engine.**
- *Decision:* The Core Engine guarantees relevant, fresh understanding exists before any generative task proceeds.
- *Reason:* Generation without comprehension produces generic, low-quality, wasteful output.
- *Benefits:* Higher quality, lower token use, predictable behavior.
- *Tradeoffs:* Occasional upfront scanning/refresh latency before a task can run.

---

## Architecture Constraints

Future contributors MUST respect the following:

1. The Context Engine remains the center; no design may reorganize the system around AI models.
2. Every component must clearly produce, store, improve, or consume context — or it does not belong.
3. No component may contact an AI provider except through the Token Intelligence Engine and AI Provider Layer.
4. Secrets and API keys never enter context, memory, logs, or provider payloads, and are never exposed.
5. All local responsibilities must continue to function without network access.
6. Model output is always treated as untrusted until validated.
7. Every capability is exposed through the CLI before any other surface.
8. Understanding must precede generation; the ordering guarantee may not be bypassed.
9. Project understanding must remain portable and developer-owned; no proprietary lock-in of memory.
10. Extensions attach at defined boundaries by composition; the core is never duplicated or bypassed.

---

## Out of Scope

This v1 architecture intentionally does not provide:

- Multi-user, team, or collaboration architecture (single-developer, single-machine in v1).
- Hosted cloud, synchronization, or remote storage of understanding.
- Any graphical, desktop, or editor-integrated surface (CLI only).
- A third-party plugin or marketplace architecture.
- Autonomous, long-running AI agent orchestration.
- Hosting, proxying, or reselling of AI models.
- Enterprise administration, identity, or governance structures.

These are anticipated by the Future Extension Layer as boundaries, but no v1 runtime behavior depends on them.

---

*This architecture document is a living reference and evolves alongside `VISION.md` and `PRD.md`. It defines how DevOS v1.0 is organized; it does not prescribe implementation, technology, or code.*
