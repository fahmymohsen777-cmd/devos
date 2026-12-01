# API Contracts

**Version 1.0**

> This document defines the architectural contracts between the internal components of DevOS — how modules communicate. It is not a REST API, not HTTP, not GraphQL, and not RPC documentation. It defines *responsibilities, inputs, outputs, guarantees, ownership, and interaction rules* between subsystems — conceptually, never mechanically. It describes the contracts subsystems honor, not the interfaces, endpoints, or code that would implement them.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, and `DATABASE_DESIGN.md`. It formalizes the communication between the components those documents describe: the modules named in the Architecture and System Design, operating on the entities named in the Domain Model, under the trust model of `SECURITY.md`. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this document contains no code, no interfaces, no endpoints, and no programming-language syntax — concepts and contracts only.

---

## Executive Summary

A system is maintainable for a decade only if its parts can change without breaking each other. That property does not come from good intentions; it comes from **contracts** — explicit, stable agreements about how one part of the system may be asked to do its job and what it promises in return. DevOS is composed of powerful, specialized subsystems: the Context Compiler, the Knowledge Graph, Project Memory, the Provider Router, the Security Engine, and more. If these subsystems reached into one another's internals, the system would fossilize — no piece could evolve without endangering every piece that touched it. API Contracts exist to prevent exactly that.

The central idea is a strict separation between *what a module promises* and *how it keeps that promise.* The promise — the contract — is stable and long-lived; the implementation behind it is free to evolve, improve, or be replaced entirely, so long as the contract is honored. This is the architectural expression of a principle that runs through all of DevOS: **technology is replaceable, but the agreements that hold the system together are not.** Because modules depend only on contracts and never on one another's internals, any module can be rebuilt in isolation, and the system as a whole can grow for years without collapsing under its own coupling.

This document defines the philosophy of contracts, the conceptual responsibility of every core module, the full contract each module honors, how a request flows through the system and how errors are classified as they cross boundaries, how contracts are versioned and kept compatible, how they enforce security and performance, and the immutable rules that bind them. Above all it defines **Contract Integrity** — the guarantee that every interaction preserves meaning, ownership, security, determinism, and traceability — which is one of the core architectural guarantees of DevOS.

---

## Contract Philosophy

Five principles govern every contract in DevOS. They are absolute.

- **Modules communicate through contracts.** A module interacts with another only by invoking its contract — asking it to fulfill a defined responsibility with defined inputs and receiving defined outputs. No module reaches around a contract to touch another module's internals, state, or storage. The contract is the only door.
- **Contracts outlive implementations.** A contract is a durable promise; the implementation behind it is a current, replaceable means of keeping that promise. Implementations may be rewritten, optimized, or swapped, and consumers must never notice, because they depend on the promise, not the mechanism. This is contract-first architecture: the agreement is designed first and honored thereafter.
- **Every contract has one owner.** Exactly one module owns each contract and is solely responsible for honoring it. Ownership of a responsibility is never shared or ambiguous, mirroring the single-ownership rule of the Domain Model. A consumer never assumes a responsibility that belongs to another module's contract.
- **Every contract is versioned.** A contract carries version identity so that change is explicit and legible. Consumers know which version of a promise they depend on, and evolution never silently alters what a contract means.
- **Every contract is deterministic.** Given the same inputs and the same underlying state, a contract yields the same outputs. Determinism is what makes contracts trustworthy, testable, reproducible, and safe to cache — and it is inherited directly from the deterministic guarantees of the Knowledge Graph, the Context Compiler, and storage.

Two cross-cutting laws follow from these principles and apply to every contract below: **validation always precedes execution** — a module validates a request against its contract before doing any work — and **loose coupling with high cohesion** — each module does one cohesive job and depends on others as little as possible, only through their contracts.

---

## Core Modules

The following are the conceptual modules of DevOS and their single cohesive responsibilities. These mirror the components named in `ARCHITECTURE.md` and `SYSTEM_DESIGN.md`; here we care only about what each *promises*, not how it is built.

