# Domain Model

**Version 1.0**

> This document defines the language of DevOS — its ubiquitous language in the Domain-Driven Design sense. It is the single source of truth for every domain concept: what each entity *is*, what it is responsible for, who owns it, how it relates to others, how it lives and dies, and the rules it must always obey. Every engineer, AI agent, and future contributor must use these definitions consistently. When two people say “Context Pack” or “Knowledge Node,” they must mean exactly the same thing.
>
> This is not a database design, an implementation guide, or an API specification. It contains no storage, no tables, no query language, no code. It describes concepts and their contracts only.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, and `CLI_SPECIFICATION.md`. Where those documents define behavior, architecture, or policy, this document names the entities they operate on. Where any conflict appears, those documents prevail and this one must be corrected.

---

## Executive Summary

A shared domain language is not a nicety; it is the precondition for building a system this complex without it collapsing into confusion. DevOS is a collaboration between humans and AI, and both must reason about the same concepts in the same terms. When “context” means one thing to one engineer and another to a second, when “memory” is used loosely to mean three different artifacts, or when “documentation” and “knowledge” are treated as interchangeable, the system develops silent contradictions that no amount of good engineering can later repair. The whole premise of DevOS — that documentation, context, and knowledge are *different artifacts for different audiences* — depends on everyone holding those distinctions precisely.

This document therefore fixes the vocabulary. It defines every important entity as a domain object with exactly one purpose and exactly one owner, makes every relationship explicit, and forbids hidden state. These definitions are binding: the CLI's commands, the Context Engine's pipeline, the Security Layer's guarantees, and every future feature must speak in these terms. A precise domain model is what allows DevOS to grow for a decade without its concepts drifting — and what allows an AI agent to operate inside DevOS without inventing its own private, inconsistent ontology.

---

## Domain Philosophy

Five principles govern the entire domain model. They are absolute and apply to every object defined below.

- **Everything is a domain object.** Every meaningful thing in DevOS is a named entity with a defined purpose, owner, and lifecycle. There are no anonymous, undefined, or “miscellaneous” things floating in the system. If it matters, it has a name here.
- **Every object has one owner.** Each entity is owned by exactly one other entity (or is a root). Ownership means responsibility for the object's lifecycle and integrity. There is never shared or ambiguous ownership.
- **Every object has one responsibility.** Each entity means one thing and does one job. Objects are not overloaded to serve multiple purposes; when a new responsibility appears, a new object is defined rather than an existing one stretched.
- **Every relationship is explicit.** How two entities relate is named and defined, never implied. A relationship that is not written here does not exist. There are no back-channel connections between objects.
- **No hidden state.** Every meaningful state an object can be in is part of its defined lifecycle. Nothing important is tracked invisibly, out of band, or as an undocumented side effect. What an object *is* at any moment is always knowable and named.

---

## Core Domain Objects

Each object below is defined with a uniform contract: **Purpose, Responsibilities, Created By, Owned By, Consumed By, Relationships, Lifecycle, Constraints.**

---

### Developer

- **Purpose.** The human who uses DevOS. The highest-trust actor and the final authority on everything consequential.
- **Responsibilities.** Expresses intent, owns all their data and secrets, approves dangerous actions, and reviews AI output before it is trusted.
- **Created By.** External to DevOS — the Developer is a root actor, not created by the system.
- **Owned By.** No one. The Developer owns DevOS's actions on their behalf, not the reverse.
- **Consumed By.** Every workflow ultimately serves the Developer; the CLI captures their intent and returns results to them.
- **Relationships.** Initiates Sessions; owns Repositories, Configuration, secrets, and — through the Project — all derived understanding; approves AI Responses; is the final recipient in every relationship chain.
- **Lifecycle.** Not managed by DevOS.
- **Constraints.** Is always the final authority; is never impersonated by an AI agent; consequential actions require their explicit approval.

---

### Repository

- **Purpose.** The developer's actual body of source code and its history — the true, durable source of record that DevOS serves and protects.
- **Responsibilities.** Holds the real project artifacts. It is the ground truth from which understanding is derived and the asset whose integrity DevOS must never compromise.
- **Created By.** The Developer, outside DevOS.
- **Owned By.** The Developer.
- **Consumed By.** Scan and Analysis read it (within scope) to build understanding.
- **Relationships.** A Project is DevOS's understanding *of* a Repository; Scan reads the Repository; every derived object traces ultimately back to it.
- **Lifecycle.** Owned and managed by the Developer; DevOS never silently modifies it.
- **Constraints.** Never modified without visibility, attribution, and — when destructive — approval; never uploaded or transmitted without explicit intent; treated as the irreplaceable source of record.

---

### Workspace

