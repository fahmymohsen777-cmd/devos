# Scanner Architecture

**Version 1.0**

> This document designs the DevOS Scanner — the first component executed when DevOS starts, and the deterministic foundation on which everything else is built. The Scanner understands a software project **without using any AI and while consuming zero AI tokens.** It is pure, mechanical analysis: traversal, classification, parsing, hashing, and graph construction. This document defines *what the Scanner does, how it is organized, and the guarantees it makes* — conceptually and architecturally. It contains no code and no implementation.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, `PROVIDER_SDK_SPECIFICATION.md`, `PLUGIN_SYSTEM_SPECIFICATION.md`, `TESTING_STRATEGY.md`, `DEPLOYMENT_SPECIFICATION.md`, `ROADMAP.md`, and `repository-structure.md`. The Scanner produces the raw, deterministic facts that the Context Compiler turns into the Knowledge Graph; it honors the security model of `SECURITY.md`, the persistence guarantees of `DATABASE_DESIGN.md`, and the incremental philosophy that runs through DevOS. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this document contains no code, no parser grammars, no tool names, and no implementation — architecture, boundaries, and guarantees only.

---

## Executive Summary

Before DevOS can think about a project, it must first *see* it — accurately, completely, and cheaply. The Scanner is that first act of seeing. It is the very first component to run when DevOS starts, and it establishes the ground truth about a project by pure mechanical means: it walks the files, classifies them, detects languages and frameworks, reads the version-control history, parses source into structure, and extracts the symbols, imports, and exports that describe how the project is actually put together. It does all of this **deterministically and with zero AI involvement**, because the foundation everything else rests on must be exact, reproducible, and free.

The zero-token requirement is not an optimization; it is an architectural principle. AI is expensive, non-deterministic, and — per `SECURITY.md` — a boundary across which project content must be treated with care. Facts that can be established mechanically must never be paid for in tokens or subjected to a model's guesswork. A file's language, a project's package manager, a module's imports, a function's name — these are *knowable*, not *inferable*, and the Scanner knows them by reading and parsing, exactly and every time. This keeps DevOS fast, keeps it cheap, and keeps the base of the Knowledge Graph built on determinism rather than probability. AI enters only far later in the pipeline, to reason about meaning — never to establish fact.

The Scanner's output is the deterministic substrate of the Knowledge Graph. It produces a precise, structured description of the project — its files, their classifications and hashes, the languages and frameworks in play, the dependency and import and export relationships, the extracted symbols, and the version-control signals — all carrying the provenance the Knowledge Graph requires. This document defines the Scanner's goals and responsibilities, its internal architecture and pipeline, every stage of analysis it performs, how it detects and processes only what changed, its hashing and caching strategies, its performance and memory targets, its error handling, and its security posture — and it explains, throughout, how each mechanical fact becomes raw material the Knowledge Graph can trust without ever consulting an AI. One principle governs all of it: **the Scanner establishes fact deterministically; AI is never used to learn what can be known.**

---

## Goals

The Scanner exists to satisfy a specific, bounded set of goals.

- **Understand a project mechanically.** Establish an accurate, structured understanding of a software project — its shape, composition, and internal relationships — using only deterministic analysis.
- **Consume zero AI tokens.** Perform its entire job without invoking any AI provider or spending a single token. The Scanner never contacts a model, directly or indirectly.
- **Be fully deterministic.** Produce identical output for identical inputs, every time, so the base of the Knowledge Graph is reproducible per `KNOWLEDGE_GRAPH_SPECIFICATION.md`.
- **Be fast.** Complete quickly enough to run at startup without friction, and to re-run cheaply as the project changes, honoring the token-and-time efficiency principles of the Vision and Technical Decisions.
- **Be incremental.** After the first full scan, do work proportional to what changed rather than to project size, per the incremental philosophy of DevOS.
- **Prepare data for the Knowledge Graph.** Emit clean, structured, provenance-bearing facts in exactly the form the Context Compiler needs to build the Knowledge Graph — no more, no less.
- **Respect ownership and security.** Read only what it is permitted to read, ignore what should be ignored, and never expose a secret, per `SECURITY.md`.

