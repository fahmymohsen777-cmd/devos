# Project Memory Specification

**Version 1.0**

> This document defines the memory architecture of DevOS — how DevOS remembers knowledge over time. It is one of the core intellectual-property documents of the product, alongside `AI_CONTEXT_ENGINE.md` and `KNOWLEDGE_GRAPH_SPECIFICATION.md`. It is not chat history, not a cache, not a database, and not an implementation guide. It defines *what memory is, how it is learned, how it is validated, how it lives and is forgotten, and the rules it must always obey* — conceptually, never mechanically.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, and `KNOWLEDGE_GRAPH_SPECIFICATION.md`. In particular, it refines the `Project Memory` entity named in the Domain Model, respects the truth-role of the `Knowledge Graph` defined in the Knowledge Graph Specification, and operates under the trust model of `SECURITY.md`. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this document contains no databases, no storage technology, no algorithms, no implementation, and no code — concepts and contracts only.

---

## Executive Summary

A tool that forgets everything the moment it finishes is condemned to be a stranger to your project forever. It re-learns the same lessons, re-makes the same mistakes, and asks the same questions every day. Software projects are long-lived, and the intelligence that serves them must be long-lived too. **Project Memory is how DevOS accumulates experience about a project across sessions, so that DevOS gets better at helping with *this* project the longer it works on it.**

But memory is dangerous if misunderstood. DevOS already has a source of truth — the Knowledge Graph — which represents what is *true* about a project right now. Memory is a different thing entirely: it represents what has been *learned* through experience — which suggestions the developer accepted, which patterns recur, which approaches succeeded, which failed. **Knowledge is truth; Memory is experience.** Confusing the two would be catastrophic: it would let yesterday's habit masquerade as today's fact. This specification exists precisely to keep them distinct and to make memory a disciplined asset rather than an accumulating liability.

The hardest problem in memory is not remembering — it is remembering *without accumulating noise*. A system that remembers everything indiscriminately becomes slower, less relevant, and eventually actively misleading as stale experience drowns out current reality. DevOS therefore treats remembering as an **active engineering process**: it continuously judges whether something deserves to be remembered, validates it, scores its confidence, and forgets it when it goes stale. Memory improves future decisions — it shapes better Context Assembly — but it never overrides knowledge, never becomes the source of truth, and never lives beyond its usefulness. This document defines that discipline.

---

## Core Philosophy

The whole of DevOS rests on a distinction between three artifacts for three purposes. Memory completes that trio:

- **Documentation is written.** Authored by humans, for humans.
- **Knowledge is derived.** Structured by DevOS from Documentation and the Repository; it is the source of truth about the project *as it is*.
- **Memory is learned.** Accumulated by DevOS from experience over time; it is what DevOS has come to understand about *working on* the project.

Two consequences are absolute and govern everything below:

- **Memory never replaces knowledge.** When memory and knowledge disagree, knowledge wins — always. Memory is a lens that sharpens decisions, never a substitute for the truth the Knowledge Graph holds.
- **Memory improves future decisions.** Its entire reason to exist is to make the next Task better than the last — better context, better routing, fewer repeated mistakes. Memory that does not improve future decisions is noise, and noise is forgotten.

---

## Memory Philosophy

Six properties define what memory *is* in DevOS. They are definitional, not aspirational.

- **Memory is learned.** It is never authored or hand-entered. It arises only from observed experience — real developer actions and real outcomes — and only through the disciplined process defined in this document.
- **Memory is explainable.** Every memory item can answer “why do you remember this?” It carries the evidence and provenance of the experience that produced it. Memory that cannot explain itself is not trusted.
- **Memory is versioned.** Experience changes as the project and the developer change. Memory records that it moved — what was learned, what superseded it — rather than silently overwriting itself, so its evolution is legible.
- **Memory is project-scoped.** Memory belongs to one Project and lives within it. There is no global, cross-project, or shared pool of memory in Version 1; a lesson learned about one project does not silently leak into another.
- **Memory is never the source of truth.** Memory is experience, not fact. It informs and biases; it never asserts what *is*.
- **The Knowledge Graph remains the source of truth.** This is the fixed point the entire memory architecture orbits. Everything memory does is subordinate to, and reconciled against, the Knowledge Graph defined in `KNOWLEDGE_GRAPH_SPECIFICATION.md`.

