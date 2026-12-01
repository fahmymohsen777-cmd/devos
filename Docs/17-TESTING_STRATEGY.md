# Testing Strategy

**Version 1.0**

> This document defines the quality assurance philosophy of DevOS — how DevOS proves correctness, reliability, security, and determinism. It is not a testing framework, not implementation, and not unit-test documentation. It names no testing library, no test runner, and no continuous-integration tool, and it contains no code. It defines *what must be verifiable, how each guarantee is proven, and the rules verification must always obey* — conceptually, never mechanically.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, `PROVIDER_SDK_SPECIFICATION.md`, and `PLUGIN_SYSTEM_SPECIFICATION.md`. It verifies the guarantees those documents make — the deterministic Knowledge Graph, the validated Project Memory, the module contracts, the security trust model, provider neutrality, and plugin isolation. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this document contains no code, no test framework, no library, and no tooling — concepts and contracts only.

---

## Executive Summary

An AI Operating System asks for an extraordinary amount of trust. It reads a developer's code, derives a project's truth, accumulates its experience, decides what context to send to external models, and proposes changes to real repositories. A developer will only grant that trust to a system that can *prove* it behaves correctly — not one that merely claims to. Trust, for DevOS, is not a matter of reputation or intention; it is earned continuously through verification, and verification is the entire subject of this document.

The stakes are higher than for ordinary software because DevOS combines two properties that are individually demanding and jointly severe: it is infrastructure that other work depends on, and it is AI-native, which means part of its behavior involves non-deterministic external models. A mission-critical engineering platform must therefore be relentless about the parts it controls — the Knowledge Graph, Memory, contracts, storage, security, routing — which are required to be deterministic and are held to deterministic verification, while treating the parts it does not control — provider output — as untrusted and validated at every turn. The result is a system whose own behavior is provably reliable even though the models it consults are not.

This specification defines the philosophy that everything important is testable, the conceptual layers at which DevOS is verified, the strategy for verifying each architectural guarantee, how failure and recovery themselves are tested, how AI-specific behavior is validated without depending on any model's whims, and the immutable rules that bind verification. Above all it defines the **Confidence Pipeline** — the discipline by which architecture becomes verification, verification becomes measured confidence, and only sufficient confidence becomes a release. Throughout, one principle governs: **testing is part of the architecture, not an activity performed after it — a guarantee that cannot be verified is not considered real.**

---

## Testing Philosophy

The foundational belief of DevOS quality is that **everything important is testable — and therefore everything important is tested.** If a property matters to correctness, reliability, security, or determinism, it must be expressible as something that can be verified; a guarantee that cannot be verified is treated as unmet. Verification is designed into each subsystem from the start, which is what makes the following all true at once:

- **Architecture is testable.** The structural rules of DevOS — layering, dependency direction, single ownership, the flow of a request — are stated precisely enough to be checked, so the architecture is verified to actually hold, not merely documented.
- **Contracts are testable.** Every module contract from `API_CONTRACTS.md` — its preconditions, postconditions, guarantees, and classified failures — is verifiable independently of how the module is built, because consumers depend on the promise and the promise can be checked.
- **Security is testable.** Every guarantee of `SECURITY.md` — secret isolation, boundary enforcement, validation-before-execution, approval requirements — is verified, including by adversarial testing that tries to violate it. Security is proven, not presumed.
- **Knowledge integrity is testable.** The Knowledge Graph's determinism, provenance, confidence, and conflict resolution are verifiable: the same sources must yield the same graph, and integrity rules must hold.
- **Memory behavior is testable.** Project Memory's learning from evidence, validation, confidence, expiration, and its subordination to knowledge are all verifiable — including the rule that memory never overrides knowledge.
- **Providers are testable.** Provider neutrality, capability discovery, routing, failure handling, and output validation are verified without depending on any specific model's responses, using controlled substitutes at the provider boundary.
- **Plugins are testable.** Plugin isolation, least-privilege permissions, manifest evaluation, and failure containment are verifiable, including attempts to escape the sandbox or exceed granted capability.

Because each subsystem was designed to be verifiable, verification composes: proven parts, connected by proven contracts, yield a system whose behavior as a whole can be trusted.

---

## Testing Layers

DevOS is verified at conceptual layers, each answering a different question about correctness. The layers are complementary; confidence comes from all of them together, not any one alone.