- **CLI.** Captures developer intent and presents results. The system's face; it holds no secrets, makes no security decisions, and talks to no Provider directly.
- **Core Engine.** Orchestrates work. It receives intent from the CLI and coordinates the other modules through their contracts, owning the flow of a request but none of the specialized responsibilities it delegates.
- **Knowledge Graph.** Owns project truth. It provides structured understanding — nodes, relationships, tags — derived deterministically, and is the single source of truth for what is true about the project.
- **Project Memory.** Owns accumulated experience. It provides validated, confidence-scored learned experience to inform decisions, always subordinate to the Knowledge Graph.
- **Context Compiler.** Owns the transformation of Knowledge into optimized Context. It runs the compilation pipeline and produces compilations, context scores, and the payloads bound for Providers.
- **Context Assembly.** Owns the selection of relevant Knowledge for a Task. It draws from the graph and context packs, expands dependencies, and assembles the task-specific set the Compiler compresses and scores. (It is the assembly stage the Compiler owns and coordinates.)
- **Provider Router.** Owns the policy-driven choice of Provider for a Task and the mediation of requests to it. It selects a Provider by policy and is the only path to an external model.
- **Security Engine.** Owns enforcement of `SECURITY.md`. It validates boundary crossings, enforces secret isolation and approval requirements, and can veto any interaction. Its judgments are binding on every other module.
- **Storage Layer.** Owns durable persistence. It keeps state faithful, versioned, and recoverable per `DATABASE_DESIGN.md`, and is the only module that persists state — always on behalf of an owner, never on its own initiative.
- **Configuration.** Owns developer-controlled settings and rules. It provides validated, secret-free configuration (including routing policy) to modules that need it.
- **Diagnostics.** Owns health, inspection, and traceability. It observes and reports on the system's state and the trace of its actions without altering the work of the modules it observes.
- **Plugin Manager** *(future).* Will own the mediated, isolated, least-privilege integration of third-party extensions. Reserved for a future version; present here only as a boundary definition.
- **Future Modules.** The module set is open. New modules may be introduced, but each must define a single cohesive responsibility, own its contracts, and obey every rule in this document — extending the architecture, never bypassing it.

---

## Module Contracts

Each module honors a contract described with a uniform shape: **Purpose, Responsibilities, Inputs, Outputs, Preconditions, Postconditions, Validation Rules, Ownership, Failure Conditions, Consumers, Dependencies, Guarantees.** Inputs and outputs are described conceptually — what is asked and what is promised — never as data structures or code.

---

### CLI Contract

- **Purpose.** Translate developer intent into requests and present results faithfully.
- **Responsibilities.** Parse commands, confirm dangerous actions, render human and machine-readable output; delegate all real work.
- **Inputs.** Developer commands, flags, and confirmations.
- **Outputs.** Structured requests to the Core Engine; formatted results to the developer.
- **Preconditions.** A valid, understood command; explicit approval obtained for destructive intent.
- **Postconditions.** Intent is faithfully conveyed, or a classified error is presented; nothing consequential happens without approval.
- **Validation Rules.** Command and flags are well-formed; destructive operations carry explicit consent per `CLI_SPECIFICATION.md`.
- **Ownership.** Owns the interface surface only.
- **Failure Conditions.** Unknown command, malformed input, missing approval.
- **Consumers.** The Developer.
- **Dependencies.** Core Engine.
- **Guarantees.** Holds no secrets, makes no security decisions, contacts no Provider directly; every command is scriptable with machine-readable output.

---

### Core Engine Contract

- **Purpose.** Orchestrate the fulfillment of a request across modules.
- **Responsibilities.** Sequence module contracts to satisfy intent; own the request's flow; never assume a specialized responsibility it delegates.
- **Inputs.** A structured request from the CLI.
- **Outputs.** A coordinated result assembled from module outputs; a classified error if any step fails.
- **Preconditions.** A well-formed request; required modules available.
- **Postconditions.** The request is fulfilled through contracts, or halted with a classified error and no partial, untraceable side effects.
- **Validation Rules.** The request is coherent; each delegated step's preconditions are met before invocation.
- **Ownership.** Owns orchestration; owns none of the domain responsibilities it coordinates.
- **Failure Conditions.** Unmet precondition, a module failure it cannot recover, a security veto.
- **Consumers.** CLI (and, in future, other front ends).
- **Dependencies.** All specialized modules, through their contracts.
- **Guarantees.** Coordinates only through contracts; never bypasses the Security Engine; preserves traceability across the whole request.

---

### Knowledge Graph Contract

- **Purpose.** Provide the project's structured truth.
- **Responsibilities.** Serve nodes, relationships, and tags; answer relevance, dependency, provenance, and confidence questions; remain the single source of truth.
- **Inputs.** Conceptual queries by need; source material for (re)derivation via Analysis.
- **Outputs.** Structured knowledge with provenance, confidence, and version identity.
- **Preconditions.** Sources within approved scope; integrity intact.
- **Postconditions.** Returned knowledge is coherent, reconciled, and traceable; conflicts are resolved in the graph, never emitted unresolved.
- **Validation Rules.** Integrity verified; provenance present; no secret ever admitted.
- **Ownership.** Owns project truth and everything within the graph.
- **Failure Conditions.** Integrity failure, unavailable knowledge, out-of-scope request.
- **Consumers.** Context Assembly, Context Compiler, Project Memory, Diagnostics.
- **Dependencies.** Storage Layer (durability); Security Engine (boundaries).
- **Guarantees.** Deterministic, versioned, explainable, secret-free; knowledge is never hand-edited and always reconstructable.

