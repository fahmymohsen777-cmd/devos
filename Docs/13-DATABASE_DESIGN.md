# Database Design

**Version 1.0**

> This document defines the storage architecture of DevOS — how DevOS persists its domain objects, knowledge, memory, and operational state over time. It is not implementation, not SQL, not a schema dump, and names no storage technology. It defines *what must persist, what must not, how persisted state lives and is recovered, and the rules persistence must always obey* — conceptually, never mechanically.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, and `PROJECT_MEMORY_SPECIFICATION.md`. It persists the entities the Domain Model names, the graph the Knowledge Graph Specification defines, and the memory the Project Memory Specification defines, all under the trust model of `SECURITY.md`. Where any conflict appears, those documents prevail and this one must be corrected.
>
> The governing stance of this document is a single sentence: **storage serves the architecture; it never defines it.** Persistence is a servant of the Domain Model, the Knowledge Graph, and Project Memory — never their master. Consistent with the Engineering Principles and Technical Decisions, this document contains no storage technology, no query language, no implementation, and no code — concepts and contracts only.

---

## Executive Summary

An AI Operating System that cannot remember across time is not an operating system — it is a session. Everything that makes DevOS valuable beyond a single command depends on persistence: the Knowledge Graph that represents a project's truth, the Project Memory that accumulates experience, the versioning that makes change explainable, the incremental updates that make large projects tractable, and the local-first ownership that makes the whole system trustworthy. Without durable, disciplined persistence, DevOS would re-derive everything on every invocation, forget every lesson, and be unable to honor the reproducibility and traceability its other specifications promise. Persistence is what turns a set of capabilities into a system that gets better at a project over time.

But persistence is a *supporting* concern, and this document is emphatic about that hierarchy. The Domain Model defines what things are; the Knowledge Graph defines truth; Project Memory defines experience; Security defines trust. Storage exists only to keep those things durable, faithful, and recoverable. It must never introduce meaning of its own, never become a competing source of truth, and never impose constraints that bend the architecture to its convenience. When storage and architecture appear to conflict, storage yields.

This specification defines the philosophy of persistence, exactly which objects must be persisted and which must never be, how persisted state is created, versioned, snapshotted, backed up, recovered, and forgotten, how integrity and security are guaranteed, and the conceptual **Storage Layers** that organize it all. Throughout, three commitments dominate, inherited directly from the rest of DevOS: **the developer owns all their data; secrets never mix with knowledge; and persistence never changes meaning.**

---

## Storage Philosophy

Seven principles govern all persistence in DevOS. They are absolute.