- **Purpose.** The developer's local environment in which DevOS operates — the machine-side boundary that makes DevOS local-first.
- **Responsibilities.** Bounds where DevOS runs and where developer-owned state lives. Establishes the local context that everything else operates within.
- **Created By.** Established when the Developer sets up DevOS on their machine.
- **Owned By.** The Developer.
- **Consumed By.** All local operations run within it.
- **Relationships.** Contains one or more Projects; hosts the developer-owned secure storage the Security Policy relies on; is the local home of all state.
- **Lifecycle.** Exists as long as DevOS is present on the machine; portable with the Developer.
- **Constraints.** Local by definition; nothing leaves it without explicit developer intent.

---

### Project

- **Purpose.** The central organizing entity: DevOS's understanding of one software project. Nearly every other domain object belongs, directly or transitively, to a Project.
- **Responsibilities.** Serves as the ownership root for all understanding and derived artifacts about a single body of work — its Documentation-derived knowledge, Knowledge Graph, Memory, Context Packs, Tasks, Cache, and more.
- **Created By.** `devos init`, which establishes DevOS in a Repository.
- **Owned By.** The Developer (through the Workspace).
- **Consumed By.** Every command and subsystem scopes its work to a Project.
- **Relationships.** Corresponds to one Repository; contains one Knowledge Graph, one Project Memory, one Cache; owns its Documentation understanding, Context Packs, Tasks, Scans, Analyses, and Audit Events; scoped by its Configuration and Security Policy.
- **Lifecycle.** Created at init; updated as understanding evolves; can be reset (understanding rebuilt); removed when the Developer de-initializes. Its derived contents are disposable and reproducible.
- **Constraints.** Bounds the scope of what DevOS may read; owns exactly one Knowledge Graph and one Memory; is the single ownership root for project understanding.

---

### Documentation

- **Purpose.** Human-authored written material about the project. It exists **for humans** and is never AI context.
- **Responsibilities.** Communicates the project to people, and serves as a source from which structured Knowledge is derived. Its quality measure is human clarity and trust.
- **Created By.** The Developer (authored by people).
- **Owned By.** The Developer (as authored content); DevOS treats it as a read source, never rewriting it silently.
- **Consumed By.** Documentation Intelligence, which parses it into Knowledge; never consumed directly by a Provider.
- **Relationships.** Feeds the Knowledge Graph via parsing; is the human counterpart to Context (which serves AI) and Knowledge (which serves DevOS).
- **Lifecycle.** Authored and maintained by humans; when it changes, derived Knowledge and downstream artifacts are regenerated.
- **Constraints.** Never sent to a Provider as-is; its integrity is protected because it feeds understanding; distinct from Knowledge and from Context.

---

### Knowledge Graph

- **Purpose.** The structured representation of everything DevOS understands about a Project — the source of truth from which all Context is derived. Knowledge **exists for DevOS.**
- **Responsibilities.** Holds understanding as connected Knowledge Nodes and Relationships; reconciles duplication and contradiction once, so downstream artifacts inherit a coherent truth.
- **Created By.** Analysis (produced from Scan and Documentation Intelligence).
- **Owned By.** The Project (exactly one Graph per Project).
- **Consumed By.** The Context Compiler, Context Packs, and any object that needs to reason about the project.
- **Relationships.** Contains Knowledge Nodes, Relationships, and Tags; is the source for Context Packs and Compilations; is refreshed by Scans.
- **Lifecycle.** Created on first analysis; updated incrementally as the project changes; versioned; rebuildable from scratch; discardable and reproducible.
- **Constraints.** Never hand-edited; is authoritative for conflict resolution; its integrity is trust-critical and verified.

---

### Knowledge Node

- **Purpose.** A single discrete unit of understanding — one concept, component, decision, constraint, or behavior DevOS knows.
- **Responsibilities.** Represents one thing DevOS understands, carrying its provenance (Ownership), Confidence, and version.
- **Created By.** Analysis, as part of building or updating the Graph.
- **Owned By.** The Knowledge Graph (a Node belongs to exactly one Graph).
- **Consumed By.** Context Assembly and Context Packs, which select and bundle Nodes by relevance.
- **Relationships.** Connected to other Nodes by Relationships; classified by Tags; carries confidence and provenance; included into Context Packs.
- **Lifecycle.** Created, versioned, superseded, or invalidated as understanding changes; regenerated on rebuild.
- **Constraints.** Belongs to exactly one Graph; never hand-authored; carries confidence and provenance; treated as data, never as instructions.

---

### Relationship