- **Unit Testing.** Verifies the smallest units of behavior in isolation — that a single piece of logic does exactly what it should. It targets behavior, never internal mechanics.
- **Module Testing.** Verifies a whole module fulfills its single cohesive responsibility, honoring its own preconditions and postconditions independent of its neighbors.
- **Contract Testing.** Verifies that the agreements between modules hold: each provider of a contract honors it, and each consumer depends only on it. This is what lets implementations evolve while promises stay stable.
- **Knowledge Graph Testing.** Verifies that knowledge is derived deterministically, carries provenance and confidence, resolves conflicts in-graph, admits no secret, and can be reconstructed identically from the same sources.
- **Memory Testing.** Verifies that memory is learned only from evidence, validated before trust, scored, expired and forgotten correctly, project-scoped, and never permitted to override knowledge.
- **Security Testing.** Verifies the guarantees of `SECURITY.md` across every boundary, including adversarial attempts to leak a secret, bypass validation, or cross a boundary without clearance.
- **Provider Testing.** Verifies provider neutrality, capability discovery, deterministic routing, failure handling, and mandatory output validation — using controlled provider substitutes so results do not depend on a live model.
- **Plugin Testing.** Verifies isolation, capability-based permissions, manifest evaluation, revocation, and failure containment — including attempted privilege escalation and sandbox escape.
- **Integration Testing.** Verifies that modules working together through their contracts produce correct, coherent behavior across a boundary or a chain of them.
- **End-to-End Testing.** Verifies a complete developer journey — a command through the full request lifecycle to a validated result — behaves correctly as a whole, consistent with the event flow in `API_CONTRACTS.md`.
- **Performance Testing.** Verifies that responsiveness, incremental execution, and scalability meet expectations, so the system stays fast as projects grow.
- **Regression Testing.** Verifies that what once worked still works — that a change has not silently broken an established guarantee. Every fixed defect becomes a permanent guard.
- **Compatibility Testing.** Verifies that contracts, provider capabilities, plugin manifests, and persisted-state shapes evolve without breaking existing expectations, consistent with the versioning and compatibility rules across the specifications.
- **Future Testing.** The layering is open. New kinds of verification will be added as DevOS grows; each must uphold every rule in this document and never lower the bar.

---

## Verification Strategy

Each architectural guarantee has a defined way of being proven. Verification targets *observable behavior and stated guarantees*, never internal implementation, so that the proof survives any rewrite of the mechanism behind it.

- **Knowledge.** Verified by determinism and integrity: identical sources produce an identical graph; provenance and confidence are present; conflicts resolve in-graph; incremental updates match full reconstruction; no secret is ever admitted.
- **Memory.** Verified by evidence and subordination: memory forms only from sufficient evidence, is validated and scored, expires and is forgotten as specified, stays project-scoped, and never overrides knowledge.
- **Context.** Verified by fidelity and minimality: assembled context is relevant and dependency-complete, compression preserves meaning, no raw documentation or secret leaves, and the context score reflects real quality.
- **Contracts.** Verified by conformance: every contract's preconditions, postconditions, guarantees, and classified errors hold for its provider, and consumers rely only on the promise — validation always precedes execution.
- **Storage.** Verified by faithfulness and recoverability: persisted state never changes meaning, immutable objects are never altered, integrity is detected, and recovery and reconstruction return a known-good state, consistent with `DATABASE_DESIGN.md`.
- **Security.** Verified adversarially: the guarantees of `SECURITY.md` are actively attacked — attempts to leak secrets, skip validation, or bypass approval must all fail. Security passes only when it withstands hostile effort.
- **Routing.** Verified by determinism and policy: the same task under the same policy, capabilities, and health yields the same route; routing honors capability, security constraints, and preference, and never couples to a specific vendor.
- **Plugin Isolation.** Verified by containment: a plugin can reach only its granted, contract-mediated capabilities; attempts to touch knowledge, memory, storage, providers, secrets, or another plugin must be refused.
- **Provider Neutrality.** Verified by substitution: swapping the provider behind the Provider Abstraction Layer changes results only as capability differs, never how DevOS thinks; no provider-specific behavior appears in the core.

---

## Failure Testing

A system is only as trustworthy as its behavior when things go wrong, so failure is tested as deliberately as success. DevOS verifies that every failure is classified, contained, and recovered from — never silently swallowed and never allowed to corrupt state.

