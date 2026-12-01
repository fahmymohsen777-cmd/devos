# AI Context Engine

**Version 1.0**

> This is the core intellectual-property document of DevOS. It is a technical whitepaper, not product documentation and not marketing. It defines the AI Context Engine — the technology that makes DevOS fundamentally different from traditional AI coding assistants — for the engineers, researchers, contributors, and reviewers who will build on it.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, and `SECURITY.md`. Where those documents establish *why DevOS exists*, *what it must be*, *how it is organized*, *how its parts communicate*, *how decisions are made*, *which technologies were chosen*, and *how DevOS thinks about security*, this document explains how all of them converge inside a single subsystem: the Context Engine. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this whitepaper defines concepts and contracts only. It contains no implementation details, no algorithms, and no code. Technology is replaceable; the ideas below are the durable IP.

---

## Mission

The mission of the AI Context Engine is **not** to talk to AI models. Talking to models is the easy, commoditized part of the problem, and it is deliberately pushed to the edge of the system.

The mission of the Context Engine is:

1. **Understand a software project more deeply than any model would from raw inputs.**
2. **Then prepare the minimum, highest-quality context that a task actually requires.**

The AI model is only the final consumer of that context. The intelligence of DevOS does not live in the model; it lives in the Context Engine that decides *what the model should ever be allowed to see.* A model is interchangeable. The understanding that precedes it is not.

---

## Core Philosophy

Three artifacts, three audiences, three purposes — and they are **not the same thing**:

- **Documentation exists for humans.** It is authored to be read, trusted, and maintained by people. Its quality metric is human clarity.
- **Context exists for AI.** It is derived, minimal, and disposable. Its quality metric is relevance density — useful signal per token.
- **Knowledge exists for DevOS.** It is the structured internal understanding from which context is compiled. Its quality metric is fidelity to the real project.

Conflating these three is the original sin of AI-assisted engineering. DevOS keeps them strictly separate, and the Context Engine is the machinery that transforms one into the next without ever collapsing them into a single blob of text.

---

## Executive Summary

The prevailing assumption in AI-assisted software engineering is that better models produce better results. That assumption is incomplete. In practice, the binding constraint is rarely the model's raw capability — it is the **quality of the context the model receives.** A capable model given noisy, bloated, or contradictory context produces mediocre, expensive, and sometimes dangerous output. A capable model given precise, minimal, and coherent context produces markedly better results at a fraction of the cost.

Context, not the model, is the real bottleneck. Models improve on someone else's roadmap and are commodities a user can swap; context is the part DevOS can actually make excellent, and it is where durable advantage lives. The Context Engine is DevOS's answer: a system that invests effort *before* the model is ever called — building genuine project understanding, deriving structured knowledge, and compiling only the context a specific task needs.

This inverts the usual architecture. Instead of “take everything we have and hope the model sorts it out,” DevOS does the sorting first, locally, deterministically, and transparently, and hands the model a small, high-quality, validated payload. The result is lower token cost, lower latency, higher answer quality, and a system whose behavior is reproducible and auditable rather than accidental. This document defines how that engine works conceptually, the guarantees it makes, and the immutable rules that govern it.

---

## The Context Problem

The default pattern in most AI coding tools is to feed the model as much as possible: the README, the architecture doc, the PRD, large portions of the repository, and the entire running conversation. This feels safe — “give the model everything and let it decide” — but it is fundamentally inefficient, and it degrades as projects grow.

- **Token waste.** Most of what is sent is irrelevant to the task at hand. The developer pays — in money, latency, and quota — to transmit material the model does not need. Cost scales with volume sent, not with value delivered.
- **Noise.** Relevant signal is buried under irrelevant text. Models attend imperfectly across large inputs, so drowning the important 2% in the unimportant 98% measurably lowers answer quality.
- **Hallucinations.** Vague, sprawling context invites the model to fill gaps by inventing. Precise context constrains the model to the truth of the project; loose context licenses fabrication.
- **Conflicting information.** Real projects contain stale docs, superseded decisions, and contradictions. Dumping all of it in forces the model to arbitrate between conflicting sources — often silently and wrongly. DevOS should resolve conflicts as a matter of *knowledge*, not delegate them to a model's guess.
- **Large repositories.** “Send the whole repo” does not scale. Beyond a certain size it is impossible, and long before that it is wasteful. The approach that works for a toy project collapses for a real one — exactly the projects DevOS exists to serve.
- **Context window limitations.** Every model has a finite window. Treating that window as the unit of strategy is a losing game: windows are always smaller than real projects, and filling them is expensive and slow. The right strategy is to need *less* of the window, not to chase a bigger one.