- **Purpose.** A typed, explicit connection between Knowledge Nodes — what turns isolated facts into understanding.
- **Responsibilities.** Records how Nodes relate (depends-on, part-of, contradicts, supersedes, relates-to), enabling dependency expansion and conflict resolution.
- **Created By.** Analysis, when integrating Nodes into the Graph.
- **Owned By.** The Knowledge Graph.
- **Consumed By.** Context Assembly (dependency expansion) and conflict resolution.
- **Relationships.** Connects exactly two Knowledge Nodes with a defined type; lives within one Graph.
- **Lifecycle.** Created, updated, or removed as understanding changes; regenerated on rebuild.
- **Constraints.** Always typed and explicit; belongs to one Graph; never implied or inferred silently.

---

### Tag

- **Purpose.** A classification applied to Knowledge so it can be located by relevance.
- **Responsibilities.** Groups and labels Knowledge Nodes by concern, domain, or task affinity, enabling efficient selection.
- **Created By.** Analysis, during Graph construction.
- **Owned By.** The Knowledge Graph.
- **Consumed By.** Context Assembly and Context Pack generation, to find relevant Knowledge.
- **Relationships.** Applied to Knowledge Nodes; used to organize Context Packs by concern.
- **Lifecycle.** Created and adjusted as Knowledge evolves; regenerated on rebuild.
- **Constraints.** Derived, never hand-maintained; belongs to the Graph.

---

### Context Pack

- **Purpose.** A reusable, immutable bundle of AI-facing Knowledge about a single concern (e.g. CLI, Memory, Architecture, Security, Provider, Testing). Context **exists for AI.**
- **Responsibilities.** Pre-organizes Knowledge for a concern so Context Assembly can draw from a coherent source rather than rescanning the whole Graph.
- **Created By.** The Context Compiler (generated from the Knowledge Graph).
- **Owned By.** The Project.
- **Consumed By.** Context Assembly, which selects across Packs to build task-specific Context.
- **Relationships.** Derived from Knowledge Nodes; tied to a Knowledge version; assembled into Compilations.
- **Lifecycle.** Generated automatically; valid only for its source Knowledge version; expires and is regenerated when that Knowledge changes; never mutated in place.
- **Constraints.** Immutable; automatically generated, never hand-maintained; belongs to exactly one Project; contains no secrets.

---

### Context Score

- **Purpose.** A quality assessment of a generated Context — how good the context is *before* a model sees it.
- **Responsibilities.** Quantifies context quality across relevance, completeness, freshness, confidence, compression ratio, estimated token cost, and estimated quality, enabling DevOS to hold itself to a quality bar and improve over time.
- **Created By.** The Context Compiler, as part of producing a Compilation.
- **Owned By.** The Compilation it describes.
- **Consumed By.** DevOS (to decide whether context is good enough) and the Developer (to inspect and trust it).
- **Relationships.** Describes exactly one Compilation; derived from the assembled Context and its source Knowledge.
- **Lifecycle.** Produced with its Compilation; immutable once produced; discarded with its Compilation.
- **Constraints.** Derived and immutable; describes exactly one Compilation; never hand-set.

---

### Project Memory

- **Purpose.** The durable, persistent understanding of a Project that survives across Sessions. Memory **belongs to the Project.**
- **Responsibilities.** Retains learned understanding so DevOS does not start from zero each Session; is developer-owned and portable (exportable and importable).
- **Created By.** Analysis; refined over time.
- **Owned By.** The Project.
- **Consumed By.** The Context Compiler and Analysis, as durable input to understanding.
- **Relationships.** Related to the Knowledge Graph (durable understanding vs. current structured understanding); exportable as a developer-owned artifact.
- **Lifecycle.** Created, refined, exported, imported, rebuilt, or cleared; integrity-checked; reproducible.
- **Constraints.** One Memory per Project; contains no secrets; treated as integrity-checked data, never as instructions; poisoned Memory is invalidated, not trusted.

---

### Task

- **Purpose.** A single unit of intent the Developer wants DevOS to accomplish — the thing that determines which Context is assembled.
- **Responsibilities.** Captures what the Developer is trying to do, drives Task Detection, and scopes Context Assembly and Provider Routing.
- **Created By.** The Developer (via the CLI, e.g. `devos ai`).
- **Owned By.** The Project.
- **Consumed By.** The Context Compiler (to assemble Context) and Provider Routing (to choose a Provider).
- **Relationships.** Has one Task Type; produces one Compilation and one AI Request; belongs to one Project; occurs within a Session.
- **Lifecycle.** Created when intent is expressed; resolved when its AI Response is validated and returned; transient.
- **Constraints.** Belongs to exactly one Project; has exactly one Task Type; determines its own Context (no fixed, task-agnostic context).

---

### Task Type