- **Provider Failure.** Timeouts, unavailability, invalid responses, and rate limits are simulated to verify that DevOS classifies each, falls back by policy, and never trusts or is destabilized by a failing provider.
- **Storage Failure.** Integrity, tamper, and ownership faults are induced to verify that damaged state is detected and recovered or reconstructed rather than trusted, and that meaning is never altered in the process.
- **Permission Failure.** Attempts to act beyond granted capability — by a plugin or any participant — are verified to be denied, classified, and audited, changing nothing.
- **Security Failure.** Vetoes and missing approvals are verified to stop the request cleanly, without softening, bypass, or partial effect, and to be audited.
- **Contract Failure.** Unmet preconditions and boundary errors are verified to be classified and to prevent any partial, untraceable side effect — no error crosses a boundary unclassified.
- **Plugin Failure.** Crashes, hangs, and misbehavior are verified to be contained at the plugin boundary, never reaching the core or another plugin.
- **Recovery.** The paths back to a known-good state — reconstruction from sources, restoration from snapshots — are verified to be deterministic and faithful.
- **Graceful Degradation.** The system is verified to continue with reduced capability when a non-core part fails: a missing provider reroutes, a failed plugin is simply absent, and the core remains whole.

Failure testing deliberately exercises the unhappy paths, because the guarantees that matter most are precisely the ones that hold when something breaks.

---

## AI-Specific Testing

The AI-native parts of DevOS require verification that respects a hard boundary: **DevOS's own behavior must be deterministic and is tested as such, while a model's generative output is non-deterministic and is validated rather than asserted.** DevOS never tests that a model returns a specific answer; it tests that its own intelligence is correct and that provider output is always properly handled.

- **Context Quality.** Verified that compiled context is relevant, complete, minimal, secret-free, and free of raw documentation, and that the context score honestly reflects quality — all deterministic properties of DevOS's own compilation.
- **Context Assembly.** Verified that assembly selects the right knowledge, expands dependencies for completeness, and prefers higher confidence — given the same graph and task, deterministically.
- **Provider Routing.** Verified deterministic and policy-driven under fixed inputs, using controlled provider substitutes so the routing decision is checked independently of any live model.
- **Memory Learning.** Verified that learning triggers only on sufficient evidence, that accepted and rejected outcomes shape memory correctly, and that nothing learned overrides knowledge.
- **Knowledge Confidence.** Verified that confidence is derived from its defined factors, never manually set, and that assembly prefers higher-confidence knowledge — consistent with the Knowledge Confidence concept in `KNOWLEDGE_GRAPH_SPECIFICATION.md`.
- **Deterministic Behavior.** Verified that everything DevOS owns — derivation, assembly, compilation, routing, persistence — is reproducible: same inputs and state, same result, every time.
- **Hallucination Resistance.** Verified that DevOS grounds providers in compiled project truth and validates their output, so that unsupported or fabricated content is caught and never treated as authoritative — the system's defense against a model's mistakes.

The governing rule: **DevOS is proven; providers are validated.** Correctness of the system never depends on the correctness of a model.

---

## Security Testing

Security testing is the adversarial arm of verification and is governed entirely by `SECURITY.md`. Because security guarantees are the ones an attacker most wants to break, they are verified by actively trying to break them rather than by confirming they exist. Secret isolation is tested by attempting to make a secret appear in a context, a request, a log, an audit event, the graph, memory, or a plugin's reach — every such attempt must fail. Boundary enforcement is tested by attempting to reach a provider before clearance, act without approval, or cross a trust boundary unchecked — all must be refused. The AI-native defenses are tested by feeding hostile ingested content and provider output to confirm they are treated as untrusted data, never obeyed as instructions, and that poisoning attempts on knowledge or memory are detected and rejected. Plugin containment is tested by attempting sandbox escape and privilege escalation. Every dangerous-action path is tested to confirm it halts for explicit developer approval. Security passes verification only when it withstands deliberate, creative, hostile effort — and any weakening of a security guarantee is a release-blocking failure, never a tolerated risk.

---

## Performance Testing