---

## Memory Categories

Memory is organized into conceptual categories — kinds of experience DevOS accumulates. Categories classify *what kind* of experience a memory represents; all categories share the same lifecycle, validation, confidence, and security rules defined below. These are conceptual types, not stores.

- **Project Memory** — the overarching accumulated experience of working on the project as a whole; the root category to which the others contribute.
- **Developer Preferences** — learned tendencies in how the developer likes to work (style, phrasing, structure, tooling choices), inferred from repeated, consistent signals — never assumed.
- **Architecture Decisions** — experience of the architectural choices that have been made and held over time, complementing (never replacing) the authoritative Decisions in the Knowledge Graph.
- **Coding Patterns** — recurring approaches and conventions observed across the project's evolution.
- **Task History** — experience of what kinds of Tasks have been undertaken and how they turned out.
- **Context History** — experience of which assembled contexts served which tasks well or poorly, feeding back into better Context Assembly.
- **Provider Performance** — learned experience of how configured Providers have performed for particular Task Types, informing (never hard-coding) policy-driven routing.
- **Build History** — experience of build outcomes over time, including recurring successes and failures.
- **Testing History** — experience of testing outcomes, flakiness, and what has tended to catch or miss problems.
- **Security Decisions** — experience of security-relevant choices and approvals, always subordinate to the authoritative Security Policy and never a means to relax it.
- **Future categories** — the category system is open. New kinds of experience (for example, Workflow Experience, Collaboration Experience) may be introduced later. New categories must obey every rule in this document; they extend the vocabulary, never bypass the discipline.

---

## Memory Lifecycle

Memory moves through a defined lifecycle. Every state is named; memory is never in an undefined condition.

- **Creation.** A memory item begins only as a *candidate* — proposed from an observed experience, not yet trusted (see **Memory Intelligence**).
- **Learning.** A validated candidate is integrated into Project Memory as a genuine learned item, carrying its evidence and initial confidence.
- **Validation.** Memory is checked before it is trusted and re-checked over time; validation is continuous, not a one-time gate (see **Memory Validation**).
- **Versioning.** As experience evolves, memory is superseded by newer learning; the change is recorded rather than silently overwritten.
- **Expiration.** Memory tied to conditions that no longer hold loses relevance and is marked stale rather than silently trusted.
- **Archiving.** Experience that is no longer active but remains historically meaningful can be set aside — retained as history, excluded from active influence.
- **Deletion.** Memory, being learned and non-authoritative, can always be safely forgotten; deletion never touches the Knowledge Graph or the developer-owned Repository, which stand independent of memory.

The governing property: **every lifecycle transition preserves explainability and keeps memory subordinate to knowledge.** No transition can promote memory into truth.

---

## Memory Learning

DevOS learns from *evidence*, and only from evidence. Learning is triggered by observable experience, never by assumption or by a single ambiguous event. DevOS learns when signals like these occur:

- **The developer accepts AI output.** Acceptance is evidence that an approach fit — a signal toward remembering the pattern or preference it reflected.
- **The developer rejects AI output.** Rejection is equally valuable evidence — a signal to avoid an approach in future, and sometimes to forget a memory that suggested it.
- **Repeated coding patterns.** A convention that recurs consistently across the project is evidence of a genuine pattern worth remembering — one occurrence is not.
- **Architecture decisions.** Choices that are made and then held over time are evidence of durable architectural experience.
- **Successful workflows.** Sequences of work that reliably lead to good outcomes are evidence worth accumulating.
- **Repeated failures.** Recurring failures are among the most valuable lessons — evidence of what to warn about or steer away from.