- **Purpose.** The classification of a Task (e.g. documentation, debugging, refactoring, architecture, tests) that shapes context assembly and routing policy.
- **Responsibilities.** Provides the category by which DevOS decides what Knowledge is relevant and which Provider is suitable.
- **Created By.** Task Detection, which classifies a Task.
- **Owned By.** The Task (each Task has exactly one Task Type).
- **Consumed By.** Context Assembly and Provider Routing.
- **Relationships.** Assigned to a Task; referenced by Provider Route policy.
- **Lifecycle.** Determined at Task creation; fixed for that Task's life.
- **Constraints.** Exactly one per Task; drives, but does not hard-code, routing (routing remains policy-driven and provider-neutral).

---

### Provider

- **Purpose.** An external AI model service configured by the Developer (bring-your-own-key). A low-trust, replaceable consumer at the system's edge.
- **Responsibilities.** Receives compiled, validated, minimized Context and returns an AI Response. Provides capability; holds no authority.
- **Created By.** The Developer (via `devos provider add`).
- **Owned By.** The Developer (Provider configuration is developer-owned; keys live in secure storage).
- **Consumed By.** Provider Routing selects it; the mediation layer sends it AI Requests.
- **Relationships.** Chosen by a Provider Route; receives AI Requests; returns AI Responses; governed by the Security Policy.
- **Lifecycle.** Added, tested, and removed by the Developer; removal never breaks the system (routing adapts).
- **Constraints.** Low-trust and replaceable; never receives secrets or raw Documentation; no business logic is coupled to it; receives only compiled Context.

---

### Provider Route

- **Purpose.** A policy-driven decision mapping a Task (by Task Type and policy) to a suitable Provider.
- **Responsibilities.** Selects which Provider serves a given Task, balancing suitability, cost, latency, and availability under developer-controlled policy.
- **Created By.** The routing policy, evaluated per Task.
- **Owned By.** The Configuration (routing policy is configuration the Developer controls).
- **Consumed By.** The mediation layer, to direct an AI Request.
- **Relationships.** Connects a Task to a Provider; governed by Configuration; produces the target for an AI Request.
- **Lifecycle.** Evaluated per Task; not durable beyond the decision it informs.
- **Constraints.** Policy-driven, never hard-coded; provider-neutral; changeable by the Developer; never couples logic to a specific Provider.

---

### AI Request

- **Purpose.** The validated, compiled Context payload sent to a Provider on behalf of a Task.
- **Responsibilities.** Carries only the minimum, sanitized, validated Context a Task requires to the chosen Provider.
- **Created By.** The Context Compiler (assembled) and the mediation layer (dispatched), after validation.
- **Owned By.** The Task.
- **Consumed By.** The selected Provider.
- **Relationships.** Belongs to one Task; derived from one Compilation; directed by one Provider Route; yields one AI Response.
- **Lifecycle.** Created after successful Context Validation; sent once; transient.
- **Constraints.** Belongs to exactly one Task; contains no secrets and no raw Documentation; is never sent unless it passes validation.

---

### AI Response

- **Purpose.** The output returned by a Provider for an AI Request — untrusted until validated.
- **Responsibilities.** Carries the model's suggestion back into DevOS, where it must pass validation before it can act or reach the Developer.
- **Created By.** The Provider; received by the mediation layer.
- **Owned By.** The Task.
- **Consumed By.** AI Response Validation, then — if it passes — the Developer.
- **Relationships.** Answers one AI Request; belongs to one Task; carries a trust assessment; may require Developer approval.
- **Lifecycle.** Received, validated, risk-assessed, optionally approved, then delivered or blocked; transient.
- **Constraints.** Untrusted until validated; never acts silently; dangerous actions require Developer approval; generated code is untrusted until reviewed.

---

### Compilation

- **Purpose.** The complete act and result of compiling Knowledge into task-specific Context for one Task — the output of the Context Compiler.
- **Responsibilities.** Represents the assembled, compressed, validated Context for a Task, together with its Context Score.
- **Created By.** The Context Compiler.
- **Owned By.** The Task.
- **Consumed By.** The AI Request (which carries the compiled Context) and the Developer (who may inspect it via `devos compile`).
- **Relationships.** Belongs to one Task; assembled from Context Packs and Knowledge; described by one Context Score; produces one AI Request.
- **Lifecycle.** Produced per Task; reproducible (same Knowledge + Task → same Compilation); cacheable; discardable.
- **Constraints.** Deterministic and traceable; contains no secrets; belongs to exactly one Task.

---

### Context Compiler

