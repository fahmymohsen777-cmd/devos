# Technical Decisions

**Version 1.0**

> Companion to `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, and `ENGINEERING_PRINCIPLES.md`. Those documents define why DevOS exists, what it must be, how it is organized, how its parts communicate, and how engineering decisions are made. This document records *which technologies were chosen for Version 1.0 and why*. It explains technology choices only — not implementation, coding standards, or architecture. Where any conflict appears, the other five prevail and this document must be corrected.
>
> **Core premise:** Technology is replaceable; engineering principles are not. Every choice below is a decision for *today's* problem, documented with its reasoning and its review trigger, and every choice remains open to reevaluation. Nothing here was chosen because it is popular; each was chosen because it best serves the Vision under the constraints we face now.

---

## Executive Summary

DevOS documents its technology decisions because the *reasons* behind a choice outlive the choice itself. A future engineer who knows only *what* was selected is forced to guess whether a change is safe; an engineer who knows *why* can tell whether the original reason still holds and change course confidently when it does not. This document exists to preserve that reasoning for a product intended to live for a decade or more, across many contributors and inevitable shifts in the technology landscape.

This is deliberately not a tech-stack list. Each decision records its purpose, the alternatives we weighed, why we chose as we did, the tradeoffs we accepted, the risk of migrating away later, and the specific trigger that should cause us to revisit it. This structure encodes our core belief: technologies are means, not commitments. We bind our *principles* tightly and our *tools* loosely, so that DevOS can outlive any single technology it currently depends on.

The throughline of every decision is the Vision: local-first, security-first, token-efficient, provider-independent, CLI-first. Where a technology choice would compromise one of those, we reject it regardless of its other merits.

---

## Technology Selection Principles

Every technology is evaluated against the same criteria, weighted by how directly it touches trust and longevity:

- **Simplicity.** The fewer moving parts a technology introduces, the better. Complexity must be earned by a real problem.
- **Long-term maintenance.** We favor technologies likely to be healthy and supported in ten years over those exciting today and abandoned tomorrow.
- **Community maturity.** Proven, widely used technologies carry less unknown risk than novel ones, and their failure modes are documented.
- **Security.** A technology's security posture and track record are first-class criteria, never afterthoughts.
- **Performance.** It must meet the responsiveness of interactive CLI use and respect token economics.
- **Portability.** It must run well across the environments our developers actually use, without binding us to one platform.
- **Replaceability.** We prefer technologies we could leave later without a rewrite — those used behind our own boundaries rather than woven through the system.
- **Open standards.** We prefer open, documented standards over proprietary formats and closed ecosystems.
- **Minimal dependencies.** Every dependency is a liability we carry forever; each must justify its presence.
- **Excellent documentation.** A technology we cannot fully understand from its documentation is a technology we cannot safely depend on.

When criteria conflict, security and replaceability take precedence, because they protect the two things hardest to recover: user trust and our own freedom to change.

---

## Runtime Decision

**Decision:** DevOS v1 targets a single, widely available cross-platform runtime commonly present in developer environments, invoked through a zero-install entry point so a developer can run it without a heavyweight setup.

**Alternatives considered:**
- *A newer, performance-oriented runtime.* Attractive speed and modern ergonomics, but less universally present, a smaller ecosystem, and more churn — higher long-term maintenance risk for little benefit at CLI scale.
- *A systems-level compiled runtime.* Best raw performance and small distributables, but far higher development cost and slower iteration than a CLI-first v1 needs, and a steeper contribution barrier for an open-source community.
- *Multiple runtimes at once.* Maximum reach, but multiplies testing, packaging, and support burden — a clear violation of our simplicity and minimal-surface principles for v1.

**Why chosen:** It is the runtime most developers already have, giving DevOS the lowest possible barrier to trying it — essential for an open-source, CLI-first tool. Its ecosystem maturity lowers maintenance risk, and its portability satisfies local-first without platform lock-in. Performance is more than adequate because our heaviest work is local analysis and deliberate model calls, not runtime hot loops.

**Tradeoffs:** We accept that we are not choosing the absolute fastest runtime. This is acceptable because token efficiency and local analysis — not runtime microperformance — dominate DevOS's real cost and latency. If profiling ever shows the runtime itself is the bottleneck, that is the trigger to revisit.

---

## Programming Language Decision

**Decision:** A single, statically analyzable, widely adopted language shared across the whole system, chosen for readability, tooling maturity, and a large contributor pool.

**Alternatives considered:**
- *A maximally strict or academic language.* Stronger guarantees, but a much smaller contributor pool and slower onboarding — poor fit for an open-source project that depends on community contributions.
- *A systems language.* Excellent performance and safety, but heavier cognitive and iteration cost than v1 warrants, and a narrower pool of contributors comfortable with it.
- *Mixing multiple languages across modules.* Lets each module use an “ideal” language, but fractures the contributor base, complicates the monorepo, and multiplies tooling — a direct hit to simplicity and maintainability.

**Why chosen:** One language across the system maximizes the number of engineers and AI agents who can contribute anywhere, keeps the monorepo coherent, and lets us share contracts and tooling uniformly. Strong static analysis supports our Engineering Principles — explicit over implicit, understanding before generation — by catching whole classes of mistakes before review.

**Tradeoffs:** We forgo the raw performance of a lower-level language. Given our workload profile (local analysis and mediated model calls), correctness, clarity, and contributor accessibility matter more than squeezing out runtime cycles.

---

## CLI Framework Decision

**Decision:** Adopt a single, mature CLI framework used behind our own interface boundary, rather than hand-building command parsing or committing to a heavy application framework.

**Options discussed:**
- *No framework (build our own).* Maximum control and zero dependency, but we would re-solve well-understood problems (argument parsing, help, subcommands) and carry that maintenance forever — poor use of effort.
- *A large, opinionated application framework.* Rich features, but pulls in structure and assumptions far beyond a CLI's needs, increasing surface and coupling.
- *A focused, mature CLI framework.* Solves exactly the CLI problem, widely used, well documented.

**Why chosen:** The focused framework matches the problem precisely and no further, honoring simplicity and minimal dependencies. Because the CLI is only our interface layer — and per the System Design contains no business logic — the framework stays at the edge of the system, making it replaceable without touching the core.

**Why:** It lets us deliver a polished, conventional command experience quickly while keeping the dependency shallow and contained behind our own interface boundary.

---

## Package Manager Decision

**Decision:** Use a single, standard, widely adopted package manager with first-class support for a modular monorepo, and use it consistently across the whole project.

**Reasoning:** Consistency matters more than any individual feature. One package manager for everyone removes an entire class of “works for me” problems, keeps dependency resolution predictable, and lowers the barrier for contributors who already know the standard tool. First-class monorepo support is required because our System Design mandates a modular monorepo. We favor the option with the broadest familiarity and the least ceremony, in keeping with minimal dependencies and simplicity.

---

## Monorepo Strategy

**Decision:** DevOS is developed as a single modular monorepo, consistent with the System Design.

**Why:** The modules share contracts and must evolve together; a monorepo lets a contract change and all its consumers move atomically, so boundaries can be refactored with confidence. It keeps the whole system buildable and testable as one unit, makes the dependency rules enforceable project-wide, and avoids premature fragmentation into separately released packages before the boundaries have proven stable. Modularity delivers replaceability and isolation; the monorepo delivers coherence and coordinated change — together they give the benefits of packages without the early cost of splitting them apart. This document does not restate the architectural rationale; it records that the *technology and workflow* choice follows the design decision already made.

---

## Database Decision

**Version 1:** DevOS stores project understanding and memory locally using a lightweight, embedded, file-based local store — no server, no external service, no network dependency. This directly serves local-first: understanding is built and kept on the developer's machine, works offline, and remains fully owned by the developer.

**Future versions:** As team, cloud, and collaboration capabilities arrive (explicitly out of scope for v1), a networked or hosted store may be introduced *behind the same memory boundary* defined in the System Design, so that local-first remains the default and remote storage is an addition, never a replacement.

**Tradeoffs:** An embedded local store gives us zero-setup, offline capability, privacy, and simplicity, at the cost of built-in multi-user or multi-machine synchronization — none of which v1 needs. Because Memory sits behind a contract, migrating or augmenting the store later carries low architectural risk. The trigger to revisit is the arrival of genuine multi-user or cross-machine requirements.

---

## Local Storage Strategy

**Decision:** Persist understanding, memory, and derived caches on the local machine in an inspectable, portable form owned by the developer, within the workspace established at initialization.

**Reasoning:** Local-first and developer ownership require that a developer can see, export, import, and delete what DevOS knows about their project. Storage is therefore chosen for portability and inspectability over cleverness. Caches are treated as always safe to discard and rebuild, and nothing sensitive is ever written to local storage — secrets live only with the Security custodian, per the Architecture and Engineering Principles.

---

## Configuration Strategy

**Decision:** Configuration and AI Rules are stored in an open, human-readable, portable format, owned by the Configuration boundary, and kept strictly free of secrets.

**Reasoning:** Configuration should be transparent and version-controllable by the developer, which argues for an open, readable standard over an opaque or proprietary format. Keeping configuration secret-free is a hard rule inherited from the Security architecture: settings and AI Rules are shareable and inspectable; keys and secrets are not and never appear here.

---

## Logging Technology Strategy

**Decision:** Use structured, inspectable logs that are readable by humans and parseable by machines, written through the Logging boundary, and guaranteed secret-free.

**Reasoning:** The Engineering Principles require that a developer can always answer “what did DevOS do, why, and what did it cost.” Structured logs serve both observability and auditability from one mechanism. We avoid proprietary logging pipelines in v1 in favor of open, local, structured output — consistent with local-first and minimal dependencies. The Security boundary applies to logs as strictly as anywhere else: no secrets, keys, or sensitive project content are ever recorded.

---

## Testing Stack Strategy

**Decision:** Adopt a single, mature testing toolchain capable of contract-level, flow-level, and security-guarantee testing, used uniformly across the monorepo.

**Reasoning:** The System Design and Engineering Principles define *what* we test (module contracts, critical lifecycles, and trust guarantees such as secrets never escaping and no unmediated provider access). The technology choice follows: one consistent toolchain lowers contributor friction and keeps tests fast and isolated through dependency substitution. We prefer a widely used, well-documented toolchain over a specialized one, so contributors can be productive immediately. This document does not prescribe how tests are written — only that the tooling be consistent, mature, and capable of expressing our required test types.

---

## Documentation Strategy

**Decision:** Author documentation in an open, portable, plain-text markup standard, kept in the same repository as the system it describes, and treated as a first-class deliverable.

**Reasoning:** “Documentation before implementation” is a founding principle; the technology must make documentation easy to write, review, and version alongside code. An open markup standard maximizes portability and longevity and avoids lock-in to any documentation platform. Keeping docs with the code makes it natural to keep them accurate as part of the Definition of Done.

---

## Build Strategy

**Decision:** Use a straightforward, standard build approach for the monorepo that produces predictable, reproducible outputs with minimal configuration.

**Reasoning:** Builds should be boring, fast, and reproducible. We favor conventional, well-supported build tooling over bespoke pipelines to keep the barrier to contribution low and outputs predictable across environments. Reproducibility supports reliability and trust: the same inputs should always produce the same artifact. Complexity in the build is only accepted when a concrete need demands it.

---

## Release Strategy

**Decision:** Ship small, frequent, versioned releases through the zero-install entry point, following the “small, stable releases” principle, with clear version boundaries and change records.

**Reasoning:** Frequent narrow releases reduce risk, make regressions easy to isolate, and keep trust high. Distribution through a zero-install entry point matches the CLI-first, low-barrier goal from the Vision and PRD. Each release is dependable by the Definition of Done before it goes out; we never trade stability for release speed.

---

## CI/CD Strategy

**Decision:** Every change passes automated verification — build, tests, and the trust-guarantee checks — before merge, using a widely adopted, standard automation approach.

**Reasoning:** The Engineering Principles make review and the Definition of Done mandatory; CI is how we enforce them mechanically and consistently. We choose a mainstream automation approach for maturity and contributor familiarity, avoiding exotic pipelines. Security-critical guarantees (secrets never leaking, no unmediated provider access, output validated) are treated as first-class gates, not optional steps. Continuous delivery of the CLI follows the small-stable-release principle.

---

## Secrets Management Strategy

**Decision:** API keys and secrets are supplied by the developer, held only by the Security boundary using the operating environment's own secure, developer-owned mechanisms, and never written into configuration, logs, memory, caches, or model payloads.

**Reasoning:** This is the most consequential technology decision in the document, and it is dictated by the Architecture and Engineering Principles: secrets live in exactly one place and never leave it. We rely on developer-owned, local secure storage rather than any DevOS-hosted secret service — consistent with local-first and “users own their keys.” We deliberately avoid any technology that would centralize or transmit secrets. There is no acceptable tradeoff that weakens this; a technology that cannot honor it is disqualified outright.

---

## AI Provider SDK Strategy

**Decision:** Integrate every provider — Claude, OpenAI, Gemini, Bedrock, OpenRouter, Ollama, and any future one — behind DevOS's own provider boundary, using each provider's own access method internally but never exposing provider specifics above that boundary.

**Reasoning:** The Architecture forbids provider-specific logic outside the Provider Layer, and the Vision demands no vendor lock-in. Technologically, this means we treat each provider's SDK or interface as an internal, replaceable detail of a provider adapter — never a dependency the rest of the system knows about. Adding or removing a provider becomes an adapter change plus configuration, not a system change. Where a provider offers only a proprietary access path, that path is confined entirely within its adapter. This keeps the system's value — project understanding — fully independent of any model vendor, and keeps switching or combining providers a configuration-level act.

---

## Plugin System Strategy

**Decision (high level):** A plugin or extension technology is *out of scope for v1*, but the system reserves the extension seams for it, and any future plugin technology must operate within existing boundaries — reaching understanding only through the Context Engine and models only through the mediator, never touching secrets directly.

**Reasoning:** We do not adopt a plugin technology before the internal boundaries have proven stable; doing so would risk freezing an extension contract we do not yet fully understand. When the time comes, the plugin mechanism will be chosen for isolation and safety first, so third-party extensions can never bypass the trust boundaries that protect the developer.

---

## Documentation Intelligence Strategy

DevOS treats documentation and AI context as two fundamentally different artifacts serving two fundamentally different audiences. Documentation exists **primarily for humans** — it is written to be read, understood, and trusted by people. AI models are not people, and treating them as if they were is the single most common source of token waste in AI-assisted tooling. For this reason, DevOS establishes a firm rule: **an AI provider should never receive the complete documentation.**

Sending raw documentation to a model is wasteful and counterproductive. It floods the context window with material irrelevant to the task at hand, dilutes the signal a model needs, inflates cost, and often *lowers* response quality by burying what matters under what does not. Instead, DevOS transforms documentation into structured knowledge that can be selected, assembled, and compressed on demand. This is the same discipline the Architecture and System Design already demand of project understanding, applied to written documentation as a source of that understanding.

The transformation follows a defined pipeline, moving from human-authored prose to a minimal, task-specific payload:

```
Markdown Documentation
        ↓
     Parser
        ↓
  Knowledge Graph
        ↓
 Relationship Mapping
        ↓
     Tagging
        ↓
   Context Packs
        ↓