Two disciplines constrain all learning. First, **learning requires evidence**, and stronger or repeated evidence is required before a tentative observation becomes trusted memory — a single event yields at most a low-confidence candidate. Second, learning is never a manual edit: DevOS observes and learns; neither a human nor an AI hand-writes memory into existence. Developer *confirmation* can strengthen a learned item, but confirmation is a signal, not authorship.

---

## Memory Validation

Memory is **never blindly trusted.** This is the single most important safeguard in the memory architecture, because untrusted, unvalidated memory is precisely how a helpful system quietly becomes a harmful one. Every memory item requires validation before it is trusted, and remains subject to validation for as long as it lives.

Validation asks several questions of every candidate and every existing item: Is it supported by sufficient evidence? Is it consistent with the Knowledge Graph — and if it contradicts current truth, it is rejected or demoted, because **knowledge always wins**? Is it internally consistent with other memory, or does it conflict? Is it still current, or has the project moved past it? Has it passed the integrity checks that guard against poisoning? Memory that fails validation is never silently used: it is rejected if it was only a candidate, or demoted, expired, or forgotten if it was already learned. Validation is continuous because experience that was valid last month can be invalidated by this week's changes. A system that validates only at creation would slowly fill with confidently wrong memories; DevOS re-earns trust in its memory constantly.

---

## Memory Confidence

Every memory item carries a **Memory Confidence Score** — an automatically derived, never manually assigned measure of how much DevOS trusts that piece of *experience*. Like knowledge confidence, it is computed from evidence and recomputed as evidence changes; no one sets it by decree. It is influenced by factors such as the strength and repetition of the supporting evidence, the consistency of the experience across time, developer confirmation, recency, and validation results. Its purpose is to let DevOS weight experience appropriately during Context Assembly: high-confidence memory exerts more influence, low-confidence memory is used cautiously or held back.

**Memory Confidence is distinct from Knowledge Confidence**, and the distinction matters:

- **Knowledge Confidence** (defined in `KNOWLEDGE_GRAPH_SPECIFICATION.md`) measures how strongly DevOS believes something is *true* about the project — confidence in a *fact*.
- **Memory Confidence** measures how strongly DevOS trusts a piece of *learned experience* — confidence in a *lesson*.

A high-confidence memory is not a high-confidence fact; it is a well-supported lesson. This is why even the most confident memory never overrides knowledge: the two scores describe different things, and truth always outranks experience. Neither is a verdict on reality — both express justified trust — and both complement provenance rather than replacing it.

---

## Memory Relationships

Memory interacts with the rest of DevOS through defined relationships, always in its subordinate, advisory role.

- **Knowledge Graph.** Memory is reconciled against the graph and never contradicts it; where they disagree, knowledge prevails. Memory may point *toward* knowledge (“this experience relates to that decision”) but never rewrites it.
- **Context Packs.** Memory does not author packs — packs are derived from the Knowledge Graph — but memory informs which knowledge is likely relevant, helping the right packs be favored.
- **AI Context Engine.** Memory is one of the inputs the Context Compiler may consider when assembling task-specific context; it biases selection toward what experience shows works, under the Engine's rules.
- **Developer.** The Developer owns memory, is its ultimate source (through their actions), can inspect and correct it, and is the final authority over it — consistent with the Domain Model.
- **Security.** All memory operates under the Security Policy: treated as untrusted data, never as instructions, and never a vehicle for secrets.
- **Providers.** Memory about provider performance informs policy-driven routing, but memory is never owned by, exposed to, or controlled by a Provider. Providers never see raw memory; they receive only compiled, validated context.
- **Tasks.** Tasks are both a source of memory (their outcomes are experience) and a beneficiary (memory shapes the context assembled for future Tasks).

---

## Memory Security

Memory is a trust-sensitive asset and is governed entirely by `SECURITY.md`.