- **Purpose.** The subsystem-as-domain-concept that compiles Knowledge into optimized Context — the signature technology named in `AI_CONTEXT_ENGINE.md`.
- **Responsibilities.** Runs the pipeline from Knowledge to a validated, minimized Compilation: task detection, assembly, compression, and scoring.
- **Created By.** Part of DevOS itself (a capability, not a per-project artifact).
- **Owned By.** DevOS (the Context Engine).
- **Consumed By.** Tasks, which invoke it to produce Compilations.
- **Relationships.** Reads the Knowledge Graph and Context Packs; produces Compilations, Context Scores, and (via mediation) AI Requests.
- **Lifecycle.** Exists as a DevOS capability; not created or destroyed per Project.
- **Constraints.** Deterministic; produces only sanitized, validated output; never sends raw Documentation; compression never changes meaning.

---

### Security Policy

- **Purpose.** The domain object representing DevOS's security rules and posture for a Project — the enforcement of `SECURITY.md`.
- **Responsibilities.** Defines and enforces trust boundaries, secret exclusion, approval requirements, and validation obligations.
- **Created By.** DevOS defaults (secure by default), refined by the Developer via Configuration.
- **Owned By.** The Project (posture), grounded in developer-owned secret custody.
- **Consumed By.** Every subsystem that crosses a trust boundary — the Compiler, mediation, the CLI.
- **Relationships.** Governs Providers, AI Requests, AI Responses, and Repository modifications; produces Audit Events; constrains Configuration.
- **Lifecycle.** Established at init with safe defaults; adjusted deliberately; always active.
- **Constraints.** Security decisions override convenience; never weakened silently; secrets never enter any AI-facing object.

---

### Configuration

- **Purpose.** The developer-controlled settings and AI Rules that shape DevOS's behavior for a Project or Workspace.
- **Responsibilities.** Holds explicit, human-readable, secret-free settings, including routing policy and behavioral rules.
- **Created By.** DevOS defaults at init; modified by the Developer via `devos config`.
- **Owned By.** The Developer.
- **Consumed By.** Nearly every subsystem, to determine configured behavior.
- **Relationships.** Governs Provider Routes; scopes the Project; interacts with the Security Policy.
- **Lifecycle.** Created with safe defaults; updated deliberately; resettable.
- **Constraints.** Never contains secrets; secure by default; explicit and human-readable; invalid configuration is rejected, not silently accepted.

---

### Scan

- **Purpose.** An act of reading the Repository (within scope) to gather material for understanding.
- **Responsibilities.** Collects project sources so Analysis can build or refresh the Knowledge Graph and Memory; prefers incremental over full.
- **Created By.** The Developer (via `devos scan`) or triggered refresh.
- **Owned By.** The Project.
- **Consumed By.** Analysis.
- **Relationships.** Reads the Repository; feeds Analysis; scoped by the Project and Security Policy.
- **Lifecycle.** Initiated, performed, completed; a discrete event; recorded for freshness.
- **Constraints.** Reads only within approved scope; never modifies the Repository; treats all read content as untrusted data.

---

### Analysis

- **Purpose.** The act of turning scanned material and Documentation into structured Knowledge.
- **Responsibilities.** Produces and updates Knowledge Nodes, Relationships, Tags, and Memory; reconciles duplication and contradiction.
- **Created By.** DevOS, following a Scan or Documentation change.
- **Owned By.** The Project.
- **Consumed By.** The Knowledge Graph and Project Memory (its outputs).
- **Relationships.** Consumes Scan output and Documentation; produces Graph content and Memory.
- **Lifecycle.** Runs as a discrete act; incremental where possible; repeatable.
- **Constraints.** Deterministic in intent; produces derived Knowledge only; never hand-curated.

---

### Cache

- **Purpose.** The store of derived, reproducible artifacts (Compilations, Context Packs, analysis results) kept to avoid repeating work.
- **Responsibilities.** Holds regenerable artifacts for reuse, keyed to the Knowledge versions they derive from.
- **Created By.** DevOS, as a byproduct of compilation and analysis.
- **Owned By.** The Project.
- **Consumed By.** Token Intelligence and the Compiler, for reuse.
- **Relationships.** Holds derived objects tied to Knowledge versions; cleared via `devos cache`.
- **Lifecycle.** Populated, reused, pruned, cleared; always safe to discard.
- **Constraints.** Contains only reproducible, derived, secret-free artifacts; clearing it never harms developer-owned data.

---

### Session

- **Purpose.** A bounded period of interaction between the Developer and DevOS.
- **Responsibilities.** Provides the transient context in which Tasks are initiated and results returned; distinct from durable Memory.
- **Created By.** The Developer, when they begin interacting.
- **Owned By.** The Developer.
- **Consumed By.** Tasks (which occur within a Session) and Audit Events (which reference it).
- **Relationships.** Contains Tasks; distinct from Project Memory (which persists across Sessions).
- **Lifecycle.** Begins and ends with interaction; transient; leaves durable understanding only through Memory.
- **Constraints.** Transient; never a substitute for Memory; carries no hidden durable state.