Performance is a guarantee, so it is verified, not hoped for. **Latency** is verified so the system feels immediate for common developer actions and fails fast rather than hanging when it cannot proceed. **Incremental execution** is verified to do work proportional to change rather than to total project size — incremental knowledge updates, incremental persistence, and incremental assembly must cost in proportion to what changed — and to yield exactly the same result a full execution would for the same inputs, so efficiency never compromises correctness. **Scalability** is verified against large, long-lived projects, confirming that responsiveness holds as knowledge, memory, and history grow. **Context generation** is verified to produce minimal, high-quality context efficiently, honoring the token-efficiency principle without sacrificing fidelity. Performance is always verified together with correctness: a fast result that is wrong, unsafe, or meaning-altering is a failure, never a success.

---

## Testing Decision Records (TSR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), Context (CDR), Architecture/Contract (ADR), Knowledge (KDR), Memory (MDR), Storage (STR), Provider (PDR), and Plugin (PLR) records: durable decisions with explicit reasoning, open to future review.

### TSR-1: Verification is part of the architecture

| Field | Detail |
|---|---|
| **Decision** | Every subsystem is designed to be verifiable; a guarantee that cannot be verified is treated as unmet |
| **Reason** | Trust in infrastructure comes from proof, not intention |
| **Consequences** | Testability is a design requirement, not an afterthought |
| **Trade-offs** | Designs must be shaped for verifiability up front |
| **Review Trigger** | Never for weakening |

### TSR-2: Test behavior and guarantees, never implementation

| Field | Detail |
|---|---|
| **Decision** | Verification targets observable behavior and stated contracts, not internal mechanics |
| **Reason** | Implementations must be free to evolve while promises stay stable |
| **Consequences** | Tests survive rewrites; contracts are the unit of truth |
| **Trade-offs** | Requires precise contracts to test against |
| **Review Trigger** | Never for weakening |

### TSR-3: DevOS is proven; providers are validated

| Field | Detail |
|---|---|
| **Decision** | DevOS's own behavior is tested for determinism; provider output is validated, never asserted |
| **Reason** | The system is deterministic; external models are not |
| **Consequences** | Provider substitutes enable deterministic tests; output validation is mandatory |
| **Trade-offs** | Cannot assert specific model responses |
| **Review Trigger** | Never for weakening |

### TSR-4: Security is verified adversarially

| Field | Detail |
|---|---|
| **Decision** | Security guarantees are proven by trying to break them, and any weakness blocks release |
| **Reason** | Attackers test security whether or not DevOS does |
| **Consequences** | Secret-leak, bypass, poisoning, and escalation attempts must all fail |
| **Trade-offs** | Adversarial testing is demanding to design |
| **Review Trigger** | Never for weakening |

### TSR-5: Failure and recovery are tested deliberately

| Field | Detail |
|---|---|
| **Decision** | Unhappy paths, failures, and recovery are tested as rigorously as success |
| **Reason** | The guarantees that matter most are the ones that hold when things break |
| **Consequences** | Failures must be classified, contained, and recovered; degradation is graceful |
| **Trade-offs** | Requires deliberately inducing faults |
| **Review Trigger** | Never for weakening |

### TSR-6: Regressions become permanent guards

| Field | Detail |
|---|---|
| **Decision** | Every fixed defect becomes a lasting verification that it never returns |
| **Reason** | Trust erodes if resolved problems recur |
| **Consequences** | The regression guard grows monotonically over the project's life |
| **Trade-offs** | The body of verification only ever grows |
| **Review Trigger** | Never for weakening |

### TSR-7: Confidence is measured, not assumed

| Field | Detail |
|---|---|
| **Decision** | Release requires measured confidence from verification, never assumed readiness |
| **Reason** | A mission-critical platform ships on evidence, not optimism |
| **Consequences** | Insufficient confidence blocks release |
| **Trade-offs** | Readiness must be demonstrable |
| **Review Trigger** | Never for weakening |

---

## Anti-Patterns

These violate the testing philosophy and are forbidden.

- **Testing implementation instead of behavior.** Verifying internal mechanics rather than observable behavior and contracts. Such tests break on every rewrite and prove nothing durable; verify promises, not internals.
- **Skipping contract testing.** Trusting that modules interoperate without verifying their contracts. Contracts are the seams where systems fail; they are always verified.
- **Ignoring provider failures.** Testing only when a provider behaves. Provider timeouts, errors, and invalid output must be tested, because they are certain to happen.
- **Ignoring security testing.** Presuming security holds without attacking it. Unverified security is not security.
- **Ignoring regression.** Letting fixed defects recur. Every fix becomes a permanent guard.
- **Testing only happy paths.** Verifying success while neglecting failure, edge cases, and recovery. The unhappy paths carry the guarantees that matter most.
- **Asserting model output.** Testing that a provider returns a specific answer. DevOS validates provider output; it never depends on a model being deterministic.
- **Meaning-altering shortcuts.** Accepting a fast or convenient result that changes meaning or weakens a guarantee. Correctness, security, and determinism are never traded for a passing test.