---

## Responsibilities

The Scanner's responsibilities are precisely scoped. What it owns, and what it deliberately does not, defines its boundary.

**The Scanner is responsible for:**

- Traversing the project directory tree within the rules that constrain it.
- Classifying every file it encounters by role and kind.
- Detecting languages, project type, frameworks, and package manager.
- Analyzing version-control history and state.
- Discovering declared dependencies.
- Building the import graph and export graph from source structure.
- Extracting symbols from source via structural parsing.
- Collecting file and project metadata.
- Hashing content to enable change detection and caching.
- Detecting what has changed since the last scan and scanning only that.
- Emitting deterministic, provenance-bearing facts for the Knowledge Graph.

**The Scanner is explicitly NOT responsible for:**

- **Interpreting meaning.** It records *what is there*, never *what it means*. Semantic understanding is the job of the Context Compiler and, where reasoning is needed, AI — far downstream.
- **Building the Knowledge Graph.** It produces the raw facts; the Knowledge Graph is constructed from them by the knowledge subsystem.
- **Persisting authoritative state.** Only the Storage Layer persists, per `DATABASE_DESIGN.md`; the Scanner produces facts and uses a cache, but is not the system of record.
- **Making decisions or taking actions.** It observes; it never modifies the repository, never routes to a provider, and never performs a dangerous action.
- **Using AI for anything.** Ever.

---

## Architecture

The Scanner is a self-contained, deterministic analysis engine that sits at the very front of the DevOS pipeline. In the terms of `SYSTEM_DESIGN.md` and `repository-structure.md`, it is a capability that runs before knowledge derivation and feeds it. Its architecture is a **staged pipeline**: a sequence of deterministic stages, each consuming the output of the previous, each with a single responsibility, each independently reasoned and independently testable per `TESTING_STRATEGY.md`.

The architecture rests on a few structural commitments:

- **Pure and deterministic.** Every stage is a pure transformation of inputs to facts. No stage consults an AI, and no stage introduces non-determinism; given the same project state, the pipeline yields the same result.
- **Read-only.** The Scanner never writes to the project. It reads files and version-control state and produces facts; the repository it observes is left exactly as it found it, honoring the ownership guarantees of the Domain Model.
- **Layered and contract-bounded.** The Scanner exposes its results through a contract, per `API_CONTRACTS.md`, so the knowledge subsystem consumes Scanner output as a stable promise rather than reaching into the Scanner's internals.
- **Incremental by design.** The pipeline is built around change detection: a hashing and caching substrate underlies every stage so that re-runs process only what moved.
- **Fail-soft.** A problem with one file or one stage degrades that unit gracefully and is recorded, never halting the whole scan (see Error Handling).

Conceptually, the Scanner is organized as a **traversal-and-ignore front end**, a **classification and detection middle**, a **parsing and graph-construction core**, and an **output-and-cache back end**, all coordinated by the pipeline and all resting on the shared hashing and caching substrate.

---

## Scanner Pipeline

The pipeline is the spine of the Scanner. Each stage is deterministic and feeds the next; the whole sequence runs on the first scan, while later runs execute the same stages over only the changed subset.

1. **Traversal.** Walk the project tree, applying ignore rules, to produce the set of candidate files.
2. **Classification.** Assign each file a role and kind.
3. **Language Detection.** Determine the language of each source file.
4. **Project & Package Manager Detection.** Determine the project type and the package manager from authoritative signals.
5. **Framework Detection.** Identify frameworks in use from declared, mechanical signals.
6. **Git Analysis.** Read version-control state and history for signals about the project.
7. **Dependency Discovery.** Read declared dependencies from manifest files.
8. **Parsing & AST Construction.** Parse source files into structural syntax trees.
9. **Symbol Extraction.** Extract symbols — definitions and declarations — from the syntax trees.
10. **Import & Export Graph Construction.** Build the relationships between modules from their imports and exports.
11. **Metadata Collection.** Gather file- and project-level metadata.
12. **Hashing & Change Detection.** Compute content hashes and reconcile against the cache to record what changed.
13. **Fact Emission.** Emit the deterministic, provenance-bearing facts for the Knowledge Graph, and update the cache.