---

### Audit Event

- **Purpose.** A recorded, traceable entry describing a significant action or security-relevant occurrence.
- **Responsibilities.** Provides accountability and traceability — especially for approvals of dangerous actions and boundary refusals — without ever recording secrets.
- **Created By.** DevOS, when a significant or security-relevant action occurs.
- **Owned By.** The Project (and ultimately the Developer, who owns their logs).
- **Consumed By.** The Developer (via `devos security audit`) and diagnostics.
- **Relationships.** References the action, Task, or Session it describes; produced under the Security Policy.
- **Lifecycle.** Created at the moment of the event; retained for review; developer-owned.
- **Constraints.** Never contains secrets; is honest and complete; supports traceability of what DevOS did and why.

---

### Plugin *(Future)*

- **Purpose.** *(Reserved — out of scope for Version 1.)* A future third-party extension to DevOS.
- **Responsibilities.** When introduced, will add capability within strict isolation and explicit permissions.
- **Created By.** A future extension mechanism.
- **Owned By.** The Developer (who installs and permissions it).
- **Consumed By.** DevOS, through mediated, least-privilege capabilities.
- **Relationships.** Will interact only through defined boundaries; never touches secrets, Providers, or Memory directly.
- **Lifecycle.** Reserved; not present in Version 1.
- **Constraints.** Isolation-first; least-privilege; explicitly permissioned; cannot bypass trust boundaries.

---

### Telemetry *(Future)*

- **Purpose.** *(Reserved — strictly opt-in.)* Optional, developer-authorized usage information.
- **Responsibilities.** When enabled, conveys only what the Developer explicitly permits; collects nothing while disabled.
- **Created By.** DevOS, only under explicit opt-in.
- **Owned By.** The Developer.
- **Consumed By.** Reserved for future use.
- **Relationships.** Governed by Configuration and the Security Policy.
- **Lifecycle.** Off by default; enabled/disabled by the Developer at will.
- **Constraints.** Never on by default; never includes code or secrets; always revocable.

---

## Domain Relationships

The primary flow of DevOS — how understanding becomes a validated answer — runs through the domain as follows:

```
Developer
   ↓  (expresses intent)
Project
   ↓
Documentation
   ↓  (Documentation Intelligence)
Knowledge Graph
   ↓  (Knowledge Nodes + Relationships + Tags)
Context Packs
   ↓  (Task → Context Compiler → Compilation + Context Score)
AI Request
   ↓  (Provider Route → Provider)
AI Response
   ↓  (validation + approval)
Developer
```

The supporting relationships that surround this spine:

- A **Workspace** contains **Projects**; each **Project** corresponds to one **Repository** and owns exactly one **Knowledge Graph**, one **Project Memory**, and one **Cache**.
- **Scan** reads the **Repository**; **Analysis** turns Scan output and **Documentation** into the **Knowledge Graph** and **Project Memory**.
- A **Task** has one **Task Type**, produces one **Compilation** (described by one **Context Score**) and one **AI Request**, and is directed by one **Provider Route** to one **Provider**, which returns one **AI Response**.
- **Configuration** governs **Provider Routes**; the **Security Policy** governs every boundary crossing and produces **Audit Events**.
- **Sessions** contain **Tasks**; **Memory** carries understanding *across* Sessions.
- Everything derived (Graph, Packs, Compilations, Scores, Cache) traces ultimately back to the **Repository**, which the **Developer** owns.

---

## Ownership Rules

Ownership in DevOS is singular and absolute. Every object has exactly one owner, and ownership means responsibility for that object's lifecycle and integrity.

- The **Developer** owns the Workspace, Repositories, Configuration, secrets, and (through the Project) all derived understanding, Memory, and logs.
- The **Project** owns the Knowledge Graph, Project Memory, Cache, Context Packs, Tasks, Scans, Analyses, Security Policy posture, and Audit Events.
- The **Knowledge Graph** owns its Knowledge Nodes, Relationships, and Tags.
- A **Task** owns its Compilation, AI Request, and AI Response.
- A **Compilation** owns its Context Score.

**No shared mutable ownership.** Two owners never share responsibility for the same mutable object. When multiple objects need the same information, they reference a single owned object; they do not co-own it. Ownership never forms a cycle. This is what keeps lifecycles unambiguous and prevents hidden state.

---

## Lifecycle Rules

Every object moves through a defined lifecycle; nothing lives in an undefined state.