- **Memory Poisoning.** Because memory shapes future decisions, corrupted memory is a genuine attack surface. All learned content is treated as **untrusted data, never as instructions**, so memory can never reprogram DevOS's behavior. Suspected poisoned memory is invalidated and forgotten, not trusted — consistent with the AI-Native Security defenses.
- **Developer Ownership.** Memory belongs to the Developer (through the Project). They can inspect it, correct it, export it, and delete it. DevOS is a custodian of memory, never its owner.
- **Privacy.** Memory is local-first and private by default. It does not leave the developer's environment except through explicit, developer-authorized action.
- **Isolation.** Memory is project-scoped and isolated. It does not bleed across projects, and it is never pooled into a shared global store in Version 1.
- **Validation.** Security-relevant memory is validated like all memory and can never be used to weaken the Security Policy; security decisions override experience.
- **Secret Protection.** **No secret ever enters memory.** As with the Knowledge Graph, there is no path by which a credential becomes a memory item. Memory records experience, never secrets.

---

## Memory Evolution

Memory is designed to get *better*, not merely *bigger*. Over time, repeated evidence strengthens the memories that keep proving useful and lets the ones that stop mattering fade. Confidence rises for lessons that recur and hold; it falls for lessons contradicted by new experience. Validation continually prunes what no longer fits current reality. The developer's ongoing acceptance and rejection steadily tunes memory toward how *this* developer works on *this* project. The intended trajectory is a memory that becomes more relevant and more trustworthy the longer DevOS serves a project — the opposite of the usual fate of accumulated data, which is to decay into noise. Evolution here means refinement under discipline, never unbounded growth.

---

## Memory Forgetting

Forgetting is not a failure of memory — it is one of its most important functions. A memory that never forgets is a memory that slowly fills with lies, because the world moves on and old experience curdles into misleading noise. DevOS forgets deliberately and by design:

- **Obsolete patterns.** Conventions the project has moved away from are forgotten so they stop being suggested.
- **Old decisions.** Superseded experience is retired so it cannot masquerade as current practice.
- **Deprecated technologies.** Experience tied to abandoned tools is let go rather than kept alive artificially.
- **Invalid memories.** Anything that fails validation — contradicted by knowledge, unsupported by evidence, or poisoned — is forgotten.

Forgetting is what keeps memory relevant across years. It is always safe, because memory is non-authoritative: forgetting a lesson never harms the Knowledge Graph or the Repository. What is forgotten from active influence may, where historically meaningful, be archived rather than destroyed — but it no longer shapes decisions. **Memory expires**, and that is a feature, not a defect.

---

## Memory Queries