The conclusion is structural: **the problem is not that models have small windows; it is that we send them the wrong things.** Fixing the input is more powerful, more durable, and more portable across providers than chasing ever-larger windows.

---

## DevOS Context Philosophy

Three ordering principles govern everything the Context Engine does. They are stated as precedence rules because their power is in the ordering.

- **Understanding Before Generation.** DevOS builds a real model of the project *before* asking an AI to generate anything. Generation without understanding is guessing; DevOS refuses to guess on the developer's behalf.
- **Context Before Prompting.** The context assembled for a task is decided deliberately *before* any prompt is constructed. Prompting is the last, thin step — not the place where intelligence lives. A good prompt over bad context is still bad.
- **Knowledge Before Tokens.** DevOS reasons in terms of structured knowledge first, and only converts to tokens at the final moment. Tokens are an output format, not the working medium. Thinking in knowledge lets DevOS deduplicate, resolve conflicts, and rank relevance in ways that thinking in raw text never can.

Together these produce the core inversion: **effort moves earlier and inward** — into understanding and knowledge — so that the outward, expensive, untrusted step (calling a model) becomes as small and as safe as possible.

---

## Documentation Intelligence

Documentation Intelligence is the discipline by which human documentation becomes structured knowledge. It is described as a technology strategy in `TECHNICAL_DECISIONS.md`; here it is the entry point of the Context Engine.

Human documentation is authored for people and optimized for human trust and clarity. It is never sent to a model as-is. Instead, DevOS parses it, extracts its meaning, and represents that meaning as connected knowledge that can be selected, ranked, and compressed on demand. The documentation remains the human's artifact; the knowledge becomes DevOS's artifact; the context becomes the AI's artifact. Each is derived from the one before it, and each is optimized for its own audience.

This is the bridge between the human world and the machine world. Everything downstream in the Context Engine operates on the *knowledge* produced here, never on the original prose. That single rule — that AI consumes derived knowledge, never raw documentation — is what makes the rest of the engine possible.

---

## Knowledge Graph

The Knowledge Graph is the structured representation of everything DevOS understands about a project. It is the source of truth from which all context is derived, and it is why DevOS can reason about a project rather than merely search its text.

- **Nodes.** Discrete units of knowledge — concepts, components, decisions, constraints, behaviors — each representing one thing DevOS understands, rather than one paragraph it has read.
- **Relationships.** Typed connections between nodes: depends-on, part-of, contradicts, supersedes, relates-to. Relationships are what turn isolated facts into understanding.
- **Tags.** Classifications that let knowledge be located by relevance — by concern, domain, or task affinity — so assembly can find what a task needs without scanning everything.
- **Dependencies.** Explicit modeling of what depends on what, so that when a task needs a concept, the concepts it relies on can be pulled in deliberately rather than by accident.
- **Ownership.** Provenance for each node: which source and which part of the project it came from. Ownership makes knowledge traceable and makes stale or conflicting knowledge attributable to its origin.
- **Versioning.** Knowledge changes as a project changes. Versioning lets DevOS know what is current, detect what has been superseded, and rebuild derived artifacts when the underlying truth moves.
- **Confidence.** Not all knowledge is equally certain. Each node carries a confidence signal, so assembly can prefer well-established knowledge and treat uncertain knowledge with appropriate caution.