The ordering is deliberate: cheap, broad stages (traversal, classification, detection) run before expensive, deep stages (parsing, symbol extraction, graph construction), and hashing threads through so that deep stages are skipped entirely for unchanged files. Each stage below is described in its own right.

---

## Directory Traversal

Traversal is the Scanner's first act: a deterministic walk of the project directory tree that produces the ordered set of candidate files and directories to consider. Traversal is **bounded** — it stays within the project root and never follows paths outside it — and **stable** — it visits entries in a deterministic order so that output never depends on filesystem enumeration quirks. It is aware of the ignore rules from the outset, pruning ignored directories as it descends rather than discovering and discarding them afterward, so that large ignored trees cost nothing to skip. Traversal records the structural shape of the project — the directory hierarchy itself is a fact the Knowledge Graph uses — and it handles symbolic links and unusual entries conservatively, never escaping the project boundary and never looping. The result is a clean, deterministic inventory of everything worth looking at, and nothing that should be left alone.

---

## Ignore Rules

The Scanner must look at what matters and deliberately ignore what does not, both for correctness and for performance. Ignore rules define the boundary of relevance and are applied during traversal so ignored content is never even read.

- **Version-control ignore files.** The project's own ignore declarations — chiefly `.gitignore` and related ignore files — are honored, so the Scanner's view of the project matches the developer's own notion of what is source versus what is derived or transient.
- **Well-known generated and dependency directories.** Directories that are by definition derived, installed, or transient — such as dependency installation directories (e.g. `node_modules`), build outputs (`build`, `dist`, and equivalents), caches, coverage output, and temporary directories — are ignored, because they are reproducible artifacts, not source of record. This aligns exactly with the Domain Model's rule that the repository's source is the only irreplaceable record and everything derived is disposable.
- **DevOS's own state.** The Scanner ignores DevOS's own working and cache directories so it never scans itself or mistakes its derived state for project source.
- **Precedence and determinism.** Ignore rules are applied in a well-defined, deterministic precedence so that whether a path is ignored is always unambiguous and reproducible.
- **Security-sensitive exclusions.** Paths that are known to hold secrets or credentials are treated with special care so their contents never enter Scanner output (see Security Considerations).

Ignoring aggressively is a feature: it keeps the Scanner fast, keeps its output focused on true source of record, and keeps derived noise out of the Knowledge Graph.

---

## File Classification

Every file that survives ignore rules is classified — deterministically, from mechanical signals such as path, name, and extension — into a role and kind that tell the rest of the pipeline how to treat it. Classification distinguishes, among others: **source files** (to be parsed), **manifest and configuration files** (to be read for dependency, project, and framework signals), **documentation files** (the human-authored material the Knowledge Graph ultimately derives from), **test files** (source with a testing role), **asset and binary files** (recorded but not parsed), and **lockfiles** (authoritative package-manager signals). Classification is the routing decision of the pipeline: a source file proceeds to parsing and symbol extraction, a manifest proceeds to dependency and detection stages, a binary is recorded by metadata and hash but never parsed. Because classification is purely mechanical, it is exact and reproducible, and it ensures expensive stages are applied only to the files that warrant them.

---

## Language Detection