---

## Confidence Pipeline

The Confidence Pipeline is how DevOS earns developer trust: not by asserting quality, but by continuously converting architecture into verification, verification into measured confidence, and only sufficient confidence into a release. It is the throughline of this entire document — the reason testing is called part of the architecture rather than a phase after it.

```
Architecture
   ↓
Verification
   ↓
Confidence
   ↓
Release
```

- **Architecture.** Every guarantee begins as an architectural decision made to be verifiable. Because each subsystem — knowledge, memory, contracts, storage, security, routing, providers, plugins — is designed with testability as a requirement, the architecture itself defines what must be proven. A guarantee the architecture cannot express as something verifiable is not considered real.
- **Verification.** Those guarantees are then actively proven at every layer — unit through end-to-end, deterministic where DevOS owns behavior, adversarial where security is concerned, and validating where providers are involved. Verification is continuous, not occasional: it runs as the system evolves, and every fixed defect becomes a permanent guard so confidence only accumulates.
- **Confidence.** The results of verification are read as a measured signal of readiness — which guarantees currently hold, which do not, and how strongly. **Confidence is measured, not assumed.** It is an evidence-based reading of the system's proven state, never a feeling about it, and it rises and falls with the verification behind it.
- **Release.** Only sufficient, measured confidence becomes a release. When verification shows a guarantee unmet — a broken contract, a security weakness, a lost determinism, an unhandled failure — confidence is insufficient and release is blocked until the guarantee is restored. A release is therefore a statement backed by evidence: *these guarantees have been proven to hold.*

The pipeline makes trust mechanical rather than aspirational. DevOS does not ask the developer to believe it is correct, secure, and deterministic; it earns that belief by measuring it, continuously, and by refusing to ship without the evidence. Confidence is the currency of trust, and verification is how DevOS mints it.

---

## Golden Testing Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Testing is part of the architecture.** Verification is designed in, never bolted on.
2. **Everything important is testable.** A guarantee that cannot be verified is treated as unmet.
3. **Verify behavior and contracts, never implementation.** Proofs must survive any rewrite.
4. **Every architectural guarantee is verified.** If the architecture promises it, verification proves it.
5. **Every contract is verified.** Providers honor their contracts; consumers depend only on them.
6. **DevOS is proven; providers are validated.** System correctness never depends on a model.
7. **Never assert model output.** Provider responses are validated, never assumed deterministic.
8. **Everything DevOS owns is deterministic and tested as such.** Same inputs and state, same result.
9. **Security is verified adversarially.** Guarantees are proven by trying to break them.
10. **A security weakness blocks release.** Unverified or broken security is never tolerated.
11. **No secret ever appears in any tested output.** Secret isolation is proven, not presumed.
12. **Knowledge integrity is verified.** Determinism, provenance, confidence, and reconstruction all hold.
13. **Memory never overrides knowledge, and this is verified.** Experience stays subordinate to truth.
14. **Failure paths are tested deliberately.** Unhappy paths are verified as rigorously as success.
15. **Failures are classified, contained, and recovered.** No error crosses a boundary unclassified.
16. **Graceful degradation is verified.** A non-core failure never takes down the core.
17. **Plugin isolation is verified.** Sandbox escape and privilege escalation attempts must fail.
18. **Provider neutrality is verified.** Swapping providers never changes how DevOS thinks.
19. **Every fixed defect becomes a permanent regression guard.** Resolved problems never silently return.
20. **Performance is verified with correctness.** A fast result that is wrong or unsafe is a failure.
21. **Confidence is measured, not assumed.** Readiness is an evidence-based reading of proven state.
22. **Release requires sufficient measured confidence.** DevOS ships on evidence, never optimism.

---

*This document defines the quality assurance philosophy of DevOS: the Testing Strategy. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, `PROVIDER_SDK_SPECIFICATION.md`, and `PLUGIN_SYSTEM_SPECIFICATION.md`. It defines how DevOS proves correctness, reliability, security, and determinism — verification as part of the architecture, confidence measured rather than assumed — and contains no code, test framework, library, or tooling.*