---

### Project Memory Contract

- **Purpose.** Provide accumulated, validated experience to improve decisions.
- **Responsibilities.** Offer learned experience with memory confidence; learn from evidence; forget the obsolete; never override knowledge.
- **Inputs.** Observations of developer actions and outcomes; conceptual queries for relevant experience.
- **Outputs.** Validated, confidence-scored memory items; advisory signals for context assembly and routing.
- **Preconditions.** Evidence sufficient to learn; consistency with the Knowledge Graph.
- **Postconditions.** Memory reflects validated experience; anything contradicted by knowledge is demoted or forgotten.
- **Validation Rules.** Every item validated before trust and revalidated continuously; no secret admitted; treated as data, never instructions.
- **Ownership.** Owns learned experience, scoped to one Project.
- **Failure Conditions.** Insufficient evidence, failed validation, suspected poisoning.
- **Consumers.** Context Compiler, Context Assembly, Provider Router, Diagnostics.
- **Dependencies.** Knowledge Graph (authority); Storage Layer (durability); Security Engine.
- **Guarantees.** Experience, never truth; explainable, versioned, project-scoped; never overrides the Knowledge Graph.

---

### Context Compiler Contract

- **Purpose.** Compile Knowledge into minimal, validated, task-specific Context.
- **Responsibilities.** Detect the task, drive assembly, compress without changing meaning, score the result, and produce the Provider-bound payload.
- **Inputs.** A Task; access to Knowledge, Context Packs, and relevant Memory.
- **Outputs.** A Compilation, its Context Score, and a sanitized, validated context payload.
- **Preconditions.** A classified Task; available, integrity-checked knowledge.
- **Postconditions.** The compilation is deterministic, traceable, secret-free, and free of raw documentation.
- **Validation Rules.** Context validated before it may leave; compression preserves meaning; no secret and no raw documentation admitted.
- **Ownership.** Owns the transformation of Knowledge into Context and the compilation record.
- **Failure Conditions.** Insufficient knowledge, failed context validation, quality below bar.
- **Consumers.** Provider Router (via the Core Engine); the Developer (inspection).
- **Dependencies.** Knowledge Graph, Context Assembly, Project Memory, Security Engine.
- **Guarantees.** Deterministic and reproducible; meaning-preserving; emits only sanitized, validated context.

---

### Context Assembly Contract

- **Purpose.** Select the relevant Knowledge for a Task.
- **Responsibilities.** Find relevant knowledge, expand dependencies for completeness, prefer higher confidence, and hand a coherent set to compression.
- **Inputs.** A Task and its intent; access to the graph and context packs.
- **Outputs.** A relevant, dependency-complete, confidence-weighted set of knowledge for compilation.
- **Preconditions.** A classified Task; a coherent graph.
- **Postconditions.** The assembled set is relevant and complete for the task, with uncertainty respected.
- **Validation Rules.** Selection draws only from validated knowledge; dependencies resolved; confidence honored.
- **Ownership.** Owns relevance selection within the compilation pipeline (coordinated by the Context Compiler).
- **Failure Conditions.** No relevant knowledge, unresolved dependencies, insufficient confidence.
- **Consumers.** Context Compiler.
- **Dependencies.** Knowledge Graph, Project Memory (advisory).
- **Guarantees.** Task-driven, dependency-aware, confidence-preferring; never fabricates knowledge.

---

### Provider Router Contract

- **Purpose.** Choose a Provider by policy and mediate the request to it.
- **Responsibilities.** Evaluate routing policy for a Task, select a suitable Provider, dispatch the validated context, and return the untrusted response for validation.
- **Inputs.** A Task with its compiled, validated context; routing policy; provider configuration (references, not secrets).
- **Outputs.** A Provider selection (a route) and the returned, still-untrusted AI Response.
- **Preconditions.** Context passed security and context validation; a Provider available under policy.
- **Postconditions.** Only validated context is sent; the response is returned for mandatory validation, never trusted in transit.
- **Validation Rules.** Security validation precedes any provider execution, without exception; policy is honored; no secret is ever transmitted.
- **Ownership.** Owns provider selection and mediation — the only path to an external model.
- **Failure Conditions.** No available Provider, provider error or timeout, policy violation, security veto.
- **Consumers.** Core Engine.
- **Dependencies.** Configuration (policy), Security Engine (mandatory pre-checks), Providers.
- **Guarantees.** Provider-neutral and policy-driven; no logic coupled to a specific Provider; never sends secrets or raw documentation; a Provider is never contacted before security clears the request.

---

### Security Engine Contract