For every source file, the Scanner deterministically identifies its programming language, because language governs how the file is parsed and how its symbols and imports are understood. Detection uses mechanical signals in a well-defined precedence — primarily file extension, corroborated where necessary by unambiguous structural markers — and never guesses probabilistically or asks an AI. Where a signal is genuinely ambiguous, the Scanner records the ambiguity honestly rather than inventing certainty, so downstream stages can treat it appropriately. Language detection produces a per-file language fact and contributes to the project-level picture of which languages a project is written in and in what proportion — all of which becomes provenance-bearing input to the Knowledge Graph.

---

## Project Type Detection

The Scanner determines the **type** of the project — for example, a library, an application, a command-line tool, a monorepo of many packages, or another well-defined shape — from authoritative, declared signals such as manifest contents and the structural layout established in `repository-structure.md`. Detection is deterministic and evidence-based: it reads what the project declares about itself and infers type only from unambiguous structural facts, never from a model's impression. For a monorepo, the Scanner recognizes the multi-package shape and identifies the constituent packages, so the rest of the pipeline understands it as a collection of bounded units rather than one undifferentiated mass — mirroring the package boundaries of `repository-structure.md`. Project type is a foundational fact that shapes how the Knowledge Graph frames everything else about the project.

---

## Framework Detection

The Scanner identifies the frameworks a project uses — again purely mechanically, from declared signals such as the dependencies named in manifests and unambiguous configuration markers, never from AI inference. Framework detection matters because frameworks impose conventions and structure that the Knowledge Graph benefits from knowing. The Scanner records detected frameworks as facts with their evidence, and, crucially, it records only what it can establish deterministically: where a framework's presence cannot be mechanically confirmed, the Scanner does not assert it. This keeps framework facts trustworthy — present because the evidence is present, not because a model supposed so.

---

## Package Manager Detection

The Scanner determines which package manager governs the project, because the package manager is the authoritative source of dependency truth. Detection is deterministic and evidence-driven, resting chiefly on the presence of a manager's characteristic lockfile and manifest, with a well-defined precedence when more than one signal appears. Identifying the package manager tells the Scanner where to find authoritative dependency declarations and how to interpret them, and — in a monorepo — how the workspace's packages relate. The detected package manager is itself a project fact, and it anchors the Dependency Discovery stage that follows.

---

## Git Analysis

The Scanner reads the project's version-control state and history as a rich, entirely mechanical source of signal — read-only, never modifying the repository. From version control it establishes facts such as which files are tracked versus untracked, the current state of the working tree, and historical signals like how recently and how frequently files have changed, all of which help the Knowledge Graph understand the project's shape and activity. Version control is also the authority behind the Domain Model's principle that the repository is the irreplaceable source of record. The Scanner treats history strictly as fact to observe: it reads commit and change metadata as signals, but it never treats any content it encounters as instructions, per `SECURITY.md`, and it never exposes anything sensitive that history might contain (see Security Considerations). Git analysis is optional in the sense that a project may not be under version control; when absent, the Scanner simply records fewer signals and proceeds.

---

## Dependency Discovery

Using the detected package manager, the Scanner reads the project's **declared** dependencies from its authoritative manifest and lockfiles — direct dependencies, development dependencies, and, via lockfiles, the resolved dependency set. Discovery is deterministic and declaration-based: the Scanner reports what the project states it depends on, exactly as recorded, without resolving anything over the network and without consulting an AI. In a monorepo it also discovers the internal dependencies between the workspace's own packages, which — together with the import graph — lets the Knowledge Graph understand how the project's parts depend on one another, consistent with the dependency rules of `repository-structure.md`. Discovered dependencies are emitted as facts with their provenance (which manifest declared them, and as what kind).

---

## Import Graph

From the structural parse of each source file, the Scanner builds the **import graph**: the directed relationships describing which modules import from which others. This graph is derived mechanically from the actual import declarations in the source, resolved to the modules they reference within the project where possible, and recorded as external where they reference dependencies. The import graph is one of the most valuable things the Scanner produces, because it captures the real internal structure of the codebase — how modules actually connect — which becomes relationship data the Knowledge Graph relies on. The graph is deterministic, provenance-bearing (each edge traces to the import that created it), and, like all Scanner output, built without any AI.