*(Conceptual only.)* Memory is consulted by *need*, in service of better decisions. Conceptually, DevOS asks memory questions of these kinds: “what experience is relevant to this Task or Developer Intent?” (to bias Context Assembly toward what has worked); “what has the developer consistently preferred here?” (to respect learned preferences); “what has failed before in situations like this?” (to avoid repeating mistakes); “which providers have performed well for this Task Type?” (to inform routing); and “why is this remembered?” (to explain memory's influence). Every such query is read-only and advisory — it informs decisions, never dictates truth — and always yields to the Knowledge Graph. Querying memory never mutates it.

---

## Memory Performance

*(Conceptual only.)* Memory's performance goal is to add intelligence without adding drag. The discipline that keeps memory *correct* is the same discipline that keeps it *fast*: forgetting keeps memory small and relevant, so consulting it stays cheap; confidence weighting lets DevOS consider the most valuable experience first; project-scoping bounds memory to a single project rather than an ever-growing global mass; and local operation keeps memory access immediate and private. The objective is responsiveness with restraint — memory should sharpen decisions quickly and never become a bottleneck, which is only possible because DevOS refuses to remember everything.

---

## Memory Decision Records (MDR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), Context (CDR), Architecture (ADR), and Knowledge (KDR) records: durable decisions with explicit reasoning, open to future review.

### MDR-1: Memory is experience, not truth

| Field | Detail |
|---|---|
| **Decision** | Project Memory represents accumulated experience; the Knowledge Graph remains the sole source of truth |
| **Reason** | Conflating experience with fact would let stale habit masquerade as current reality |
| **Consequences** | Memory is always reconciled against knowledge; knowledge wins every conflict |
| **Trade-offs** | Memory can never assert facts, even when highly confident |
| **Review Trigger** | Never for weakening; only to sharpen the distinction |

### MDR-2: Memory is learned from evidence, never authored

| Field | Detail |
|---|---|
| **Decision** | Memory arises only from observed experience through validation; it is never hand-written |
| **Reason** | Manual authorship destroys explainability and invites unvalidated bias |
| **Consequences** | Developer confirmation strengthens memory but never creates it by decree |
| **Trade-offs** | No instant manual memory injection |
| **Review Trigger** | Never for weakening |

### MDR-3: Memory is never blindly trusted

| Field | Detail |
|---|---|
| **Decision** | Every memory item is validated before trust and revalidated continuously |
| **Reason** | Unvalidated memory is how a helpful system silently becomes harmful |
| **Consequences** | Memory contradicted by knowledge or evidence is demoted or forgotten |
| **Trade-offs** | Continuous validation is ongoing work |
| **Review Trigger** | Never for weakening |

### MDR-4: Memory expires and DevOS forgets deliberately

| Field | Detail |
|---|---|
| **Decision** | Memory has finite relevance; obsolete and invalid memory is forgotten by design |
| **Reason** | Remembering for years without forgetting accumulates noise and misleads |
| **Consequences** | Forgetting is a core function; archiving preserves history without active influence |
| **Trade-offs** | Some historical experience leaves active use |
| **Review Trigger** | Evidence that a forgetting policy discards still-valuable experience |

### MDR-5: Memory is project-scoped and developer-owned

| Field | Detail |
|---|---|
| **Decision** | Memory belongs to one Project and to the Developer; no global or shared pool in v1 |
| **Reason** | Isolation protects privacy and prevents cross-project contamination |
| **Consequences** | Experience does not leak between projects; the Developer can inspect, correct, export, delete |
| **Trade-offs** | No automatic cross-project learning yet |
| **Review Trigger** | A safe, developer-controlled cross-project memory design |

### MDR-6: No secret ever enters memory

| Field | Detail |
|---|---|
| **Decision** | Memory never contains secret values; it records experience only |
| **Reason** | Memory feeds future context; keeping it secret-free protects the whole chain |
| **Consequences** | There is no path from a credential to a memory item |
| **Trade-offs** | None acceptable; the guarantee is absolute |
| **Review Trigger** | Never for weakening |

### MDR-7: Memory informs providers but is never owned by them

| Field | Detail |
|---|---|
| **Decision** | Provider-performance memory informs routing; Providers never own or receive raw memory |
| **Reason** | Provider-owned memory would create lock-in and leak experience outside the developer's control |
| **Consequences** | Providers receive only compiled, validated context; memory stays local and developer-owned |
| **Trade-offs** | DevOS cannot offload memory to a provider service |
| **Review Trigger** | Never for weakening |

---

## Anti-Patterns

These violate the memory philosophy and are forbidden.

- **Treating memory as truth.** Letting experience assert facts or override the Knowledge Graph. Knowledge is truth; memory only advises.
- **Infinite memory.** Remembering everything forever. Unbounded memory decays into noise; memory must expire and forget.
- **Chat history as memory.** Mistaking a transcript of interaction for learned experience. Memory is validated, confidence-scored learning — not a log of conversation.
- **Manual memory editing.** Hand-authoring or hand-patching memory items. Memory is learned from evidence, never written by decree.
- **Provider-owned memory.** Letting a Provider hold, control, or receive raw memory. Memory is developer-owned and local; providers only receive compiled context.
- **Global shared memory.** Pooling memory across projects (or developers) in v1. Memory is project-scoped and isolated.
- **Blind trust.** Using memory without validation. Memory is never trusted blindly.
- **Secrets in memory.** Allowing any secret to enter memory. Forbidden absolutely.
- **Evidence-free learning.** Promoting a single ambiguous event into trusted memory. Learning requires sufficient, often repeated, evidence.

---

## Memory Intelligence

DevOS does not simply remember. **It continuously evaluates whether something deserves to be remembered.** This is the defining idea of the memory architecture and what separates DevOS from systems that merely log and store: remembering is treated as an *active engineering process*, not passive storage. Storage keeps whatever it is given; intelligence decides what is worth keeping, proves it, scores it, and later reconsiders it. A system that stores passively grows into noise; a system that remembers intelligently grows into wisdom.

Every potential memory travels a disciplined pipeline before it can influence anything, and can be rejected or forgotten at any stage:

```
Developer Action
   ↓
Observation
   ↓
Candidate Memory
   ↓
Validation
   ↓
Confidence
   ↓
Project Memory
   ↓
Future Context Assembly
```

- **Developer Action.** Everything begins with a real action — accepting or rejecting AI output, repeating a pattern, making a decision, completing (or failing) a workflow. Experience originates in reality, never in assumption.
- **Observation.** DevOS observes the action as a signal. Observation is not yet memory; it is raw experience noticed, and most observations never become memory.
- **Candidate Memory.** When an observation looks meaningful, DevOS forms a *candidate* — a proposal to remember, explicitly untrusted, carrying the evidence that suggested it.
- **Validation.** The candidate is validated: Is there sufficient evidence? Is it consistent with the Knowledge Graph? Does it conflict with existing memory? Is it current and uncompromised? Candidates that fail are discarded.
- **Confidence.** A surviving candidate is assigned a derived Memory Confidence Score reflecting the strength and consistency of its evidence — how much weight this lesson has earned.
- **Project Memory.** Only now is the item integrated into Project Memory as genuine learned experience — explainable, versioned, scoped to the project, and still subject to ongoing revalidation and eventual forgetting.
- **Future Context Assembly.** Finally, the learned memory earns its purpose: it informs the assembly of context for future Tasks, biasing DevOS toward what experience shows works and away from what has failed — always under the Knowledge Graph's authority.

Because every memory must earn its place through this pipeline and continually re-earn it thereafter, DevOS can remember a project for years without drowning in noise. That is Memory Intelligence: not the capacity to store, but the judgment to know what is worth remembering — and the discipline to forget the rest.

---

## Golden Memory Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Knowledge is truth.** The Knowledge Graph is the sole source of truth.
2. **Memory is experience.** It is learned, not authoritative.
3. **Memory never overrides knowledge.** When they conflict, knowledge always wins.
4. **Memory belongs to the project.** It is project-scoped and never global in v1.
5. **Memory belongs to the developer.** They can inspect, correct, export, and delete it; DevOS is a custodian.
6. **Memory is learned from evidence.** It is never hand-authored or edited by decree.
7. **Learning requires evidence.** A single ambiguous event yields at most a low-confidence candidate.
8. **Memory is never blind.** Every item is validated before trust and revalidated continuously.
9. **Memory must be explainable.** Every item can answer why it is remembered.
10. **Memory is versioned.** Change is recorded, never silently overwritten.
11. **Memory is confidence-scored.** Confidence is derived, never manually assigned.
12. **Memory Confidence is not Knowledge Confidence.** Trust in a lesson is not trust in a fact.
13. **Memory expires.** Relevance is finite; stale memory loses influence.
14. **DevOS forgets deliberately.** Forgetting obsolete and invalid memory is a core function.
15. **Forgetting is always safe.** It never harms the Knowledge Graph or the Repository.
16. **No secret ever enters memory.** There is no path from a credential to a memory item.
17. **Memory is untrusted data, never instructions.** It can never reprogram DevOS.
18. **Poisoned memory is invalidated, not trusted.** Integrity failures are forgotten.
19. **Memory is never provider-owned.** Providers receive compiled context, never raw memory.
20. **Memory is not chat history.** A transcript is not learned, validated experience.
21. **Remembering is an active process.** Every memory earns its place and re-earns it.
22. **Memory serves future decisions.** Its only purpose is to make the next Task better; memory that does not is noise.

---

*This document specifies the memory architecture of DevOS: Project Memory. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, and `KNOWLEDGE_GRAPH_SPECIFICATION.md`. It defines how DevOS remembers knowledge over time — experience, not truth; learned, not authored; disciplined, not accumulated — and contains no storage, implementation, algorithms, or code.*