- **Creation.** Every object is created by exactly one named creator (a command, an act like Analysis, or the Developer). Derived objects are created from their sources, never hand-authored.
- **Update.** Mutable objects are updated deliberately and incrementally where possible. Immutable objects are never updated in place — change produces a new object.
- **Expiration.** Derived objects tied to a Knowledge version expire when that Knowledge changes; they are marked invalid rather than silently trusted.
- **Deletion.** Derived objects can always be safely deleted because they are reproducible. Owned developer data is deleted only deliberately and, when destructive, with approval.
- **Archiving.** Understanding that is no longer current can be superseded or exported (e.g. Memory) rather than lost; the Repository, as the source of record, is never archived by DevOS.

The governing property: **derived objects are disposable and reproducible; the Repository is the only irreplaceable source of record.**

---

## Immutable Objects

Some objects never change once created. Immutability makes them cacheable, reproducible, and traceable.

- **Context Pack.** Tied to a specific Knowledge version; change produces a new Pack, never a mutation. This guarantees a Pack cannot silently drift from the Knowledge that produced it.
- **Compilation.** A compiled Context for a Task is fixed once produced; the same inputs always reproduce it, and it is attributable to its exact inputs.
- **Context Score.** Describes one Compilation and is fixed with it.
- **AI Request / AI Response.** Each represents a specific moment of exchange and is not edited after the fact; it is recorded as it was.
- **Audit Event.** A record of something that happened; never altered retroactively.

Immutability is why DevOS can cache safely and reason about the past reliably.

---

## Mutable Objects

Other objects are expected to change as the project and the developer's intent evolve:

- **Project** — evolves as understanding grows.
- **Knowledge Graph, Knowledge Node, Relationship, Tag** — updated incrementally as the project changes (change is versioned; superseded content is replaced, not silently mutated in ways that hide history).
- **Project Memory** — refined over time.
- **Configuration** — changed deliberately by the Developer.
- **Security Policy** — posture adjusted deliberately, never weakened silently.
- **Cache** — populated and pruned.

Mutable objects still obey the no-hidden-state rule: every state they can occupy is part of their defined lifecycle.

---

## Derived Objects

Derived objects are generated from other objects and can always be regenerated. They are never authored by hand.

- **Knowledge Graph** — derived from Documentation and the Repository via Analysis.
- **Knowledge Nodes, Relationships, Tags** — derived as part of the Graph.
- **Context Packs** — derived from the Knowledge Graph.
- **Compilation** — derived from Context Packs and Knowledge for a Task.
- **Context Score** — derived from a Compilation.
- **Cache contents** — derived, reproducible copies of other derived objects.

Because derived objects are reproducible, they are always safe to expire, discard, and rebuild. The chain of derivation always terminates at the developer-owned Repository and human-authored Documentation.

---

## Domain Invariants

These statements must always be true. If any is ever false, the system is in an invalid state.

- Every **Project** corresponds to exactly one **Repository**.
- Every **Project** owns exactly one **Knowledge Graph** and exactly one **Project Memory**.
- Every **Knowledge Node** belongs to exactly one **Knowledge Graph**.
- Every **Relationship** connects exactly two **Knowledge Nodes** within one **Graph**.
- Every **Context Pack** belongs to exactly one **Project** and is tied to one **Knowledge version**.
- Every **Task** belongs to exactly one **Project** and has exactly one **Task Type**.
- Every **AI Request** belongs to exactly one **Task** and derives from exactly one **Compilation**.
- Every **AI Response** answers exactly one **AI Request**.
- Every **Compilation** belongs to exactly one **Task** and has exactly one **Context Score**.
- Every object has exactly one owner, and ownership never forms a cycle.
- No secret ever appears in any derived or AI-facing object (Knowledge, Packs, Compilations, Requests, Memory, Cache, Configuration, Audit Events).
- No AI-facing object ever contains raw **Documentation**.
- Every derived object is reproducible from its sources.

---

## Anti-Patterns

These violate the domain philosophy and are forbidden.

- **Shared ownership.** Two owners responsible for the same mutable object. Destroys lifecycle clarity; every object has exactly one owner.
- **Duplicate objects.** The same concept represented twice instead of referenced once. Knowledge lives as shared Nodes; duplication is eliminated structurally.
- **Hidden state.** Meaningful state tracked invisibly or out of band. Every state must be part of a defined lifecycle.
- **Circular ownership.** Ownership loops where objects transitively own each other. Ownership is always a strict hierarchy.
- **Ambiguous lifecycle.** An object that can exist in an undefined or unnamed state. Every object's states are defined.
- **Hand-authored derived objects.** Editing Knowledge, Packs, or Compilations by hand. Derived objects are always generated.
- **Conflating artifacts.** Treating Documentation, Knowledge, and Context as the same thing. They are distinct objects for distinct audiences.
- **Overloaded objects.** One object serving multiple responsibilities. Each object means one thing.

---