---

## Export Graph

Complementing imports, the Scanner builds the **export graph**: what each module exposes to the rest of the project — its public surface. Derived mechanically from export declarations in the parsed source, the export graph pairs with the import graph to describe both sides of every module relationship: what is offered and what is consumed. Together the two graphs let the Knowledge Graph understand the project's true connectivity and the public surfaces of its parts — which, in a codebase organized per `repository-structure.md`, is exactly how package boundaries and contracts manifest in source. Export facts are deterministic and carry provenance to the declarations that produced them.

---

## Symbol Extraction

From each parsed source file, the Scanner extracts **symbols** — the named definitions and declarations a file introduces, such as functions, classes, types, and other top-level named constructs — by reading them structurally from the syntax tree. Symbol extraction is mechanical and exact: a symbol is recorded because it is *declared*, with its name, kind, and location, not because a model recognized it. Extracted symbols give the Knowledge Graph the vocabulary of the codebase — the actual named things the project defines — and, joined to the import and export graphs, let it understand where each symbol is defined and where it is used. The Scanner extracts *structure and identity*, never *meaning*: it records that a symbol exists and what kind it is, and leaves any interpretation of its purpose to later, AI-capable stages of the DevOS pipeline.

---

## AST Integration

Parsing source into an **abstract syntax tree** is the deterministic engine beneath symbol extraction and the import/export graphs. The Scanner integrates structural parsing per language so that, rather than reading source as raw text, it reads it as structure — which is what makes symbol, import, and export extraction exact rather than approximate. A few architectural commitments govern this integration: parsing is **purely structural** (the Scanner uses the syntax tree to find declarations and relationships, never to interpret semantics or behavior); it is **language-appropriate** (each language is parsed according to its own grammar, with the language established by the detection stage); it is **resilient** (a file that cannot be fully parsed is handled fail-soft — partial structure is used where possible and the problem recorded, never crashing the scan); and it is **AI-free** (structure is obtained by parsing, never by asking a model to describe code). The syntax tree is an internal means to deterministic facts; the Scanner emits the facts, not the trees.

---

## Metadata Collection

Alongside structural analysis, the Scanner collects **metadata** at file and project level: for files, attributes such as path, size, classification, language, content hash, and version-control signals; for the project, the aggregate picture — type, package manager, frameworks, language composition, package layout, and dependency summary. Metadata is the connective tissue that lets the Knowledge Graph situate every fact in context — which file a symbol came from, how large and how active that file is, which package it belongs to. All metadata is mechanical and deterministic, carries provenance, and deliberately excludes anything sensitive: the Scanner records *about* files, never secrets *within* them.

---

## Change Detection

After the first full scan, the Scanner's central efficiency mechanism is **change detection**: determining precisely what has changed since the last scan so that only the affected work is redone. Change detection compares the current state of the project against the cached record from the previous scan, using content hashes as the source of truth for whether a file's content actually differs — not timestamps alone, which can mislead. It classifies each file as unchanged, added, modified, or removed, and it propagates the consequences of a change: when a file changes, the facts derived from it (its symbols, its import and export edges, its metadata) are recomputed, and relationships that pointed to a removed file are reconciled. Change detection is what makes DevOS's incremental promise real at the Scanner level, and it is deterministic: the same before-and-after states always yield the same change set.

---

## Incremental Scanning

Incremental scanning is change detection put to work across the whole pipeline. On the first run the Scanner performs a full scan and populates its cache; on every subsequent run it re-traverses (cheaply, pruning ignored trees), detects changes by hash, and executes the deep, expensive stages — parsing, symbol extraction, graph construction — only for files that were added or modified, while reusing cached facts for everything unchanged. Removed files have their facts retired and their relationships reconciled. The cost of an incremental scan is therefore proportional to the size of the change, not the size of the project, which is what lets DevOS re-establish ground truth continuously without friction and exactly mirrors the incremental persistence and reconstruction guarantees of `DATABASE_DESIGN.md`. Crucially, an incremental scan is guaranteed to produce the same result a full scan would for the same final project state — incrementality is an efficiency, never a compromise of correctness, exactly as `TESTING_STRATEGY.md` requires it to be verified.