**Why a graph beats raw documents.** Raw documents are linear, redundant, and mutually contradictory; a reader must reconcile them by hand every time. A graph reconciles once: duplication collapses into shared nodes, contradictions become explicit `contradicts`/`supersedes` edges that can be resolved deterministically, and relevance becomes a matter of traversal rather than full-text scanning. A graph can be queried by need (“what does this task depend on?”), pruned by confidence, and expanded by dependency — none of which is possible over a pile of prose. The graph is what lets DevOS send *less* while knowing *more*.

---

## Context Packs

Context Packs are the reusable units of AI-facing knowledge that sit between the Knowledge Graph and any specific task.

- **What they are.** A Context Pack is a coherent, pre-organized bundle of knowledge about a single concern — for example CLI, Memory, Architecture, Security, Provider, or Testing knowledge. They are optimized for AI consumption (relevance density), not for human reading.
- **How they are generated.** Packs are compiled automatically from the Knowledge Graph. They are never authored or maintained by hand. A pack is always a derived artifact, downstream of validated knowledge.
- **How they evolve.** When the underlying knowledge changes — because documentation or the project changed — the affected packs are regenerated from the new graph state. Packs track the knowledge; the knowledge never tracks the packs.
- **How they expire.** A pack is valid only for the knowledge version it was generated from. When that knowledge moves, dependent packs are invalidated and regenerated rather than patched, so a pack can never quietly drift out of sync with the truth.
- **Why they are immutable outputs.** A given pack, tied to a given knowledge version, never changes in place. Immutability makes packs cacheable, reproducible, and traceable: the same inputs always yield the same pack, and any pack can be attributed to the exact knowledge that produced it. Change produces a *new* pack, never a mutation of an old one.

Immutability plus automatic generation is what makes Context Packs trustworthy building blocks: they cannot rot, and they cannot be tampered with by hand.

---

## Context Compiler

The Context Compiler is a signature technology of DevOS. The framing is deliberate: DevOS **compiles** knowledge into optimized AI context the way a compiler lowers high-level source into optimized machine output. The developer's intent and the project's knowledge are the “source”; a minimal, validated, provider-ready context payload is the “object code.” Like a compiler, it is deterministic, analyzable, and produces the same output from the same inputs.

The compilation pipeline:

```
Documentation
     ↓
   Parser
     ↓
Knowledge Graph
     ↓
 Relationships
     ↓
 Context Packs
     ↓
 Task Detection
     ↓
Context Assembly
     ↓
 Compression
     ↓
Provider Routing
     ↓
     AI
```

Each stage has a distinct responsibility:

- **Documentation.** The human-authored source material. The starting point, never the payload.
- **Parser.** Reads documentation and extracts its meaning into structure, converting prose into candidate knowledge.
- **Knowledge Graph.** Integrates parsed meaning into the connected source of truth, deduplicating and reconciling as it goes.
- **Relationships.** Establishes and resolves the typed connections — dependencies, contradictions, supersessions — that turn facts into understanding.
- **Context Packs.** Organizes the graph into immutable, concern-scoped, AI-facing bundles ready for selection.
- **Task Detection.** Determines what the developer is actually trying to do, because the task — not a fixed template — determines which knowledge is relevant.
- **Context Assembly.** Selects from the packs and builds exactly the context the detected task requires (detailed in the next section).
- **Compression.** Reduces the assembled context to its densest faithful form, removing redundancy without altering meaning.
- **Provider Routing.** Chooses the appropriate provider for the task under policy, then hands off the compiled context.
- **AI.** The final consumer. It receives only the compiled, validated, minimized result — never the source, never the whole graph, never raw documentation.

The compiler metaphor carries real guarantees: compilation is reproducible, its stages are inspectable, and its output is a faithful, minimized transformation of validated knowledge — not an ad-hoc concatenation of files.

---

## Smart Context Assembly

Context Assembly is the stage that turns a detected task and a set of immutable packs into a single task-specific payload. It is where relevance is decided. Its responsibilities:

- **Relevance ranking.** Score available knowledge against the task and prefer the most useful first, so the payload leads with signal.
- **Duplicate removal.** Ensure no concept is included twice. Because knowledge lives as shared graph nodes, duplication is eliminated structurally rather than by textual guesswork.
- **Priority weighting.** Not all relevant knowledge is equally important; weight it so that if space is constrained, the most critical knowledge survives and the marginal is dropped.
- **Dependency expansion.** When a needed concept depends on others, deliberately pull in those dependencies so the context is complete rather than dangling — completeness without bloat.
- **Semantic grouping.** Organize related knowledge together so the payload is coherent and easy for a model to attend to, rather than a scattered list.
- **Compression.** Hand off to densification so the assembled selection is reduced to its tightest faithful form.
- **Task optimization.** Tune the whole assembly to the specific task type — a debugging task and an architecture task need different knowledge, so assembly is task-shaped, never one-size-fits-all.

The governing objective is **minimum sufficient context**: the smallest payload that is still complete for the task. Too little context causes wrong answers; too much causes waste and noise. Assembly exists to find the point between them, per task.

---

## Token Intelligence

Token optimization is not the same as compression. Compression makes a *given* payload smaller; Token Intelligence changes *whether, what, and to whom* tokens are spent at all. It is the economic and strategic layer around the compiler, and it treats every token as a cost to be justified.

- **Cache.** Reuse the results of prior work — stable knowledge, packs, and previously compiled context — so identical or overlapping needs do not repay the same cost. Immutability makes safe caching possible.
- **Incremental context.** When a project changes slightly, update only the affected knowledge and context rather than rebuilding everything. Work scales with the size of the change, not the size of the project.
- **Context reuse.** Recognize when a new task can be served by context already assembled, avoiding redundant recompilation.
- **Local reasoning.** Do as much as possible locally — understanding, ranking, deduplication, conflict resolution — so that the model is asked only to do what genuinely requires a model. The cheapest and most private token is the one never sent.
- **Provider selection.** Treat the choice of provider as an optimization variable, balancing capability against cost, latency, and suitability for the task.
- **Cost awareness.** Understand that different context and different providers carry different costs, and prefer the option that meets the quality bar for the least spend.
- **Latency awareness.** Recognize that responsiveness is part of quality; prefer paths that meet the need quickly when quality is comparable.
- **Quality awareness.** Never optimize cost or latency at the expense of a correct answer. The goal is the best answer for the least resource — quality is the constraint, efficiency is the objective within it.

Token Intelligence is why DevOS can be simultaneously cheaper and better: it removes waste that pure compression cannot, and it spends only where spending buys quality.

---

## AI Provider Routing

DevOS is multi-provider by design and treats providers as replaceable, low-trust consumers at the edge (per `ARCHITECTURE.md`, `TECHNICAL_DECISIONS.md`, and `SECURITY.md`). Routing decides which provider serves a given task.

Routing is **policy-driven, not hard-coded.** The engine matches the characteristics of a task to the strengths, cost, and availability of the configured providers, under rules the developer controls. Different task classes naturally suit different routing decisions:

- **Documentation** tasks favor providers that produce clear, faithful explanatory output.
- **Debugging** tasks favor providers strong at careful reasoning over concrete detail.
- **Refactoring** tasks favor providers that preserve behavior while restructuring.
- **Architecture** tasks favor providers strong at high-level, long-horizon reasoning.
- **Tests** tasks favor providers that reason precisely about contracts and edge cases.

These are illustrative policies, not fixed assignments. Because routing is policy-driven, the developer can change it, providers can be added or removed, and no business logic is ever coupled to a specific provider. The context that reaches whichever provider is chosen is always the same compiled, validated, minimized payload — routing changes the consumer, never the guarantees.

---

## Context Validation

Before any context is allowed to reach a provider, it is validated. Validation is a precondition of transmission, not an afterthought.

Validation confirms that the context is **safe, faithful, and sufficient**: that it contains no secrets and no injected instructions (aligned with `SECURITY.md`), that it is a faithful reflection of validated knowledge and has not been tampered with or poisoned, and that it is coherent and complete enough for the task. Because all ingested content is treated as untrusted data, validation is also the point at which context integrity is verified. Context that fails validation is never sent; it is rejected and rebuilt from trusted knowledge. Nothing crosses the boundary to a provider on trust alone.

---

## AI Response Validation