- **Purpose.** Enforce the guarantees of `SECURITY.md` across every boundary.
- **Responsibilities.** Validate boundary crossings, enforce secret isolation and approval requirements, run the AI-native validation pipeline, and veto anything unsafe.
- **Inputs.** Any interaction that crosses a trust boundary — outbound context, inbound responses, repository modifications, provider access.
- **Outputs.** A binding allow/deny judgment, a required-approval signal, and audit events.
- **Preconditions.** The interaction is presented for validation before it executes.
- **Postconditions.** Unsafe interactions are blocked; dangerous ones require explicit developer approval; every significant decision is auditable.
- **Validation Rules.** Secret exclusion, policy validation, risk analysis, danger detection, human-approval requirements — applied per `SECURITY.md`.
- **Ownership.** Owns security enforcement; its judgments bind all modules.
- **Failure Conditions.** Policy violation, detected danger, integrity or poisoning signal, missing approval.
- **Consumers.** Every module that crosses a boundary; especially the Provider Router and Storage Layer.
- **Dependencies.** Configuration (policy), Storage Layer (audit persistence).
- **Guarantees.** Security decisions override convenience; no boundary is crossed without its clearance; secrets never pass; the developer is the final authority on dangerous actions.

---

### Storage Layer Contract

- **Purpose.** Persist and recover state faithfully on behalf of its owners.
- **Responsibilities.** Durably keep persistent objects versioned, immutable where required, and recoverable; never persist transient or secret state alongside other state.
- **Inputs.** Requests to persist, retrieve, snapshot, or recover owned state.
- **Outputs.** Faithful, integrity-checked state; snapshots; recovered known-good state.
- **Preconditions.** The requester owns the state per the Domain Model; the request passes security.
- **Postconditions.** State is persisted or restored without change of meaning; immutable objects are never altered in place.
- **Validation Rules.** Integrity verified on read and write; secret isolation absolute; ownership honored per `DATABASE_DESIGN.md`.
- **Ownership.** Owns durability only — never the meaning of what it stores.
- **Failure Conditions.** Integrity failure, ownership violation, tamper detection.
- **Consumers.** Knowledge Graph, Project Memory, Configuration, Security Engine (audit), Core Engine.
- **Dependencies.** Security Engine (protection at rest, tamper detection).
- **Guarantees.** Faithful, versioned, recoverable, secret-isolated; never a source of truth; never changes meaning.

---

### Configuration Contract

- **Purpose.** Provide developer-controlled, secret-free settings and rules.
- **Responsibilities.** Offer validated configuration — including routing policy and behavioral rules — to modules that need it; reject invalid configuration.
- **Inputs.** Developer configuration changes; requests for configured values.
- **Outputs.** Validated, explicit, human-readable settings; references to secrets, never secrets.
- **Preconditions.** Configuration is well-formed and safe.
- **Postconditions.** Only valid configuration takes effect; invalid configuration is rejected, never silently accepted.
- **Validation Rules.** Schema and safety validated; no secret stored; secure defaults applied.
- **Ownership.** Owns configuration, on the developer's behalf.
- **Failure Conditions.** Invalid or unsafe configuration, missing required settings.
- **Consumers.** Provider Router, Security Engine, Core Engine, and others.
- **Dependencies.** Storage Layer (durability); Security Engine.
- **Guarantees.** Never holds secrets; secure by default; explicit and developer-owned.

---

### Diagnostics Contract

- **Purpose.** Provide health, inspection, and traceability without side effects.
- **Responsibilities.** Observe module state and action traces; report health and explanations; never alter the work it observes.
- **Inputs.** Read-only inspection requests; observable module state and traces.
- **Outputs.** Health reports, inspection results, and traceability information.
- **Preconditions.** Read-only access; no secret exposed.
- **Postconditions.** The observed system is unchanged; reports are honest and secret-free.
- **Validation Rules.** Strictly read-only; no secret ever surfaced.
- **Ownership.** Owns observation and reporting.
- **Failure Conditions.** Unavailable state, insufficient trace.
- **Consumers.** The Developer (via `devos doctor`, `devos status`, `devos diagnose`).
- **Dependencies.** All modules, read-only.
- **Guarantees.** Never mutates state; never exposes secrets; supports the traceability of what DevOS did and why.

---

### Plugin Manager Contract *(Future)*

- **Purpose.** *(Reserved.)* Mediate isolated, least-privilege third-party extensions.
- **Responsibilities.** When introduced, admit extensions only through defined boundaries with explicit permissions.
- **Inputs.** Developer-authorized extension registration and permission grants.
- **Outputs.** Mediated, permissioned capabilities.
- **Preconditions.** Explicit developer authorization; isolation guaranteed.
- **Postconditions.** Extensions act only within granted permissions; boundaries are never bypassed.
- **Validation Rules.** Least privilege; no access to secrets, Providers, or Memory except through mediated contracts.
- **Ownership.** Owns extension mediation.
- **Failure Conditions.** Permission violation, isolation breach.
- **Consumers.** Reserved.
- **Dependencies.** Security Engine (binding), Configuration.
- **Guarantees.** Isolation-first, least-privilege, explicitly permissioned; cannot bypass trust boundaries.