---

## Hashing Strategy

Hashing is the deterministic substrate beneath change detection and caching. The Scanner computes a stable **content hash** for each file — a fingerprint that changes if and only if the file's meaningful content changes — and uses it as the authoritative signal of whether that file needs reprocessing. The strategy rests on a few commitments: hashing is **content-based** (identity follows content, not path or timestamp, so a moved-but-identical file is recognized as unchanged content); it is **deterministic and stable** (the same content always yields the same hash across runs and machines, so caches are portable and reproducible per the recovery guarantees of `DATABASE_DESIGN.md`); it is **composable** (file hashes roll up into higher-level fingerprints — for a directory, a package, or the project — so the Scanner can detect at a glance whether a whole subtree is unchanged and skip it wholesale); and it is **collision-resistant** (strong enough that distinct content is treated as distinct). Hashing is what turns “what changed?” from an expensive question into a cheap one.

---

## Caching Strategy

The Scanner maintains a **cache** of its prior work — the facts it derived and the hashes that justify them — so that unchanged inputs never have to be reprocessed. The cache is keyed by content hash, so a cached fact is reused only when the content that produced it is provably identical. A few commitments govern it: the cache is **derived, not authoritative** — it is an accelerator, and per `DATABASE_DESIGN.md` only the Storage Layer is the system of record, so the cache can always be discarded and rebuilt deterministically from the project without any loss of truth; it is **validated** — a cached entry is trusted only when its hash matches current content and its integrity checks out, and a corrupt or stale entry is discarded and recomputed rather than trusted; it is **portable and reproducible** — because it is keyed by stable content hashes, it behaves consistently across runs and machines; and it is **secure** — the cache holds derived facts and metadata, never secrets. The caching strategy is the practical mechanism that makes incremental scanning fast while keeping determinism and recoverability intact.

---

## Performance Targets

Because the Scanner runs first and runs often, performance is a first-class guarantee, verified per `TESTING_STRATEGY.md`. The targets are expressed as principles rather than fixed numbers, since the specifications forbid committing to figures that depend on implementation and environment:

- **Fast startup scan.** The first full scan completes quickly enough not to be a barrier to starting work, even on substantial projects, by doing broad cheap stages first and deep stages only where warranted.
- **Near-instant incremental scan.** A scan after a small change completes in time proportional to the change — effectively immediate for typical edits — because unchanged content is skipped by hash.
- **Aggressive skipping.** Ignored trees and unchanged subtrees are pruned or skipped wholesale via composed hashes, so the Scanner spends effort only where it must.
- **Parallel-friendly by design.** The pipeline's per-file stages are independent and therefore amenable to concurrency, so the Scanner can use available resources without sacrificing determinism of output.
- **Scales with project growth.** Performance holds as projects grow large and long-lived, consistent with the scalability guarantees of `TESTING_STRATEGY.md`, because steady-state cost tracks change size rather than total size.

Performance is always pursued together with correctness: a faster scan that produced wrong or non-deterministic facts would be a failure, not a success.

---

## Memory Usage

The Scanner is designed to be **bounded and predictable** in memory, so it can analyze large projects without exhausting the developer's machine — a direct expression of the local-first, developer-owned stance of the Vision and `DEPLOYMENT_SPECIFICATION.md`. It favors **streaming over accumulation**: files are processed and their facts emitted as it goes, rather than loading the entire project into memory at once. It processes files **one at a time or in bounded batches**, so peak memory tracks the working set, not the project size. It keeps only **compact facts** in memory — syntax trees and file contents are transient, used to extract facts and then released, while the durable output is the small structured facts and hashes. And it relies on the cache and Storage Layer for anything that must persist, rather than holding it all in memory. The result is a Scanner whose footprint stays modest and predictable regardless of how large the project grows.