- **Local-first.** Project data lives on the developer's machine by default. Persistence is local, private, and fully functional offline. Nothing is persisted remotely unless the developer explicitly and deliberately chooses it. This follows the Vision's local-first principle without exception.
- **Persistence by design.** What must survive across sessions is deliberately and durably persisted — not left to chance, not dependent on a running process, not implicit. Durability is a designed property, not an accident of caching.
- **Deterministic reconstruction.** Because knowledge is derived deterministically and derived artifacts are reproducible, persisted state can always be reconstructed from its sources. Storage is a durable convenience over a reproducible truth, never the only copy of something irreplaceable (except the developer's own Repository, which storage never owns).
- **Version-aware.** Persistence understands that knowledge and memory have history. It preserves version identity so that what is current, what is superseded, and what a derived artifact was built from all remain legible — consistent with the Knowledge Graph and Memory specifications.
- **Immutable where appropriate.** Objects the architecture defines as immutable — Context Packs, Compilations, Context Scores, Audit Events, snapshots — are persisted immutably. They are never edited in place; change produces a new persisted object.
- **Secure by default.** Persistence is governed by `SECURITY.md`. Secrets are isolated from all other persisted state, sensitive data is protected at rest, and the default posture is the safe one. Security is never traded for storage convenience.
- **Storage follows the Domain Model.** The shape of what is persisted mirrors the entities, ownership, and relationships defined in `DOMAIN_MODEL.md`. Storage does not invent its own model of the world; it faithfully persists the one the architecture already defined. Ownership in storage matches ownership in the domain.

---

## Persistent Objects

These objects must survive across sessions and are therefore durably persisted. Each is persisted in a way faithful to its domain definition, its ownership, and — where applicable — its immutability and version identity.

- **Workspaces** — the developer's local environment identity and the projects it contains.
- **Projects** — the central organizing entity; the ownership root under which project state is persisted.
- **Knowledge Graph** — the durable, versioned representation of project truth.
- **Knowledge Nodes** — the discrete units of understanding, with provenance, confidence, and version.
- **Relationships** — the typed, explicit connections between nodes.
- **Tags** — the classifications applied to knowledge for relevance.
- **Project Memory** — the accumulated, validated, versioned experience of the project.
- **Developer Preferences** — learned preferences within Project Memory.
- **Context Packs** — immutable, concern-scoped bundles derived from the graph, persisted for reuse and tied to a knowledge version.
- **Context Scores** — the immutable quality assessments describing compilations.
- **Compilation Metadata** — the durable record of what was compiled for a Task, from which knowledge version, with what score — supporting traceability and reproducibility (the compiled context itself is reproducible and need not be preserved as truth).
- **Task History** — the durable record of past Tasks and their outcomes, feeding memory and analysis.
- **Configurations** — the developer-owned, secret-free settings and rules.
- **Provider Configurations** — the developer-owned provider setup (references to secrets, never the secrets themselves).
- **Security Policies** — the persisted security posture for a project.
- **Audit Events** — the immutable, secret-free records of significant and security-relevant actions.
- **Plugin Metadata** *(future)* — reserved; when plugins arrive, their permissions and metadata will persist under the same rules.

Every persistent object obeys three invariants: it is owned exactly as the Domain Model dictates, it contains no secrets, and if the architecture calls it immutable, it is persisted immutably.

---

## Non-Persistent Objects

These are transient by nature. Persisting them would be wasteful, misleading, or a security risk; they exist only for the duration of the work that needs them and then vanish.

- **Temporary Context** — the assembled, compiled context for an in-flight Task. It is reproducible from knowledge and is not preserved as durable truth; only its metadata and score persist.
- **Live Sessions** — the transient period of interaction. Sessions leave durable traces only through Memory and Audit Events, never as persisted session state.
- **Runtime State** — the in-progress state of a running operation. It belongs to the moment, not to storage.
- **Transient Analysis** — intermediate products of an analysis pass. Only the resulting knowledge persists, not the scaffolding used to derive it.
- **Temporary Validation** — the in-flight results of validation checks. Their *conclusions* may influence persisted confidence or audit records; the working results themselves do not persist.
- **Working Buffers** — scratch space of any operation. Never persisted.

The rule of thumb: **if it can be reproduced or belongs only to the current moment, it is not persisted.** Persistence is reserved for what must genuinely survive.

---

## Storage Lifecycle

Persisted state moves through a defined lifecycle. Every state is named; nothing persists in an undefined condition.

- **Creation.** State is persisted when a domain object that must survive is created — always faithful to its domain definition and ownership.
- **Update.** Mutable persisted objects are updated deliberately and incrementally. Immutable persisted objects are never updated in place; change produces a new persisted version.
- **Versioning.** Changes to knowledge and memory are persisted as new versions tied to their predecessors, preserving history rather than overwriting it.
- **Snapshot.** A coherent, immutable point-in-time capture of persisted state can be taken, giving a stable reference for recovery and for anchoring derived artifacts.
- **Backup.** Persisted state can be durably copied under the developer's control, so a loss of the working environment is not a loss of the project's accumulated intelligence.
- **Recovery.** From a snapshot, a backup, or — for derived state — deterministic reconstruction from sources, DevOS restores persisted state to a known-good condition.
- **Deletion.** Persisted state can be deleted. Derived state is always safe to delete because it is reproducible; developer-owned data is deleted only deliberately and, when destructive, with explicit approval per the CLI and Security contracts.
- **Archiving.** State that is no longer active but remains historically meaningful can be archived — retained as history, excluded from active use.

The governing property: **every lifecycle transition preserves faithfulness to the domain, immutability where required, and the developer's ownership.**

---

## Incremental Persistence

DevOS must never rewrite everything to record a small change. The Knowledge Graph is kept current incrementally, Project Memory learns and forgets incrementally, and persistence must match that grain exactly: when a fraction of understanding changes, only that fraction — and the version and relationship records it touches — is persisted anew. Everything unaffected keeps its existing persisted identity untouched.

This matters for three reasons that echo the rest of DevOS. First, **scale**: DevOS is designed to serve large, long-lived projects, and persistence whose cost tracks total project size rather than change size would make large projects unusable. Second, **safety**: rewriting everything on each change multiplies the opportunity for corruption and makes every save a risk to the whole; small, targeted writes confine risk. Third, **history**: incremental persistence naturally preserves version identity, because it records what changed rather than obliterating and replacing the whole. Incremental persistence never produces a state different from what a full rewrite would produce for the same final inputs — it is a discipline of *efficiency and safety*, never of correctness compromise.

---

## Versioning Strategy

*(Conceptual only.)* Persistence treats history as first-class, mirroring the versioning already defined for knowledge and memory. Individual units carry version identity, so a change is persisted as a new version linked to what it superseded rather than as a destructive overwrite. Coherent point-in-time snapshots give the whole of persisted state a stable version reference, which is what lets a derived artifact record exactly which knowledge state produced it and lets recovery return to a known-good point. Versioning is what makes expiration sound (a derived artifact is valid only for the version it was built from), makes change explainable (current versus historical is always distinguishable), and makes recovery trustworthy (a prior coherent state can always be named and restored). Versioning never means silently overwriting truth; it means recording that state moved, and from what to what.

---

## Data Integrity

Persisted state is only valuable if it can be trusted, so integrity is guaranteed rather than assumed.

- **Checks.** Persisted state is checked for corruption and completeness. Damaged or partial state is detected rather than silently served.
- **Validation.** What is read back is validated against the architecture's rules — ownership is intact, relationships resolve, immutable objects are unaltered, version identity is coherent — before it is trusted.
- **Recovery.** When integrity checks fail, the response is to recover: reconstruct derived state deterministically from sources, or restore from a snapshot or backup. Corruption is repaired to a known-good state, never patched blindly.
- **Consistency.** Persisted state is kept internally consistent: a change and the version and relationship records it implies are persisted as a coherent whole, so state is never left half-written in a way that would misrepresent truth. Because derived state can always be reconstructed, DevOS can always return to a consistent condition.

Integrity failures are always resolved by recovery or reconstruction — never by trusting damaged state and never by hand-patching.

---

## Security

Persistence is governed entirely by `SECURITY.md`, and storage is one of the most sensitive surfaces in the system because it is where state rests.

- **Encryption philosophy.** Sensitive persisted state is protected at rest so that access to the underlying medium does not mean access to the developer's data. Protection is a default posture, not an opt-in afterthought; the strength of protection follows the sensitivity of the data.
- **Secret isolation.** **Secrets are never persisted alongside knowledge, memory, or operational state.** They live in dedicated, developer-owned secure custody, isolated from everything else, and are referenced — never copied — by configuration. There is no path by which a secret becomes part of the graph, memory, a context pack, an audit event, or any derived artifact.
- **Developer ownership.** All persisted project data belongs to the developer. It resides in their environment, under their control, exportable and deletable by them. DevOS is a custodian of persisted state, never its owner.
- **Privacy.** Persistence is local and private by default. Persisted state does not leave the developer's environment except through explicit, developer-authorized action.
- **Tamper detection.** Persisted state — especially immutable snapshots, audit events, and the knowledge and memory that feed AI — is protected so that tampering is detectable. Tampered state is treated as an integrity failure: it is not trusted, and it is recovered or reconstructed. This is a direct extension of the AI-Native Security defenses against poisoning.

Where security and storage convenience tension, security wins — without exception.

---

## Backup Philosophy

*(Conceptual only.)* Backup exists so that the loss of a machine is never the loss of a project's accumulated intelligence. Because DevOS is local-first, backup is a developer-owned, developer-controlled act: the developer decides whether, where, and how their persisted state is copied, and backups inherit the same ownership, privacy, and secret-isolation guarantees as the state they protect. A backup is a faithful, coherent copy — ideally of an immutable snapshot — so that what is restored is a known-good whole rather than an inconsistent fragment. Backups never weaken security: a backup of protected data remains protected, and secrets remain isolated in backups exactly as they are in active storage. DevOS makes backup possible and safe; it never forces state out of the developer's control to achieve it.

---

## Recovery Philosophy

*(Conceptual only.)* Recovery is the promise that DevOS can always return to a known-good state. It rests on two foundations already established elsewhere: **deterministic reconstruction**, because derived state (the graph, packs, compilations) can always be rebuilt from sources; and **immutable snapshots**, because a coherent point-in-time state can always be named and restored. Recovery must itself be deterministic and faithful — restoring or reconstructing yields exactly the correct state, never an approximation and never a subtly altered meaning. The only truly irreplaceable thing is the developer's own Repository, which storage never owns and never risks; everything DevOS persists about a project can be recovered by reconstruction or restoration. Recovery never trusts damaged state, never guesses, and never changes meaning in the act of restoring.

---

## Performance Philosophy

Persistence must be fast enough to feel invisible, achieved through discipline rather than shortcuts that compromise correctness.

- **Read optimization.** The state DevOS needs most — relevant knowledge, applicable memory, reusable context packs — is organized to be retrieved efficiently, so understanding is quick to load and assembly is not starved waiting on storage.
- **Write optimization.** Writes are small, targeted, and incremental, matching the grain of change. DevOS persists what changed, not the world, keeping every save cheap and low-risk.
- **Caching philosophy.** Reproducible derived state is cached to avoid recomputation, always keyed to the knowledge version it derives from so a cache can never silently serve stale results — consistent with the Cache entity in the Domain Model and expiration rules in the Knowledge and Context specifications.
- **Incremental persistence.** As above, the cost of staying durable tracks the size of the change, not the size of the project — the property that lets persistence scale to large, long-lived projects.
- **Storage efficiency.** Deduplication (one concept persisted once), forgetting (stale memory does not accumulate), and reproducibility (derived state need not be hoarded) keep persisted state as small as its meaning requires. Efficiency is never pursued by discarding what must survive or by compromising integrity.

The objective is responsiveness with correctness: persistence should never be the bottleneck, and never be fast at the expense of truth, integrity, or ownership.

---

## Schema Evolution

The shape of persisted state is not frozen. As DevOS grows, the kinds of knowledge it derives, the categories of experience it remembers, and the operational records it keeps will evolve — new node and relationship types, new memory categories, new operational fields. Schema evolution is the discipline by which persisted state changes shape over time *without ever compromising developer-owned data.* It is the storage counterpart to the Knowledge Graph's open vocabulary and the Memory architecture's open categories: the structure may grow, but the guarantees may not shrink. Evolution here is treated as an engineering obligation to the developer's accumulated intelligence, not a convenience for the system.

Several principles govern how persisted state is allowed to evolve:

- **Backward compatibility.** State persisted by an earlier understanding of the world remains readable and usable by a later one. A developer who has accumulated knowledge and memory over months never loses access to it because the shape of persistence advanced; older state is always understood by newer DevOS.
- **Forward compatibility where possible.** Where it can be arranged, state is shaped so that a newer form can be tolerated gracefully by an older understanding — unrecognized additions are preserved rather than destroyed. Forward compatibility is pursued wherever feasible and never assumed where it is not, but it is never achieved by discarding what is not yet understood.
- **Deterministic migration.** When persisted state must be brought from one shape to another, the transformation is deterministic: the same starting state always yields the same evolved state. Evolution is a faithful function of what came before, never an approximation and never order-dependent, so its results are reproducible and verifiable.
- **Preservation of meaning.** Evolution changes *shape*, never *meaning*. What a piece of knowledge, memory, or operational record meant before it evolved is exactly what it means after. This is the schema-evolution expression of the immutable rule that persistence never changes meaning: a change of form that altered truth or experience would be corruption, not evolution.
- **Non-destructive evolution.** Evolving persisted state never destroys the developer's data. Older state is carried forward, not overwritten out of existence; where evolution supersedes a prior shape, the prior state is preserved as history rather than erased. Nothing the developer accumulated is lost in the act of moving forward.
- **Version-aware persistence.** Persisted state carries enough version identity to know which understanding of the world produced it, so DevOS always knows what shape a given piece of state is in and how it relates to the current shape. This is the same version-awareness that governs knowledge and memory, applied to the shape of persistence itself: evolution is legible, and current versus historical shape is always distinguishable.
- **Safe upgrades.** Advancing DevOS is always safe for persisted state. An upgrade never leaves state half-transformed, never trusts a transformation it cannot verify, and never proceeds in a way that could strand or corrupt the developer's accumulated intelligence. If an evolution cannot be completed faithfully and coherently, it is not performed.
- **Recovery before migration.** Before persisted state is evolved, DevOS ensures a known-good state can be returned to — an immutable snapshot or backup exists first, so that any evolution can be undone by restoration. Recovery is the precondition of migration, never its afterthought: DevOS never advances state it could not roll back.

Because derived persisted state is always reproducible from its sources, much evolution is not a risk at all — derived state can simply be reconstructed in its new shape from unchanged sources, with the source-of-record Repository never touched. For the state that genuinely must be transformed rather than rebuilt — the developer's accumulated memory, their configurations, their history — these principles guarantee that moving DevOS forward never costs the developer anything they earned. Schema evolution, in short, lets DevOS grow for years while honoring the founding promise that the developer owns their data and never loses it to the system's own progress.

---

## Future Storage Evolution

The storage architecture is designed to grow without violating its principles. None of the following are commitments for Version 1; all must preserve local-first ownership, secret isolation, and “persistence never changes meaning.”

- **Cloud Sync (optional).** A strictly optional, developer-authorized ability to synchronize persisted state to a location of the developer's choosing — never default, never required, never a condition of using DevOS.
- **Distributed storage.** Support for persisted state that spans more than one location while remaining coherent and developer-owned.
- **Encrypted synchronization.** Any synchronization protects data in transit and at rest, keeping secrets isolated and content confidential end to end.
- **Workspace synchronization.** Keeping a developer's workspace state coherent across environments they control.
- **Cross-device support.** Allowing a developer to work on the same project from multiple devices they own, with consistent, faithfully recovered state.

Every such evolution extends storage's reach; none may weaken the guarantees in this document. Synchronization in particular is never blind — it is deliberate, authorized, and integrity-checked.

---

## Storage Decision Records (STR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), Context (CDR), Architecture (ADR), Knowledge (KDR), and Memory (MDR) records: durable decisions with explicit reasoning, open to future review.

### STR-1: Local-first storage

| Field | Detail |
|---|---|
| **Decision** | Project data is persisted locally on the developer's machine by default |
| **Reason** | Local-first is a founding principle; it guarantees privacy, ownership, and offline function |
| **Consequences** | Remote persistence is strictly optional and developer-authorized |
| **Trade-offs** | Cross-device convenience requires deliberate, future opt-in features |
| **Review Trigger** | Never for weakening local-first; only to add optional, owned remote capabilities |

### STR-2: Developer owns all project data

| Field | Detail |
|---|---|
| **Decision** | All persisted project data belongs to the developer, in their environment, under their control |
| **Reason** | Ownership is central to DevOS's trust model |
| **Consequences** | Data is exportable and deletable; DevOS is a custodian, never an owner |
| **Trade-offs** | DevOS cannot rely on holding data the developer chooses to remove |
| **Review Trigger** | Never for weakening |

### STR-3: No vendor lock-in

| Field | Detail |
|---|---|
| **Decision** | Persisted state is developer-owned and portable; no storage choice locks the developer in |
| **Reason** | “No vendor lock-in” is a core DevOS principle |
| **Consequences** | Storage technology is replaceable; export keeps data free |
| **Trade-offs** | Constrains reliance on any proprietary storage capability |
| **Review Trigger** | A capability provably requires a lock-in tradeoff (avoid) |

### STR-4: Immutable snapshots

| Field | Detail |
|---|---|
| **Decision** | Snapshots and architecturally-immutable objects are persisted immutably |
| **Reason** | Immutability enables trustworthy recovery, caching, and traceability |
| **Consequences** | Change produces new persisted versions; snapshots are never edited |
| **Trade-offs** | Retaining versions and snapshots uses space, mitigated by forgetting and dedup |
| **Review Trigger** | Never for weakening immutability guarantees |

### STR-5: Incremental persistence

| Field | Detail |
|---|---|
| **Decision** | DevOS persists what changed, never rewriting everything |
| **Reason** | Full rewrites do not scale and multiply corruption risk |
| **Consequences** | Writes track change size; version history is preserved naturally |
| **Trade-offs** | Requires machinery to compute and persist change coherently |
| **Review Trigger** | Incremental persistence cannot be kept equivalent to full rewrite |

### STR-6: Deterministic reconstruction

| Field | Detail |
|---|---|
| **Decision** | Derived persisted state can always be reconstructed from its sources |
| **Reason** | Reproducibility makes storage a durable convenience, not the only copy of truth |
| **Consequences** | Recovery can rebuild derived state; only the Repository is irreplaceable |
| **Trade-offs** | Reconstruction can cost time when snapshots or backups are unavailable |
| **Review Trigger** | A form of derived state proves non-reconstructable |

### STR-7: Secrets are isolated from all other state

| Field | Detail |
|---|---|
| **Decision** | Secrets are persisted only in dedicated developer-owned secure custody, never with knowledge, memory, or operational state |
| **Reason** | Secret isolation is absolute in `SECURITY.md`; persisted state feeds AI |
| **Consequences** | Configuration references secrets; no secret enters graph, memory, packs, or audit |
| **Trade-offs** | None acceptable; the guarantee is absolute |
| **Review Trigger** | Never for weakening |

---

## Storage Layers

DevOS organizes persistence as a conceptual stack of responsibilities. Each layer has one job and depends only on the layer beneath it; higher layers express *what* must persist, lower layers provide *how* it endures — without any layer discussing storage technology. This is the DevOS-specific way of thinking about storage: not one undifferentiated store, but a stack of concerns that keeps meaning at the top and durability at the bottom.

```
Project
   ↓
Knowledge Layer
   ↓
Memory Layer
   ↓
Operational Layer
   ↓
Security Layer
   ↓
Persistence Layer
```

- **Project.** The top of the stack and the ownership root. It represents the project whose state is being persisted and scopes everything below it: all persisted knowledge, memory, and operational state belongs to exactly one Project, mirroring the Domain Model. The Project layer expresses *whose* state this is and *what project* it describes; it holds no durability mechanics.
- **Knowledge Layer.** Responsible for the durable, versioned truth of the project — the Knowledge Graph, its nodes, relationships, and tags, with provenance, confidence, and version identity. Its responsibility is to keep truth faithful and reconstructable. It is the source of truth's durable home and never mixes experience or secrets into itself.
- **Memory Layer.** Responsible for the durable, validated, versioned experience of the project — Project Memory and its categories. Its responsibility is to preserve learned experience as experience, always subordinate to the Knowledge Layer: memory persists beside knowledge, never as knowledge, and never overrides it.
- **Operational Layer.** Responsible for the durable operational record — configurations, provider configurations (references, not secrets), task history, context scores, compilation metadata, and context packs. Its responsibility is to persist what DevOS needs to operate, route, reproduce, and explain its work, without holding truth or experience itself.
- **Security Layer.** Responsible for enforcing, over everything above it, the guarantees of `SECURITY.md`: secret isolation, protection at rest, tamper detection, developer ownership, and privacy. Every read and write on behalf of the layers above passes under its guarantees. It is the gate through which persisted state is protected — and the reason secrets never reach the other layers.
- **Persistence Layer.** The foundation: responsible purely for durable endurance — keeping state safely stored, retrievable, versioned, snapshot-able, and recoverable. It knows nothing of meaning; it does not distinguish knowledge from memory from operational record. It simply makes state endure faithfully, so the layers above can trust that what they persisted is what they will read back. Because it is meaning-agnostic, the underlying durability mechanism is replaceable without disturbing anything above it — the concrete expression of “storage serves the architecture.”

The stack's discipline is what enforces the whole document: meaning lives at the top, durability at the bottom, security spans the boundary, and no layer reaches around another. Truth, experience, and operation stay distinct all the way down, and secrets never enter the stack at all.

---

## Anti-Patterns

These violate the storage philosophy and are forbidden.

- **Global mutable state.** A shared, mutable store that transcends project ownership. Persisted state is project-scoped and owned exactly as the Domain Model dictates.
- **Provider-owned storage.** Letting an AI Provider hold, control, or receive persisted project state. Storage is local and developer-owned; providers receive only compiled, validated context.
- **Full rebuilds.** Rewriting all persisted state to record a change. Persistence is incremental; full reconstruction is a recovery path, not a routine write.
- **Duplicate persistence.** Persisting the same concept in multiple places so copies can diverge. One concept is persisted once; derived state references rather than duplicates.
- **Secrets inside the graph (or memory, packs, audit).** Persisting any secret alongside other state. Secrets are isolated absolutely.
- **Blind synchronization.** Synchronizing persisted state automatically, unauthorized, or without integrity checks. Synchronization is deliberate, developer-authorized, and verified.
- **Storage defining architecture.** Letting a storage constraint dictate the domain model or bend the architecture. Storage serves; it never defines.
- **Meaning-changing persistence.** Persisting or restoring state in a way that alters what it means. Persistence is always faithful.
- **Trusting damaged state.** Serving corrupted or tampered state instead of recovering. Integrity failures are always recovered or reconstructed.

---

## Golden Storage Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Storage serves architecture.** Persistence supports the Domain Model; it never defines it.
2. **Storage follows the Domain Model.** What is persisted mirrors the entities, ownership, and relationships already defined.
3. **Developer owns all project data.** DevOS is a custodian of persisted state, never its owner.
4. **Persistence is local-first.** Local by default; remote only by explicit developer authorization.
5. **No vendor lock-in.** Persisted data is portable, exportable, and never traps the developer.
6. **Secrets never mix with knowledge.** Secrets are isolated in dedicated secure custody, referenced but never copied.
7. **No secret ever enters graph, memory, packs, or audit.** There is no path from a credential into other persisted state.
8. **Persistence never changes meaning.** What is stored and restored is always faithful to what it represents.
9. **Storage never becomes a source of truth.** The Knowledge Graph is truth; storage merely keeps it durable.
10. **Memory persists as experience, never as knowledge.** The Memory Layer never overrides the Knowledge Layer.
11. **Immutable objects are persisted immutably.** Snapshots, packs, compilations, scores, and audit events are never edited in place.
12. **Snapshots are immutable.** A point-in-time capture is never altered after it is taken.
13. **Persistence is version-aware.** History is preserved; change is recorded, never silently overwritten.
14. **Persistence is incremental.** DevOS persists what changed and never routinely rewrites everything.
15. **Derived state is reproducible.** Anything derived can be reconstructed deterministically from its sources.
16. **Recovery must be deterministic.** Restoration and reconstruction yield exactly the correct state, never an approximation.
17. **Integrity is verified, not assumed.** Damaged or tampered state is detected and recovered, never trusted.
18. **Sensitive state is protected at rest.** Secure by default, following the sensitivity of the data.
19. **Persistence is private by default.** Persisted state leaves the developer's environment only by explicit action.
20. **Synchronization is never blind.** It is deliberate, developer-authorized, encrypted, and integrity-checked.
21. **The Repository is the only irreplaceable store.** Everything DevOS persists about a project can be recovered or reconstructed.
22. **Transient state is never persisted as truth.** What is reproducible or momentary does not masquerade as durable fact.

---

*This document defines the storage architecture of DevOS: the Database Design. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, and `PROJECT_MEMORY_SPECIFICATION.md`. It defines how DevOS persists its domain objects, knowledge, memory, and operational state — storage that serves the architecture and never defines it — and contains no storage technology, query language, implementation, or code.*