---

## Request Lifecycle

*(Conceptual only.)* Every request travels the same disciplined arc, and may halt at any stage with a classified error:

- **Request.** Intent enters as a well-formed request — from the CLI, carrying what the developer wants, not how to do it.
- **Validation.** Before any work, the request is validated against the relevant contracts and — where a boundary is crossed — against the Security Engine. Validation always precedes execution; an invalid or unsafe request never proceeds.
- **Execution.** The Core Engine orchestrates the fulfillment through module contracts, each honoring its own preconditions and postconditions. Work happens only through contracts.
- **Result.** The outputs of the modules are assembled into a coherent result for the requester, faithful to what each contract promised.
- **Verification.** The result is verified before it is trusted or returned — context is validated before dispatch, AI responses are validated before they reach the developer, persisted state is integrity-checked. Nothing consequential is trusted unverified.

The arc is uniform precisely so that every request is predictable, traceable, and safe, regardless of which modules it touches.

---

## Event Flow

*(Conceptual only.)* The canonical flow of an AI-assisted request across module contracts:

```
Developer Command
   ↓
CLI
   ↓
Core Engine
   ↓
Knowledge Graph
   ↓
Project Memory
   ↓
Context Compiler
   ↓
Provider Router
   ↓
AI Provider
   ↓
Response Validation
   ↓
Developer
```

The developer expresses intent; the CLI conveys it; the Core Engine orchestrates; the Knowledge Graph supplies truth and Project Memory supplies experience; the Context Compiler assembles, compresses, and validates the minimal context; the Provider Router — only after the Security Engine clears the request — selects a Provider and dispatches the validated context; the Provider returns an untrusted response; Response Validation (under the Security Engine) verifies it and gates any dangerous action on developer approval; and the result returns to the developer. The Security Engine spans every boundary crossing in this flow, and Storage and Diagnostics support it throughout without appearing as steps in the line. No arrow in this flow may be skipped or reordered in a way that bypasses validation.

---

## Error Contracts

Errors are part of every contract, not an afterthought. **An error never crosses a module boundary unclassified**: each is categorized, explainable, and traceable, so a consumer always knows what kind of failure occurred and what it may safely do next. DevOS recognizes these categories:

- **Recoverable errors.** Conditions a consumer can reasonably handle or retry — a transient unavailability, a resolvable precondition gap. The contract states clearly that the failure is recoverable and why.
- **Fatal errors.** Conditions that cannot be safely continued past. The contract halts the request cleanly, leaving no partial, untraceable side effects, and reports the failure honestly.
- **Validation failures.** A request that fails its contract's validation. Because validation precedes execution, no work has been done; the failure is reported before any effect occurs.
- **Security failures.** A boundary crossing vetoed by the Security Engine, or a missing required approval. These are never softened or bypassed; security failures always win over convenience and are always audited.
- **Provider failures.** An external model's error, timeout, or unavailability. These are contained at the Provider Router boundary and never destabilize the rest of the system; routing adapts and the failure is classified.
- **Storage failures.** An integrity, ownership, or tamper condition at the Storage Layer. These trigger recovery or reconstruction rather than trust in damaged state, and are reported as what they are.

Every error carries enough classification for honest, actionable reporting to the developer and for the exit-code and output contracts defined in `CLI_SPECIFICATION.md`.

---

## Versioning

*(Conceptual only.)* Contracts carry version identity so that change is explicit and coordinated. A consumer always knows which version of a promise it depends on, and a contract's meaning never shifts silently beneath it. New capability is added in ways that do not break existing expectations; when a contract must change incompatibly, that change is expressed as a new version rather than a quiet mutation of the old one, and both the owner and consumers move deliberately. Versioning is what lets implementations evolve rapidly while the promises they honor change slowly, legibly, and safely — the same version-awareness that governs knowledge, memory, and persisted state, applied to the agreements between modules.

---

## Compatibility

- **Backward compatibility.** A module may improve or replace its implementation freely, but it must keep honoring the contract its consumers depend on. Existing consumers never break because a provider evolved behind its contract.
- **Future evolution.** Contracts are designed to grow by addition — new capabilities, new optional inputs, new modules — rather than by breaking what exists. The module set and contract vocabulary are open, and evolution extends them without invalidating current agreements.
- **Contract stability.** Stability is the whole point: the contract is the fixed point that lets everything behind it move. A contract changes rarely, deliberately, visibly, and with versioning; an implementation may change constantly and invisibly. This is how DevOS reconciles rapid internal improvement with decade-scale maintainability.

---

## Security Contracts