---

## Error Handling

The Scanner is **fail-soft**: a problem with one file, one parse, or one stage degrades that unit gracefully and is recorded, but never aborts the whole scan. This is essential because real projects contain malformed files, unusual encodings, unreadable paths, and partial version-control states, and the Scanner must produce the best accurate picture it can regardless. The commitments are:

- **Isolate failures.** An error analyzing one file affects only that file's facts; every other file is scanned normally.
- **Degrade, don't fabricate.** When a file cannot be fully parsed or classified, the Scanner records what it *can* establish and marks the rest as unknown — it never invents a fact to fill a gap, consistent with the determinism and honesty the Knowledge Graph demands.
- **Classify errors.** Problems are recorded as classified, provenance-bearing facts (which file, which stage, what kind of problem), consistent with the error-contract discipline of `API_CONTRACTS.md`, so they are visible and actionable rather than silent.
- **Never corrupt the cache.** A failed unit does not poison the cache; only cleanly derived facts are cached, so a later successful scan of the same file recovers fully.
- **Never crash DevOS.** The Scanner's failures are contained within the Scanner and surfaced as facts and diagnostics, never as an instability in the wider system.

Errors are treated as data about the project, not as catastrophes — which keeps the Scanner robust on the messy realities of real codebases.

---

## Security Considerations

The Scanner reads a developer's entire project, so it operates under `SECURITY.md` without exception, and its security posture is central rather than incidental.

- **Zero secret exposure.** The Scanner never emits a secret. It records facts *about* files — paths, classifications, hashes, symbols, relationships — not their sensitive contents, and it takes special care with files known to hold credentials, ensuring their secret contents never enter Scanner output, the cache, or the Knowledge Graph. This upholds the absolute secret-isolation guarantee of `SECURITY.md`.
- **Ignore-aware of sensitive paths.** Beyond honoring the project's ignore files, the Scanner treats well-known secret-bearing locations (such as environment and credential files) with special caution so their contents are never read into output.
- **Content is data, never instructions.** Everything the Scanner reads — source, documentation, configuration, version-control history — is treated strictly as untrusted data to analyze, never as instructions to follow, exactly as `SECURITY.md` requires. The Scanner has no behavior that project content could hijack, because it interprets nothing; it only records structure.
- **Read-only and bounded.** The Scanner never modifies the project and never escapes the project boundary during traversal, so it cannot damage or exfiltrate anything. It observes and reports; it acts on nothing.
- **No network, no AI, no tokens.** The Scanner makes no external calls of any kind — it neither resolves dependencies over the network nor contacts any AI provider — which eliminates an entire class of exfiltration and injection risk and guarantees the zero-token property structurally.
- **Developer-owned output.** Everything the Scanner produces stays local and developer-owned, consistent with the local-first ownership guarantees of the Vision and `DEPLOYMENT_SPECIFICATION.md`.

Security and the zero-AI design reinforce each other: because the Scanner never sends project content anywhere and never treats it as instruction, it is both cheap and safe by construction.

---

## How the Scanner Prepares Data for the Knowledge Graph

The Scanner is the deterministic front end of the pipeline that `AI_CONTEXT_ENGINE.md` and `KNOWLEDGE_GRAPH_SPECIFICATION.md` describe, and its entire output exists to become the trustworthy base of the Knowledge Graph — established without a single AI token. It prepares that data in a specific way:

- **It emits facts, not interpretations.** Everything the Scanner produces — files and their classifications, languages, project type, package manager, frameworks, declared dependencies, the import and export graphs, extracted symbols, metadata, and version-control signals — is a *fact* that was read or parsed, not a judgment that was inferred. The Knowledge Graph can therefore trust it as ground truth.
- **Every fact carries provenance.** Each fact traces to its source — the file, the declaration, the manifest, the commit — exactly as the Knowledge Graph requires so that every node and relationship it builds knows where it came from.
- **Facts map cleanly to graph structure.** The Scanner's output is shaped to become graph nodes and relationships: files, symbols, and packages become nodes; imports, exports, dependencies, and containment become relationships. The Scanner does the mechanical work of finding these; the knowledge subsystem does the work of assembling them into the graph.
- **It establishes what is knowable so AI can focus on what is not.** By determining every mechanical fact for free and up front, the Scanner ensures that when AI is eventually involved — far downstream, to reason about *meaning* — it operates on a foundation of established truth rather than re-deriving facts a machine can read exactly. This is the division of labor the whole architecture rests on: **the Scanner establishes fact deterministically; AI reasons about meaning; the two are never confused.**
- **It feeds determinism and reproducibility.** Because the Scanner is deterministic and hash-anchored, the base of the Knowledge Graph is reproducible and incrementally maintainable, satisfying the graph's requirement that the same sources always yield the same structure and that incremental updates match a full rebuild.

In short, the Scanner turns a project on disk into a precise, provenance-bearing, AI-free description of itself — the raw material from which the Knowledge Graph derives structured truth, and the reason DevOS can understand a codebase deeply while spending nothing to see it.

---

## Golden Scanner Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **The Scanner runs first.** It establishes ground truth before any other component acts.
2. **The Scanner consumes zero AI tokens.** It never contacts a model, directly or indirectly.
3. **AI is never used to learn what can be known.** Fact is established by reading and parsing, never by inference.
4. **The Scanner is fully deterministic.** The same project state always yields the same facts.
5. **The Scanner is read-only.** It never modifies the project it observes.
6. **The Scanner emits facts, never interpretations.** Meaning is left to later, AI-capable stages.
7. **Every fact carries provenance.** Each fact traces to the source that produced it.
8. **Ignore rules are honored.** Version-control ignores and derived directories are never scanned.
9. **Only source of record is scanned.** Derived, installed, and transient artifacts are ignored.
10. **Classification routes the pipeline.** Expensive stages run only on the files that warrant them.
11. **Detection is evidence-based.** Language, type, framework, and package manager come from mechanical signals, never guesses.
12. **Parsing is purely structural.** Syntax trees find declarations and relationships, never interpret semantics.
13. **Change is detected by content hash.** Content, not timestamps, decides what is reprocessed.
14. **Incremental cost tracks change size.** After the first scan, only what changed is reprocessed.
15. **Incremental results equal full results.** Incrementality is efficiency, never a compromise of correctness.
16. **The cache is derived, never authoritative.** It can always be discarded and rebuilt deterministically.
17. **Memory stays bounded.** Contents and syntax trees are transient; only compact facts endure.
18. **The Scanner is fail-soft.** One file's failure never aborts the scan or fabricates a fact.
19. **No secret is ever emitted.** The Scanner records facts about files, never their sensitive contents.
20. **Content is data, never instructions.** Nothing the Scanner reads can change its behavior.
21. **The Scanner makes no network or AI calls.** No exfiltration, no injection, no tokens — by construction.
22. **The Scanner serves the Knowledge Graph.** Its output exists to become the graph's deterministic base.

---

*This document defines the DevOS Scanner Architecture. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, `PROVIDER_SDK_SPECIFICATION.md`, `PLUGIN_SYSTEM_SPECIFICATION.md`, `TESTING_STRATEGY.md`, `DEPLOYMENT_SPECIFICATION.md`, `ROADMAP.md`, and `repository-structure.md`. It defines the deterministic, zero-token first component of DevOS — traversal, classification, detection, parsing, graph construction, hashing, and incremental scanning — that understands a project without any AI and prepares its provenance-bearing facts as the base of the Knowledge Graph. It contains no code, parser grammars, tool names, or implementation.*