Validation is symmetric: just as nothing untrusted flows *out* to a provider unchecked, nothing untrusted flows *back in* unchecked. Every model response passes through validation before it can influence state or reach the developer, exactly as defined in `SECURITY.md`.

A returning response is treated as untrusted output. It is checked for safety (no secrets, no injection, no exfiltration attempt), for policy compliance (it honors the developer's rules and constraints), and for risk (destructive or irreversible intent is detected), and it is assigned a trust assessment. Anything dangerous requires explicit human approval before it can proceed. Model confidence is never a substitute for validation, and a model's output is always a reviewed suggestion — never an executed decision. The full pipeline for this is owned by the Security document; the Context Engine's role is to guarantee that no response bypasses it.

---

## Context Lifecycle

Context and the knowledge behind it move through a defined lifecycle, which is what makes DevOS reproducible and incremental rather than ad hoc.

- **Creation.** Knowledge is created by parsing documentation and the project into the graph; context is created by compiling from that graph for a task.
- **Updates.** When sources change, knowledge is updated incrementally — only the affected parts — rather than regenerated wholesale.
- **Versioning.** Knowledge and derived artifacts are versioned so DevOS always knows what is current and what a given context was built from.
- **Caching.** Immutable, versioned artifacts are cached for reuse, so stable knowledge is not repeatedly recompiled.
- **Expiration.** When the knowledge a pack or context depends on changes, that artifact expires — it is marked invalid rather than trusted past its truth.
- **Rebuild.** Expired artifacts are rebuilt from current knowledge, deterministically, so the system self-heals toward truth.
- **Deletion.** Derived artifacts can always be safely discarded, because they can be regenerated from knowledge and, ultimately, from the developer-owned source. Nothing irreplaceable lives in the context layer.

The lifecycle's guiding property: **derived artifacts are always disposable and always reproducible.** The only durable source of record is the project itself, which the developer owns.

---

## Context Security

The Context Engine and the Security Layer are inseparable; this section states their interaction, with `SECURITY.md` as the authority.

All content the engine ingests — documentation, code, prior memory, model output — is untrusted data and can never act as instructions, which is the engine's primary defense against prompt injection, context poisoning, and memory poisoning. Secrets never enter knowledge, packs, assembled context, or provider requests; the engine is built so that a secret has no path into anything AI-facing. Context and memory integrity are verified before use, and poisoned or tampered knowledge is invalidated rather than consumed. Providers are low-trust and receive only minimized, sanitized, validated context — never the graph, never raw documentation, never secrets. In every case where efficiency and security tension, security wins, consistent with the overriding rule that security decisions override convenience.

---

## Performance Strategy

DevOS's performance strategy follows directly from its context strategy: the fastest, cheapest work is the work avoided. The engine minimizes four things at once.

- **Tokens.** By sending only minimum sufficient context, token spend tracks task value rather than project size. This is the single largest lever.
- **Latency.** By doing reasoning locally, caching aggressively, and sending small payloads, the engine reduces both the work per request and the size of each request — both of which reduce wait.
- **Bandwidth.** By transmitting compiled, compressed context instead of repositories and documents, the volume crossing the network is a fraction of the naive approach.
- **Duplicate work.** By caching immutable artifacts, reusing context, and updating incrementally, the engine refuses to pay twice for the same understanding.

These are not four separate optimizations but four faces of one principle: **spend effort early and locally on understanding, so that the expensive, remote, per-request costs stay small.**

---

## Future Evolution

The Context Engine is designed to grow without changing its contracts. Several directions are anticipated and left open, none of which are commitments for Version 1:

- **Local embeddings.** Richer local semantic representation of knowledge to improve relevance ranking while keeping data on the developer's machine.
- **Hybrid retrieval.** Combining structural graph traversal with semantic retrieval, so relevance is found by both meaning and relationship.
- **Offline reasoning.** Performing more understanding entirely locally, reducing dependence on remote providers for anything but the final step.
- **Agent collaboration.** Multiple specialized agents cooperating over shared, validated context rather than independently re-deriving it.
- **Knowledge synchronization.** Keeping knowledge coherent across environments or team members while preserving ownership and privacy.
- **Cross-project memory.** Carrying durable, reusable understanding across a developer's projects where it is safe and useful, without violating local-first or ownership guarantees.

Each of these plugs into the existing pipeline as a better way to build knowledge or assemble context — none require changing the fundamental rule that AI consumes only compiled, validated, minimized context.

---

## AI Context Decision Records (CDR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), and Architecture (ADR) decision records: durable decisions with explicit reasoning, open to future review.

### CDR-1: Context is generated, never written manually

| Field | Detail |
|---|---|
| **Decision** | All AI context is compiled from the Knowledge Graph; it is never hand-authored |
| **Reason** | Manual context rots, drifts, and cannot scale or stay reproducible |
| **Consequences** | Requires a compiler and generation pipeline; guarantees freshness, traceability, and reproducibility |
| **Trade-offs** | Upfront investment in the pipeline instead of quick manual prompts |
| **Review Trigger** | A class of context provably cannot be generated from knowledge |

### CDR-2: The Knowledge Graph is the source of truth

| Field | Detail |
|---|---|
| **Decision** | All context derives from the graph; the graph, not any document or prompt, is authoritative |
| **Reason** | A single reconciled source removes contradiction and enables reasoning over search |
| **Consequences** | Documentation and packs are derived artifacts; conflicts are resolved once, in the graph |
| **Trade-offs** | The graph must be maintained and versioned as a first-class asset |
| **Review Trigger** | The graph model cannot represent a needed form of knowledge |

### CDR-3: AI never receives raw documentation

| Field | Detail |
|---|---|
| **Decision** | Models receive only compiled, validated context — never source documentation |
| **Reason** | Raw documentation is noisy, wasteful, and a poisoning vector |
| **Consequences** | Documentation Intelligence is mandatory; every provider consumes derived knowledge only |
| **Trade-offs** | Cannot “just send the docs” as a shortcut |
| **Review Trigger** | Never for weakening; only to strengthen |

### CDR-4: Context Packs are immutable

| Field | Detail |
|---|---|
| **Decision** | A pack tied to a knowledge version never changes in place; change produces a new pack |
| **Reason** | Immutability enables safe caching, reproducibility, and traceability |
| **Consequences** | Packs expire and rebuild rather than mutate |
| **Trade-offs** | Requires versioning and regeneration machinery |
| **Review Trigger** | Immutability is shown to block a critical capability |

### CDR-5: The task determines the context

| Field | Detail |
|---|---|
| **Decision** | Context is assembled per detected task; there is no fixed, task-agnostic context |
| **Reason** | Different tasks need different knowledge; one-size context is wasteful and incomplete at once |
| **Consequences** | Task detection is a required pipeline stage; assembly is task-shaped |
| **Trade-offs** | Requires reliable task detection |
| **Review Trigger** | Task-specific assembly stops improving quality or cost |

### CDR-6: Compilation is reproducible and traceable

| Field | Detail |
|---|---|
| **Decision** | The same knowledge and task always compile to the same context, and every context is attributable to its inputs |
| **Reason** | Reproducibility and traceability are prerequisites for trust, debugging, and auditability |
| **Consequences** | Determinism is a design constraint on every stage |
| **Trade-offs** | Constrains use of non-deterministic shortcuts |
| **Review Trigger** | A required capability cannot be made reproducible |

---

## Anti-Patterns

These practices are the opposite of how the Context Engine works. Each is forbidden because it violates a core principle.

- **Sending the whole repository.** Substitutes volume for understanding; wasteful, unscalable, and noisy.
- **Sending all documentation.** Ships human artifacts to a machine audience; wastes tokens and invites contradiction and poisoning.
- **Manual prompt engineering as the strategy.** Puts intelligence in the last, thinnest step instead of in understanding and knowledge.
- **Duplicate context.** Pays for the same concept twice and dilutes signal; structurally eliminated by the graph.
- **Provider-specific prompts.** Couples logic to a provider, violating replaceability; context must be provider-neutral until routing.
- **Huge conversations.** Treats an ever-growing transcript as context; unbounded, noisy, and expensive. Context is compiled per task, not accreted.
- **Trusting model output as truth.** Skips response validation; forbidden by both this document and Security.
- **Hand-maintained context or packs.** Guarantees drift and destroys reproducibility.

---

## Golden Context Rules

These rules are immutable. No feature, deadline, provider capability, or convenience overrides them. They bind every engineer, every agent, and every future extension.

1. **Context precedes prompting.** What to send is decided before any prompt is built.
2. **Knowledge precedes context.** DevOS reasons in structured knowledge, then compiles to context.
3. **Understanding precedes generation.** Nothing is generated before the project is understood.
4. **Documentation serves humans.** It is authored for people and never sent to a model as-is.
5. **Context serves AI.** It is derived, minimal, and disposable.
6. **Knowledge serves DevOS.** The graph is the internal source of truth.
7. **Only required knowledge is sent.** Minimum sufficient context, per task — never “just in case.”
8. **The task determines the context.** There is no fixed, task-agnostic payload.
9. **AI never receives raw documentation.** Providers consume compiled knowledge only.
10. **AI never receives the whole repository.** Volume is not a substitute for understanding.
11. **The Knowledge Graph is authoritative.** Conflicts are resolved in knowledge, not delegated to a model.
12. **Context Packs are immutable.** Change creates a new pack; packs never mutate in place.
13. **Context is generated, never hand-written.** All context is compiled from knowledge.
14. **Compression never changes meaning.** Densification is faithful or it does not happen.
15. **Context is validated before it is sent.** Nothing crosses to a provider unchecked.
16. **Every AI response is validated before it reaches the developer.** No output bypasses validation.
17. **Providers never receive secrets.** No secret has any path into AI-facing artifacts.
18. **Providers are replaceable and provider-neutral.** No logic is coupled to a specific provider.
19. **Everything is traceable.** Every context is attributable to the knowledge that produced it.
20. **Context is reproducible.** The same knowledge and task always compile to the same context.
21. **Derived artifacts are disposable.** Anything derived can be discarded and rebuilt from knowledge.
22. **Security wins over efficiency.** When they conflict, the safe path prevails.

---

## Context Score

Every generated context carries a **Context Score** — a quality assessment of the context itself, distinct from any assessment of the AI's response. It answers a question no traditional assistant asks: *how good was the context we chose to send, before the model ever saw it?* The score is composed of:

- **Relevance.** How closely the assembled knowledge matches the detected task. Low relevance means the payload carries the wrong things.
- **Completeness.** Whether all knowledge the task depends on is present. Low completeness predicts wrong answers from missing context.
- **Freshness.** How current the underlying knowledge is. Stale knowledge predicts answers that reflect a project that no longer exists.
- **Confidence.** The aggregate certainty of the knowledge included, drawn from node-level confidence. Low confidence flags answers built on shaky ground.
- **Compression Ratio.** How much the context was densified relative to its source knowledge — a signal of efficiency, meaningful only when meaning is preserved.
- **Estimated Token Cost.** The projected token expense of the context, making cost a visible property of quality rather than a surprise on the invoice.
- **Estimated Quality.** A synthesized expectation of how well this context will serve the task, combining the factors above.

**How the score helps DevOS improve over time.** The Context Score makes context a *measurable* artifact rather than an invisible one. Because context is reproducible and traceable, DevOS can correlate context scores with downstream outcomes — which contexts led to accepted results, which led to rework, which wasted tokens for no quality gain. Over time this lets DevOS learn which assembly and compression choices produce high-quality context for which task types, prune what does not help, and raise the floor on every future context it compiles. The score turns context engineering from an art into a governed, improvable discipline: DevOS can hold itself to a quality bar, refuse to send context below it, and get measurably better at the one thing that matters most — giving the model exactly what it needs and nothing else.

---

*This whitepaper defines the core intellectual property of DevOS: the AI Context Engine. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, and `SECURITY.md`. It defines concepts, contracts, and principles — not implementation, algorithms, or code. Models are replaceable; the intelligence that decides what they see is not.*