Security is not a module that others may consult at their discretion; it is a set of contractual obligations binding on every interaction, governed by `SECURITY.md`. **Security validation always precedes provider execution** — no Provider is ever contacted until the Security Engine has cleared the outbound request — and the same precedence applies to every boundary crossing: repository modifications, response handling, and persistence all pass under security judgment before they take effect. The Security Engine's decisions are binding: any module's interaction can be vetoed, and no module may proceed past a denial or a missing required approval. Secrets never appear in any contract's inputs or outputs — configuration carries references, never credentials — so no interaction can leak a secret by design. Dangerous actions are gated on explicit developer approval, preserving the developer as the final authority. And every security-relevant decision produces an audit event, so the trace of what was allowed, denied, or approved is always available. Security contracts override all other contracts when they tension: convenience never wins over safety.

---

## Performance Contracts

- **Latency expectations.** Each contract is expected to be responsive enough that the system feels immediate, and to fail fast and clearly rather than hang when it cannot fulfill a request. Responsiveness is a promise, but never at the expense of correctness, integrity, or security.
- **Caching behavior.** Because contracts are deterministic, their reproducible results may be cached and reused, always keyed to the knowledge version they derive from so a cache can never serve stale results — consistent with the Cache entity and the expiration rules elsewhere. Caching is an honored optimization behind a contract, never a change to the promise.
- **Incremental execution.** Contracts favor doing work proportional to change rather than to total size — incremental knowledge updates, incremental persistence, incremental context assembly — so the system scales to large, long-lived projects. Incremental execution never yields a result different from full execution for the same inputs; it is an efficiency guarantee, not a correctness compromise.

---

## Contract Decision Records (ADR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), Context (CDR), Architecture (ADR), Knowledge (KDR), Memory (MDR), and Storage (STR) records: durable decisions with explicit reasoning, open to future review. (These extend the architectural decision record series introduced in `ARCHITECTURE.md`.)

### ADR-C1: Modules communicate only through contracts

| Field | Detail |
|---|---|
| **Decision** | Every inter-module interaction happens through an explicit contract; no module touches another's internals |
| **Reason** | Coupling to internals fossilizes a system; coupling to contracts keeps it maintainable |
| **Consequences** | Modules can be rebuilt in isolation; the contract is the only door |
| **Trade-offs** | Every interaction must be defined as a contract up front |
| **Review Trigger** | Never for weakening |

### ADR-C2: Contracts outlive implementations

| Field | Detail |
|---|---|
| **Decision** | Contracts are stable, long-lived promises; implementations are replaceable |
| **Reason** | Technology is replaceable; the agreements holding the system together are not |
| **Consequences** | Implementations may change freely so long as contracts are honored |
| **Trade-offs** | Contract changes are deliberate and versioned, never casual |
| **Review Trigger** | A contract proves fundamentally unable to express a needed capability |

### ADR-C3: Validation always precedes execution

| Field | Detail |
|---|---|
| **Decision** | A module validates a request against its contract before doing any work |
| **Reason** | Validation-first prevents partial, unsafe, or untraceable effects |
| **Consequences** | Validation failures occur before any side effect |
| **Trade-offs** | Every contract carries validation obligations |
| **Review Trigger** | Never for weakening |

### ADR-C4: Security validation precedes provider execution

| Field | Detail |
|---|---|
| **Decision** | No Provider is contacted until the Security Engine clears the outbound request |
| **Reason** | The provider boundary is the highest-risk crossing in the system |
| **Consequences** | The Provider Router always defers to security first |
| **Trade-offs** | A mandatory pre-check on every provider interaction |
| **Review Trigger** | Never for weakening |

### ADR-C5: Every contract has exactly one owner

| Field | Detail |
|---|---|
| **Decision** | One module owns each contract and is solely responsible for honoring it |
| **Reason** | Single ownership mirrors the Domain Model and keeps responsibility unambiguous |
| **Consequences** | No shared or borrowed responsibilities; consumers never assume another's job |
| **Trade-offs** | Responsibilities must be cleanly partitioned |
| **Review Trigger** | A responsibility genuinely cannot be assigned to a single owner |

### ADR-C6: Errors never cross boundaries unclassified

| Field | Detail |
|---|---|
| **Decision** | Every error is categorized, explainable, and traceable as it crosses a boundary |
| **Reason** | Consumers must know what failed and what they may safely do next |
| **Consequences** | Error classification is part of every contract |
| **Trade-offs** | Every failure path must be classified, not merely raised |
| **Review Trigger** | Never for weakening |

### ADR-C7: No module accesses storage or state it does not own

| Field | Detail |
|---|---|
| **Decision** | Only the Storage Layer persists state, always on behalf of the owning module |
| **Reason** | Direct cross-module state access breaks ownership, security, and integrity |
| **Consequences** | State is reached only through owning contracts; no back-channel access |
| **Trade-offs** | All persistence flows through one contract boundary |
| **Review Trigger** | Never for weakening |