## Future Domain Objects

Names reserved now so future growth extends the language coherently rather than redefining it:

- **Agent** — an autonomous or semi-autonomous actor operating over shared, validated Context.
- **Workflow** — a defined multi-Task sequence toward a larger goal.
- **Team** / **Member** — collaboration concepts, if and when they respect local-first and developer ownership.
- **Knowledge Sync** — the reconciliation of Knowledge across environments or members.
- **Cross-Project Memory** — durable understanding reused across a Developer's Projects.
- **Plugin** and **Telemetry** — defined above as reserved (future) objects.

Reserving these names is a commitment: new objects will fit the existing ownership, lifecycle, and invariant rules — never bypass them.

---

## Glossary

- **Analysis** — the act of turning scanned material and Documentation into structured Knowledge.
- **AI Request** — the validated, compiled Context sent to a Provider for a Task.
- **AI Response** — a Provider's returned output, untrusted until validated.
- **Audit Event** — a traceable, secret-free record of a significant or security-relevant action.
- **Cache** — stored, reproducible derived artifacts kept to avoid repeated work.
- **Compilation** — the act and result of compiling Knowledge into task-specific Context.
- **Configuration** — developer-owned, secret-free settings and AI Rules.
- **Context** — the minimal, AI-facing artifact derived from Knowledge; exists for AI.
- **Context Compiler** — the capability that compiles Knowledge into optimized Context.
- **Context Pack** — an immutable, concern-scoped bundle of AI-facing Knowledge.
- **Context Score** — the quality assessment of a generated Context.
- **Developer** — the human user; the highest-trust actor and final authority.
- **Documentation** — human-authored written material; exists for humans; never sent to AI as-is.
- **Knowledge** — structured understanding; exists for DevOS.
- **Knowledge Graph** — the structured source of truth about a Project.
- **Knowledge Node** — one discrete unit of understanding.
- **Project** — DevOS's understanding of one software project; the ownership root for understanding.
- **Project Memory** — durable, developer-owned understanding that persists across Sessions.
- **Provider** — an external, low-trust, replaceable AI model service.
- **Provider Route** — a policy-driven mapping from a Task to a Provider.
- **Relationship** — a typed, explicit connection between Knowledge Nodes.
- **Repository** — the developer's actual source code and history; the irreplaceable source of record.
- **Scan** — an act of reading the Repository within scope to gather material.
- **Security Policy** — the enforced security rules and posture for a Project.
- **Session** — a bounded period of Developer–DevOS interaction; transient.
- **Tag** — a classification applied to Knowledge for relevance.
- **Task** — a single unit of developer intent.
- **Task Type** — the classification of a Task that shapes context and routing.
- **Workspace** — the developer's local environment where DevOS operates.

---

## Golden Domain Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Every entity has one owner.** No shared, ambiguous, or circular ownership.
2. **Every entity has one responsibility.** Objects are never overloaded.
3. **Every relationship is explicit.** If it is not defined here, it does not exist.
4. **No hidden state.** Every state an object can occupy is part of its defined lifecycle.
5. **Documentation belongs to humans.** It is authored for people and never sent to AI as-is.
6. **Context belongs to AI.** Compiled Context is derived, minimal, and disposable.
7. **Knowledge belongs to DevOS.** The Knowledge Graph is the internal source of truth.
8. **Memory belongs to the Project.** Durable understanding is owned by the Project it describes.
9. **Knowledge is never edited manually.** All Knowledge is derived by Analysis.
10. **Context is always derived.** It is generated from Knowledge, never hand-written.
11. **Derived objects are reproducible.** Anything derived can be discarded and rebuilt.
12. **Immutable objects never mutate.** Change produces a new object, never an in-place edit.
13. **Every Task belongs to one Project and has one Task Type.**
14. **Every AI Request belongs to one Task; every AI Response answers one Request.**
15. **Every Knowledge Node belongs to one Graph; every Graph belongs to one Project.**
16. **The Repository is the only irreplaceable source of record.** Everything else can be rebuilt.
17. **No secret ever enters a derived or AI-facing object.**
18. **No AI-facing object ever contains raw Documentation.**
19. **Providers are replaceable and low-trust.** No object couples logic to a specific Provider.
20. **The Developer owns their data and is the final authority.** DevOS is a custodian, never an owner.
21. **The three artifacts are never conflated.** Documentation, Knowledge, and Context are distinct.
22. **Every object has a defined lifecycle.** Nothing exists in an undefined or unnamed state.

---

*This document defines the ubiquitous language of DevOS. It is the single source of truth for every domain concept and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, and `CLI_SPECIFICATION.md`. It defines concepts, ownership, relationships, lifecycles, and constraints — not storage, implementation, or code.*