Task-specific Context Assembly
        ↓
  Context Compression
        ↓
    AI Provider
```

Each stage has a clear purpose. The **Parser** reads human documentation and extracts its meaning into structure. The **Knowledge Graph** captures that meaning as connected concepts rather than flat text. **Relationship Mapping** records how those concepts depend on and relate to one another. **Tagging** classifies knowledge so it can be located by relevance. **Context Packs** organize tagged knowledge into coherent, reusable units. **Task-specific Context Assembly** draws from those packs to build exactly what a given task requires. **Context Compression** reduces that selection to its densest faithful form. Only then does anything reach an **AI Provider** — and only through the mediator defined in the System Design.

The principles behind this are deliberate:

- **Documentation and AI Context are different artifacts.** One is authored; the other is derived. They are never the same file serving double duty.
- **Documentation is optimized for humans.** Its measure of quality is human clarity, completeness, and trust.
- **Context Packs are optimized for AI.** Their measure of quality is relevance density — maximum useful signal per token.
- **DevOS dynamically assembles only the minimum high-quality context required for each task.** Nothing is sent “just in case.”
- **This dramatically reduces token usage while improving response quality**, because a model given precisely what it needs outperforms a model given everything.
- **Future AI providers should never consume raw documentation directly.** Every provider, present or future, receives assembled and compressed context — never the source prose.

Because this capability is what turns human documentation into token-efficient, high-quality AI input, **Documentation Intelligence becomes one of the core technologies of DevOS** — an expression of the Vision's token-efficiency and understanding-before-generation principles applied directly to written knowledge.

### Context Packs

Context Packs are the reusable units of structured knowledge that Documentation Intelligence produces. Each pack gathers the knowledge relevant to a particular concern so that context assembly can draw from a coherent, pre-organized source rather than rescanning everything. Representative examples include:

- **CLI Context** — knowledge about commands, intents, and the interface surface.
- **Memory Context** — knowledge about how project understanding is stored, refined, and retrieved.
- **Architecture Context** — knowledge about boundaries, components, and their responsibilities.
- **Security Context** — knowledge about trust boundaries, secret handling, and validation rules.
- **Provider Context** — knowledge about provider abstraction and routing behavior.
- **Testing Context** — knowledge about contracts, flows, and the guarantees under test.

Every pack is **generated automatically** from the knowledge graph and is **never manually maintained.** A pack is always a derived artifact: when documentation changes, packs are regenerated, so they cannot drift out of sync with the source the way a hand-curated summary inevitably would.

### Smart Context Assembly

Smart Context Assembly is the step that turns Context Packs into a single, task-specific payload. For each task, DevOS:

- **Finds relevant knowledge** across the available packs.
- **Ranks relevance** so the most useful knowledge takes priority.
- **Removes duplication** so no concept consumes tokens twice.
- **Compresses context** into its densest faithful form.
- **Builds task-specific prompts** containing only what the task requires.
- **Routes them to the appropriate provider** through the provider boundary.

This is the operational realization of “context before prompting”: assembly is deliberate, minimal, and repeatable, and it is the mechanism by which DevOS keeps token usage low while keeping response quality high.

---

## Future Technology Review

Technology choices are revisited when — and only when — a concrete signal appears, not on a fixed calendar and never for novelty:

- A choice begins to violate a selection principle (e.g., a dependency becomes unmaintained, or a tool's security posture degrades).
- Measured evidence shows a technology is a genuine bottleneck for performance or token efficiency.
- A scope expansion from the roadmap (teams, cloud, collaboration, plugins) introduces a requirement the current choice cannot meet behind its boundary.
- The maintenance or contributor cost of a technology clearly outweighs its benefit.
- A trust boundary can no longer be honored with the current technology.

Each decision below carries an explicit **Review Trigger** for this reason. A review reexamines the *reasoning*, not just the tool: if the original reason still holds, we keep the choice; if it no longer holds, we change deliberately and record why.

---

## Technology Decision Records (TDR)

### TDR-1: Runtime

| Field | Detail |
|---|---|
| **Decision** | Widely available cross-platform runtime with a zero-install entry point |
| **Purpose** | Lowest-barrier, portable execution for a CLI-first tool |
| **Alternatives Considered** | Newer performance runtime; systems-level compiled runtime; multiple runtimes |
| **Why Chosen** | Ubiquity, ecosystem maturity, portability; performance is adequate because cost is dominated by local analysis and mediated model calls |
| **Trade-offs** | Not the fastest available runtime |
| **Migration Risk** | Medium — runtime is broad but sits beneath most modules |
| **Review Trigger** | Profiling shows the runtime itself is the bottleneck |

### TDR-2: Programming Language

| Field | Detail |
|---|---|
| **Decision** | Single statically analyzable, widely adopted language across the system |
| **Purpose** | Maximize contributor reach, coherence, and static safety |
| **Alternatives Considered** | Stricter/academic language; systems language; multi-language mix |
| **Why Chosen** | Largest contributor pool, coherent monorepo, strong static analysis supporting explicitness |
| **Trade-offs** | Forgoes lower-level raw performance |
| **Migration Risk** | High — language is pervasive |
| **Review Trigger** | Correctness or performance needs the current language cannot meet |

### TDR-3: CLI Framework

| Field | Detail |
|---|---|
| **Decision** | Focused, mature CLI framework behind the interface boundary |
| **Purpose** | Polished, conventional command experience without reinvention |
| **Alternatives Considered** | Hand-built parsing; large application framework |
| **Why Chosen** | Matches the problem exactly; shallow, contained dependency; replaceable at the edge |
| **Trade-offs** | A dependency at the interface layer |
| **Migration Risk** | Low — confined to the interface layer, no business logic depends on it |
| **Review Trigger** | Framework becomes unmaintained or constrains the CLI experience |

### TDR-4: Package Manager

| Field | Detail |
|---|---|
| **Decision** | Single standard package manager with monorepo support |
| **Purpose** | Predictable dependencies and low contributor friction |
| **Alternatives Considered** | Alternative managers; mixed tooling |
| **Why Chosen** | Broadest familiarity, least ceremony, first-class monorepo support |
| **Trade-offs** | Ties us to one tool's conventions |
| **Migration Risk** | Low–Medium |
| **Review Trigger** | Monorepo support or reliability degrades |

### TDR-5: Local Store (Database)

| Field | Detail |
|---|---|
| **Decision** | Lightweight embedded local store behind the Memory boundary |
| **Purpose** | Local-first, offline, developer-owned understanding |
| **Alternatives Considered** | Hosted/networked store; server database |
| **Why Chosen** | Zero-setup, offline, private, simple; contained behind a contract |
| **Trade-offs** | No built-in multi-user/multi-machine sync |
| **Migration Risk** | Low — Memory boundary isolates the store |
| **Review Trigger** | Genuine multi-user or cross-machine requirements arrive |

### TDR-6: Secrets Management

| Field | Detail |
|---|---|
| **Decision** | Developer-owned local secure storage, held only by the Security boundary |
| **Purpose** | Protect keys/secrets absolutely; users own their keys |
| **Alternatives Considered** | DevOS-hosted secret service; storing secrets in config |
| **Why Chosen** | Local-first, single custodian, never transmitted or centralized |
| **Trade-offs** | No centralized secret convenience features |
| **Migration Risk** | Low — confined to the Security boundary |
| **Review Trigger** | Never for weakening; only to strengthen guarantees |

### TDR-7: AI Provider Integration

| Field | Detail |
|---|---|
| **Decision** | All providers behind the provider boundary via replaceable adapters |
| **Purpose** | Multi-provider support with zero lock-in |
| **Alternatives Considered** | Depending on one provider's SDK broadly; a third-party abstraction layer as a core dependency |
| **Why Chosen** | Keeps provider specifics internal and replaceable; understanding stays provider-neutral |
| **Trade-offs** | We maintain adapters ourselves |
| **Migration Risk** | Low above the boundary; contained within adapters |
| **Review Trigger** | A provider changes access model, or a new provider must be added |

### TDR-8: Configuration Format

| Field | Detail |
|---|---|
| **Decision** | Open, human-readable, portable, secret-free configuration |
| **Purpose** | Transparent, version-controllable settings and AI Rules |
| **Alternatives Considered** | Proprietary/opaque formats; storing secrets in config |
| **Why Chosen** | Transparency, portability, inspectability; strict secret separation |
| **Trade-offs** | Readable configs must still be validated |
| **Migration Risk** | Low |
| **Review Trigger** | Configuration outgrows a readable format's expressiveness |

### TDR-9: Logging

| Field | Detail |
|---|---|
| **Decision** | Structured, local, secret-free logs through the Logging boundary |
| **Purpose** | Observability and auditability from one mechanism |
| **Alternatives Considered** | Proprietary logging pipeline; unstructured logs |
| **Why Chosen** | Open, local, structured; serves both humans and machines; honors Security |
| **Trade-offs** | Advanced pipeline features deferred |
| **Migration Risk** | Low |
| **Review Trigger** | Observability needs exceed local structured logs |

### TDR-10: Documentation Format

| Field | Detail |
|---|---|
| **Decision** | Open plain-text markup standard, versioned with the code |
| **Purpose** | First-class, portable, durable documentation |
| **Alternatives Considered** | Proprietary documentation platforms |
| **Why Chosen** | Portability, longevity, no platform lock-in, easy to keep accurate |
| **Trade-offs** | Fewer authoring conveniences than a hosted platform |
| **Migration Risk** | Very low |
| **Review Trigger** | Documentation needs outgrow plain markup |

### TDR-11: Testing Toolchain

| Field | Detail |
|---|---|
| **Decision** | Single mature toolchain for contract, flow, and guarantee tests |
| **Purpose** | Consistent, fast, isolated verification across the monorepo |
| **Alternatives Considered** | Multiple specialized toolchains |
| **Why Chosen** | Lower friction, uniformity, dependency substitution |
| **Trade-offs** | One toolchain's conventions apply everywhere |
| **Migration Risk** | Medium |
| **Review Trigger** | Toolchain cannot express a required test type |

### TDR-12: Build & CI/CD

| Field | Detail |
|---|---|
| **Decision** | Standard reproducible build; mainstream automation gating every merge |
| **Purpose** | Predictable artifacts and enforced Definition of Done |
| **Alternatives Considered** | Bespoke build pipelines; exotic automation |
| **Why Chosen** | Boring, reproducible, familiar; security guarantees as first-class gates |
| **Trade-offs** | Less customization than a bespoke pipeline |
| **Migration Risk** | Low–Medium |
| **Review Trigger** | Build/CI cannot scale with the project |

### TDR-13: Documentation Intelligence

| Field | Detail |
|---|---|
| **Decision** | Transform human documentation into structured knowledge (knowledge graph → tagged Context Packs → assembled, compressed context) and never send raw markdown to a model |
| **Purpose** | Give AI providers the minimum high-quality, task-specific context instead of complete documentation |
| **Alternatives Considered** | Sending raw documentation directly to the model; manually curated context summaries; retrieval of whole documents by keyword without structuring or compression |
| **Why Chosen** | Raw documentation wastes tokens, dilutes signal, and lowers response quality; structured knowledge lets DevOS assemble only what each task needs, cutting token usage while improving answers. Automatic generation keeps packs from drifting, unlike manual summaries |
| **Trade-offs** | We build and maintain the parsing, graphing, tagging, assembly, and compression pipeline ourselves, and must regenerate derived artifacts when documentation changes |
| **Migration Risk** | Low — Documentation Intelligence sits behind the understanding and mediation boundaries; providers only ever see assembled context, so the pipeline can evolve without affecting consumers or providers |
| **Review Trigger** | Assembly or compression stops meaningfully reducing tokens or improving quality, or a task class emerges that the pack model cannot represent |

---

## Technologies Explicitly Rejected

Each of the following is intentionally **not** used in Version 1, with reasoning:

- **A DevOS-hosted cloud backend or account system.** Rejected because it contradicts local-first and would place user code, understanding, or keys under our control. Out of scope until collaboration features genuinely require it, and even then only behind existing boundaries.
- **A hosted or centralized secrets service.** Rejected because secrets must remain developer-owned and local; centralizing them creates exactly the risk the product promises to avoid.
- **A single provider's SDK as a core, system-wide dependency.** Rejected because it would embed provider specifics beyond the boundary and create vendor lock-in — a direct Vision violation.
- **A third-party “universal AI” abstraction as a core dependency.** Rejected for v1 because it would put a critical, fast-changing dependency at the center of the system; we keep provider abstraction as our own thin, replaceable boundary instead.
- **A heavy application framework for the CLI.** Rejected as over-engineering: it imposes structure and surface far beyond a CLI's needs.
- **A server-based database for v1.** Rejected because it breaks offline, zero-setup, local-first operation and adds operational burden no v1 requirement justifies.
- **A plugin/extension technology in v1.** Rejected as premature: adopting one before boundaries stabilize risks freezing a contract we do not yet fully understand.
- **Multiple runtimes or languages simultaneously.** Rejected because the testing, packaging, and contributor cost violates simplicity and minimal-surface for no v1 benefit.
- **Proprietary or opaque configuration/documentation formats.** Rejected for undermining transparency, portability, and developer ownership.

Rejection is never permanent; each item names the condition under which it would be reconsidered.

---

## Golden Technical Rules

These rules are immutable for the life of DevOS. They constrain *how* technology may be chosen and used, and they outrank any individual technology.

1. **Principles outrank technologies.** No technology choice may violate the Vision, Architecture, System Design, or Engineering Principles.
2. **Never couple business logic to a provider.** Provider specifics stay inside the provider boundary, always.
3. **Replaceability is mandatory.** No technology may be adopted in a way that makes it impossible to replace later without a rewrite.
4. **Prefer open standards over proprietary frameworks.** Choose open, documented, portable technologies whenever a viable one exists.
5. **Every dependency requires justification.** A dependency is a permanent liability; it earns its place or it is removed.
6. **Avoid unnecessary abstractions.** We add indirection only when a concrete, present problem demands it.
7. **Secrets never touch a technology that could leak them.** Any tool that cannot honor single-custodian, never-transmitted secrets is disqualified.
8. **Local-first is the default.** No technology may make offline, developer-owned operation impossible in v1.
9. **No technology chosen for trendiness.** Choices solve today's problem with evidence, not fashion.
10. **Every decision is documented and reviewable.** No significant technology enters DevOS without a recorded reason and a review trigger.
11. **Simplicity is the default posture.** Between two adequate technologies, choose the simpler.
12. **One consistent tool per concern.** Avoid parallel technologies for the same job without a compelling reason.
13. **Portability is preserved.** No choice may bind DevOS to a single platform or vendor for a core capability.
14. **Security posture is a selection criterion, not an afterthought.** A technology's safety record is weighed before adoption.
15. **Decisions remain open.** Any choice may be revisited when its documented reasoning no longer holds — and only then.

---

*This document records the technology decisions for DevOS v1.0 and the reasoning behind them. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, and `ENGINEERING_PRINCIPLES.md`. It explains what was chosen and why; it does not prescribe implementation, coding standards, or architecture.*