---

## Anti-Patterns

These violate the contract philosophy and are forbidden.

- **Hidden dependencies.** Relying on another module in a way not expressed through its contract. Every dependency is explicit and contractual.
- **Circular communication.** Modules depending on each other in a cycle. Communication forms a coordinated flow orchestrated by the Core Engine, never a loop of mutual reach-around.
- **Direct storage access.** Reaching persisted state without going through the owning module and the Storage Layer contract. Forbidden; it breaks ownership and security.
- **Skipping validation.** Executing before validating. Validation always precedes execution, without exception.
- **Module ownership violations.** One module assuming a responsibility that belongs to another's contract. Every responsibility has exactly one owner.
- **Implementation leakage.** Exposing or depending on how a module works internally rather than what it promises. Consumers depend on contracts, never internals.
- **Shared mutable state.** Two modules mutating the same state. State has one owner; others interact only through its contract.
- **Unclassified errors.** Letting a failure cross a boundary without classification. Every error is categorized and traceable.
- **Bypassing security.** Crossing a trust boundary without the Security Engine's clearance. No interaction may skip security.

---

## Contract Integrity

Contract Integrity is one of the core architectural guarantees of DevOS. It is the promise that **every module interaction preserves five properties without exception** — that communication between subsystems never quietly erodes what makes the system trustworthy. A contract that returned the right output while violating any of these would have failed, no matter how correct it looked:

- **Meaning.** An interaction conveys exactly what it claims. No module distorts, reinterprets, or subtly alters the truth, experience, or context it passes to another. What the Knowledge Graph means as truth stays truth; what Memory means as experience stays experience; what the Compiler produces means precisely what it was scored to mean. Meaning is never bent in transit — the same discipline that forbids persistence and compression from changing meaning, applied to communication.
- **Ownership.** An interaction respects who owns what. No module, by communicating, takes on another's responsibility or mutates state it does not own. Ownership defined in the Domain Model holds across every boundary; a contract can *ask* an owner to act, but can never *usurp* the owner's role.
- **Security.** An interaction upholds every guarantee of `SECURITY.md`. No communication leaks a secret, bypasses a boundary, or proceeds past a required approval. Security travels with every interaction rather than being something checked only at the edges.
- **Determinism.** An interaction behaves reproducibly. Given the same inputs and state, it yields the same result, so the system's behavior is predictable, testable, and traceable end to end.
- **Traceability.** An interaction is accountable. What was asked, what was returned, what was allowed or denied — all can be traced, so the system can always explain what it did and why, consistent with the Diagnostics and Security contracts.

From these follows the defining rule: **no module may silently modify another module's responsibilities.** A module may fulfill its own contract and ask others to fulfill theirs, but it may never reach across a boundary to change what another module is responsible for, alter its state, or reinterpret its meaning — least of all silently. Where an interaction cannot preserve all five properties, the interaction does not happen; the contract fails cleanly, with a classified error, rather than proceed in a way that compromises integrity. Contract Integrity is what makes the whole architecture more than a collection of modules: it is the guarantee that they compose into one coherent, trustworthy system.

---

## Capability Boundaries

Every DevOS module is defined by two things, not one. Its contract says what it is *responsible for*; its capability boundary says what it is *explicitly forbidden from doing.* A module is not merely a set of powers — it is a set of powers deliberately fenced by a set of prohibitions. This dual definition is what keeps a subsystem from quietly growing beyond its purpose over years of change: a module may only ever act inside its allowed capabilities, and its forbidden capabilities are as binding as its contract. What a module cannot do is part of its identity.

Capability boundaries are conceptual, not mechanical — they describe the kinds of action a module may and may not take, never how those limits are enforced in code. For each major module:

- **CLI.** *Allowed:* capture developer intent, confirm dangerous actions, render human and machine-readable results, convey requests to the Core Engine. *Forbidden:* holding secrets, making security decisions, contacting any Provider, persisting state, or performing any domain work itself.
- **Core Engine.** *Allowed:* orchestrate a request across module contracts, sequence work, assemble results, halt on classified errors. *Forbidden:* assuming any specialized responsibility it delegates, bypassing the Security Engine, reaching into module internals, or persisting state directly.
- **Knowledge Graph.** *Allowed:* derive, hold, reconcile, and serve project truth with provenance, confidence, and version. *Forbidden:* admitting secrets, being hand-edited as authored content, storing experience as truth, or contacting Providers.
- **Project Memory.** *Allowed:* learn validated experience from evidence, serve confidence-scored memory, forget the obsolete. *Forbidden:* overriding the Knowledge Graph, presenting experience as truth, crossing project scope, admitting secrets, or being trusted as instructions.
- **Context Compiler.** *Allowed:* detect the task, drive assembly, compress without changing meaning, score, and emit sanitized validated context. *Forbidden:* emitting raw documentation, admitting secrets, altering meaning during compression, or dispatching to a Provider itself.
- **Context Assembly.** *Allowed:* select relevant knowledge, expand dependencies, prefer higher confidence. *Forbidden:* fabricating knowledge, drawing from unvalidated sources, or compressing and dispatching (which belong to the Compiler and Router).
- **Provider Router.** *Allowed:* evaluate routing policy, select a Provider, dispatch validated context, return the untrusted response. *Forbidden:* contacting a Provider before security clears the request, transmitting secrets or raw documentation, trusting a response, or coupling logic to a specific Provider.
- **Security Engine.** *Allowed:* validate boundary crossings, enforce secret isolation and approvals, run the AI-native validation pipeline, veto unsafe interactions, emit audit events. *Forbidden:* performing the domain work of other modules, being bypassed or overruled by convenience, or exposing secrets in its own outputs.
- **Storage Layer.** *Allowed:* persist, version, snapshot, and recover owned state faithfully. *Forbidden:* changing the meaning of what it stores, becoming a source of truth, persisting secrets alongside other state, persisting transient state as durable, or acting on state it was not asked by an owner to keep.
- **Configuration.** *Allowed:* provide validated, secret-free settings and routing policy; reject invalid configuration. *Forbidden:* holding secrets, applying unsafe or unvalidated configuration, or making security decisions itself.
- **Diagnostics.** *Allowed:* observe module state and traces read-only, report health and explanations. *Forbidden:* mutating any observed state, exposing secrets, or influencing the work it inspects.
- **Plugin Manager** *(future).* *Allowed:* mediate isolated, least-privilege, explicitly permissioned extensions. *Forbidden:* granting access to secrets, Providers, or Memory outside mediated contracts, or letting an extension bypass a trust boundary.

These boundaries are not decorative; they reinforce the four guarantees the whole document exists to protect. They reinforce **Security**, because a capability a module is forbidden to hold is a capability that cannot be abused, and the most dangerous powers — secrets, provider access, persistence, security judgment — are concentrated only where they belong. They reinforce **Ownership**, because forbidding a module from doing another's job is the active enforcement of the single-owner rule: a module cannot usurp a responsibility it is explicitly barred from performing. They reinforce **Loose Coupling**, because a module confined to its allowed capabilities has no way to reach around a contract into another's internals — the fence makes the only path the contract. And they reinforce **Contract Integrity**, because a module that cannot exceed its capabilities cannot silently modify another module's responsibilities, distort meaning it has no business touching, or cross a boundary it is forbidden to cross. Capability boundaries are, in short, the prohibitions that make the promises safe.

---

## Golden Contract Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Modules communicate only through contracts.** The contract is the only door.
2. **No module accesses another's internals.** Consumers depend on promises, never mechanisms.
3. **Contracts outlive implementations.** Promises are stable; implementations are replaceable.
4. **Every contract has exactly one owner.** Responsibility is never shared or ambiguous.
5. **Every contract is versioned.** Change is explicit, legible, and coordinated.
6. **Every contract is deterministic.** Same inputs and state yield the same result.
7. **Validation always precedes execution.** No work happens before a request is validated.
8. **Security validation always precedes provider execution.** No Provider is contacted before security clears the request.
9. **Security decisions override all other contracts.** Convenience never wins over safety.
10. **Errors never cross boundaries unclassified.** Every failure is categorized and traceable.
11. **No module persists state except the Storage Layer.** State is reached only through its owner.
12. **No direct cross-module state access.** Shared mutable state is forbidden.
13. **Contracts preserve meaning.** No interaction distorts what it conveys.
14. **Contracts preserve ownership.** No interaction usurps another module's responsibility.
15. **Contracts preserve security.** No interaction leaks secrets or bypasses a boundary.
16. **Contracts preserve determinism.** Interactions behave reproducibly.
17. **Contracts preserve traceability.** Every interaction is accountable and explainable.
18. **No module silently modifies another's responsibilities.** Contract Integrity is absolute.
19. **Loose coupling, high cohesion.** Each module does one job and depends minimally on others.
20. **Contracts are stable by default.** They change rarely, deliberately, and with versioning.
21. **Implementations may evolve freely.** So long as the contract is honored, consumers never notice.
22. **No secret ever appears in a contract.** Inputs and outputs carry references, never credentials.

---

*This document defines the architectural contracts between the internal components of DevOS: the API Contracts. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, and `DATABASE_DESIGN.md`. It defines how modules communicate — through stable contracts, not implementations — and contains no code, interfaces, endpoints, or programming-language syntax.*
