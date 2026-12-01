# Provider SDK Specification

**Version 1.0**

> This document defines how AI providers integrate with DevOS — the architectural contract every provider must satisfy to become a first-class citizen inside the system. It is not implementation, not API documentation, and not an SDK reference. It names no protocol, no vendor SDK, and no code. It defines *what a provider must be, what it may do, what it must never do, and how DevOS treats it* — conceptually, never mechanically.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, and `API_CONTRACTS.md`. It elaborates the Provider, Provider Route, AI Request, and AI Response entities of the Domain Model, honors the Provider Router contract and Contract Integrity guarantees of `API_CONTRACTS.md`, and operates entirely within the trust model of `SECURITY.md`. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this document contains no code, no SDK surface, no protocol, and no programming-language syntax — concepts and contracts only.

---

## Executive Summary

The intelligence of DevOS does not live in any AI model. It lives in the Knowledge Graph that represents a project's truth, the Project Memory that accumulates its experience, and the Context Compiler that turns understanding into minimal, validated context. An AI provider is where that context is *executed* — where a compiled request becomes a generated response — but it is never where the project is understood. This separation is the single most important idea in this document: **DevOS thinks; providers execute.**

The reason to separate intelligence from providers is survival. The AI landscape changes faster than any other layer of the stack: models appear, improve, regress, change price, change terms, and disappear on timescales of months. A system whose architecture is entangled with a particular model inherits that instability and ages with that model. DevOS is designed to outlast any provider that exists today, so it treats every provider as an interchangeable executor behind a stable boundary. When a better model arrives, DevOS adopts it without changing how it thinks; when a model disappears, DevOS routes around it without losing a single piece of project knowledge or memory.

This specification defines the philosophy that makes providers replaceable, the full lifecycle of a provider from registration to removal, the conceptual capabilities a provider may expose and how DevOS discovers them, how DevOS routes work across providers by policy, how provider health and failure are handled, how providers are contained by security, and the immutable rules that bind them. Above all it defines the **Provider Abstraction Layer (PAL)** — the conceptual boundary that shields the Core Engine from every provider-specific behavior — which is one of the key architectural guarantees of DevOS. Throughout, one hierarchy is absolute: **DevOS owns intelligence; providers merely execute; and no provider ever owns knowledge, memory, context, or the developer's secrets.**

---

## Provider Philosophy

Five statements govern how DevOS regards every provider. They are absolute.

- **Providers are replaceable.** No provider is privileged, permanent, or assumed. Any provider can be added, swapped, or removed without changing how DevOS understands a project or how its architecture is shaped. Replaceability is a designed property, not an aspiration.
- **Providers never own project state.** Knowledge, memory, context, configuration, and secrets belong to the project and the developer, held by DevOS on the developer's machine. A provider receives only what a single request requires and retains nothing of the project by right. What a provider does with a request internally is outside DevOS's trust boundary and is never treated as project state.
- **Providers never define architecture.** No provider's capabilities, quirks, or limitations are allowed to shape the Domain Model, the module contracts, or the way DevOS thinks. Providers adapt to DevOS; DevOS never contorts itself to a provider. Storage serves architecture, and providers serve requests — neither defines it.
- **Providers execute requests.** A provider's role is precise and bounded: receive a compiled, validated, sanitized request and produce a response. Execution is its whole purpose. It does not reason about the project, remember it, or decide anything about it.
- **DevOS owns intelligence.** Understanding, memory, context assembly, routing, and validation are DevOS's own and never delegated. The provider supplies raw generative capability; DevOS supplies the intelligence that makes that capability useful, safe, and grounded in the actual project.

The governing sentence, inherited from the Vision and the AI Context Engine: **the provider is an interchangeable executor of intelligence that DevOS — not the provider — owns.**

---

## Provider Lifecycle

A provider moves through a defined lifecycle. Every stage is explicit; a provider never exists in an undefined condition, and never executes real work before it has been validated and understood.

- **Registration.** A provider is introduced to DevOS by the developer, who supplies the configuration needed to reach it — always by reference to a securely held credential, never the credential itself. Registration declares intent to use a provider; it grants no trust yet.
- **Validation.** DevOS validates the registration: the configuration is well-formed, the credential reference resolves, and the provider satisfies the contract this document defines. An invalid provider never advances.
- **Capability Discovery.** DevOS learns what the provider can do — which capabilities it exposes — and records that profile so routing can reason about it. Discovery precedes any routing decision; DevOS never assumes a capability it has not confirmed.
- **Health Check.** DevOS establishes whether the provider is currently reachable and responsive, forming an initial view of its availability before relying on it.
- **Activation.** A validated, discovered, healthy provider becomes eligible for routing. Activation makes it a candidate the router may choose; it does not force any work to it.
- **Execution.** When routing selects the provider for a task, it executes a single compiled, validated request and returns a response — which DevOS then validates before trusting. Execution is always per-request and always bounded.
- **Fallback.** When an active provider fails, is unavailable, or cannot satisfy a request's requirements, DevOS routes the request to another eligible provider by policy. Fallback preserves the developer's work in the face of any single provider's failure.
- **Deactivation.** A provider can be made ineligible for routing — temporarily, by policy or by degraded health, or deliberately by the developer — without being removed. A deactivated provider is simply not chosen.
- **Removal.** A provider can be fully removed by the developer. Because no provider owns project state, removal costs the project nothing: knowledge, memory, and context remain wholly intact, and routing simply proceeds without that provider.

The governing property: **a provider earns eligibility through validation, discovery, and health — and loses it cleanly — while the project's intelligence is never affected by any provider entering or leaving.**

---

## Provider Capabilities

A capability is a conceptual declaration of *a kind of work a provider can perform.* DevOS reasons about capabilities, never about specific models, so that routing depends on what is needed rather than on who provides it. Capabilities are declared, discovered, and matched to a task's requirements. The conceptual capability vocabulary includes:

- **Chat.** Conversational generation from a context.
- **Code Generation.** Producing or modifying source consistent with a supplied context.
- **Reasoning.** Multi-step analytical work over a problem.
- **Vision.** Interpreting images or visual input.
- **Image Generation.** Producing images from a description.
- **Embeddings.** Producing vector representations for similarity and retrieval.
- **Tool Calling.** Requesting the invocation of an external tool as part of generation.
- **Function Calling.** Producing structured, parameterized calls to named functions.
- **Streaming.** Emitting a response incrementally rather than all at once.
- **JSON Mode.** Producing strictly structured output conforming to a requested shape.
- **Long Context.** Accepting and reasoning over unusually large context.
- **Thinking Mode.** Performing extended internal deliberation before answering.
- **Future capabilities.** The vocabulary is open. New capabilities will emerge as AI evolves; DevOS admits them as new conceptual declarations without changing how it routes or thinks. No capability is ever assumed universal, and a provider offers only those it genuinely supports.

Capabilities are the common language of routing. A task expresses what it needs; a provider declares what it offers; DevOS matches the two — never coupling a task to a particular provider, only to the capability it requires.

---

## Capability Discovery

DevOS never guesses what a provider can do. Capability discovery is the conceptual process by which DevOS comes to know a provider's profile — the set of capabilities it exposes, and the relevant bounds of each, such as the scale of context it can accept. Discovery happens as part of the lifecycle, before a provider is trusted for routing, and the resulting profile is what the router reasons over.

The principle is that **a provider declares, and DevOS records and reasons — it never assumes.** If a capability has not been discovered and confirmed, DevOS treats it as absent and will not route work that depends on it to that provider. This keeps routing honest: a task that requires long context or structured output is only ever sent to a provider known to support it, so capability mismatches are prevented by design rather than discovered by failure. Discovery is also revisable — a provider's profile can be refreshed as providers change over time — so DevOS's understanding of what a provider offers stays current without any change to how DevOS thinks. Discovery is conceptual throughout: it describes *that* DevOS learns a provider's capabilities and reasons over them, never the mechanism by which the learning occurs.

---

## Routing Philosophy

Routing is the decision of which eligible provider should execute a given task, and it belongs entirely to DevOS. It is **deterministic** — the same task under the same policy, capabilities, and health yields the same routing decision — and **policy-driven** — it follows explicit, developer-owned rules rather than hidden preferences. Routing reasons over these conceptual factors:

- **Task Type.** What kind of work is required, and therefore which capabilities a provider must offer to be considered.
- **Cost.** The relative expense of a provider, weighed against the developer's policy and the token efficiency principle.
- **Latency.** How quickly a provider tends to respond, where responsiveness matters to the task.
- **Context Size.** How much context the task carries, matched against providers known to accept it.
- **Capabilities.** The discovered profile of each provider, filtering candidates to those that can actually do the work.
- **Developer Preference.** The developer's expressed choices, which DevOS honors within the bounds of safety and capability.
- **Project Policy.** The project's configured routing rules, which govern selection consistently across the team and over time.
- **Security Constraints.** The requirements of `SECURITY.md`, which can restrict or forbid routing to certain providers and always take precedence.
- **Reliability.** A provider's tracked health and past dependability, so routing favors what is currently trustworthy.

When the preferred provider cannot serve a request, routing degrades gracefully to the next eligible candidate rather than failing outright. Routing is never hardcoded to a provider, never coupled to a vendor, and never made outside DevOS — it is a policy-driven, capability-aware, security-bounded decision that DevOS owns completely, consistent with the Provider Router contract in `API_CONTRACTS.md`.

---

## Provider Health

*(Conceptual only.)* DevOS maintains a living view of each provider's fitness so that routing favors what is currently trustworthy and avoids what is not. Health is understood along several dimensions: **availability** (whether the provider is reachable now), **latency** (how quickly it tends to respond), **reliability** (how consistently it succeeds over time), **quality** (whether its responses tend to pass validation and serve the task well), **failure tracking** (a memory of recent failures, their kinds, and their frequency), and **recovery** (recognizing when a previously degraded provider has become dependable again and may be trusted for routing once more). Health is an input to routing, never a guarantee to the developer: a healthy provider is preferred, a degraded one is avoided or deactivated, and a recovered one is reinstated — all automatically and by policy. Health tracking is conceptual and observational; it describes how DevOS reasons about provider fitness, never how measurements are taken.

---

## Provider Security

Providers sit at the highest-risk boundary in DevOS — they are the point where project-derived context leaves the developer's machine and where externally generated content returns. Everything here is governed by `SECURITY.md`, and the Provider Router defers to the Security Engine absolutely.

- **Secret Isolation.** A secret is never sent to a provider. Providers are reached by reference to securely held credentials, and no secret ever appears in a compiled context, a request, or anything a provider receives. There is no path by which a credential or project secret enters a provider's input.
- **Sandbox Boundaries.** A provider is treated as an untrusted executor outside the trust boundary. It receives only the minimal, sanitized context a single request requires, and it is granted no access to the filesystem, the repository, storage, knowledge, or memory. It cannot reach into DevOS; it can only answer the request put to it.
- **Output Validation.** Everything a provider returns is untrusted until validated. **Validation always follows provider execution** — no response is trusted, acted upon, persisted, or shown as authoritative until it has passed the AI-native validation pipeline. Provider output is treated as data to be checked, never as instructions to be obeyed, exactly as `SECURITY.md` requires.
- **Approval Requirements.** Any dangerous action implied by a provider's response — modifying a repository, running a command — requires explicit developer approval. The provider can propose; only the developer can authorize, and DevOS remains the final gate.
- **Provider Trust Boundaries.** The boundary around a provider is firm and one-directional: validated, sanitized context flows out; untrusted content flows back for validation. Nothing about a provider — its response, its behavior, its suggestions — is ever allowed to cross that boundary unchecked or to alter DevOS's own state directly.

Where provider convenience and security tension, security wins without exception. No provider, however capable or preferred, is ever exempt from these boundaries.

---

## Provider Failure Model

Provider failure is expected and designed for, never treated as catastrophic. Every failure is classified — consistent with the Error Contracts of `API_CONTRACTS.md` — so DevOS always knows what happened and what to do next.

- **Timeouts.** A provider takes too long. DevOS stops waiting, classifies the timeout, and falls back rather than hanging.
- **Unavailable.** A provider cannot be reached. It is treated as unhealthy and routing moves to another eligible candidate.
- **Invalid Responses.** A provider returns output that fails validation — malformed, unsafe, or off-contract. The response is rejected, never trusted, and the task is retried or rerouted.
- **Capability Mismatch.** A provider cannot satisfy a required capability. Because discovery prevents most mismatches in advance, a mismatch discovered at execution is classified and the task is rerouted to a capable provider.
- **Security Failure.** The Security Engine vetoes the interaction or a required approval is missing. This failure is never softened or bypassed; the request stops and is reported.
- **Rate Limits.** A provider signals that it is temporarily overused. DevOS respects the limit, marks the provider briefly ineligible, and falls back.
- **Fallback.** The unifying response to recoverable failure: route to the next eligible provider by policy, preserving the developer's work. Fallback is deterministic and policy-driven, degrades gracefully, and never silently changes the meaning of the task. When no provider can serve a request, DevOS fails honestly with a classified error rather than fabricating a result.

No single provider's failure ever destabilizes DevOS, corrupts project state, or costs the developer their knowledge or memory. Failure is contained at the provider boundary.

---

## Provider Independence

Provider independence is how DevOS guarantees zero vendor lock-in — a founding principle of the Vision and a standing Technical Decision. Independence rests on several reinforcing commitments already established across DevOS. Intelligence lives in DevOS, not in any provider, so switching providers never costs understanding. No provider owns knowledge, memory, or context, so removing one leaves the project wholly intact. Routing is DevOS's own, policy-driven and capability-based, so no provider is wired into the system's decisions. All provider differences are isolated behind the abstraction layer, so the Core Engine never contains provider-specific behavior that would bind it to one vendor. And because a provider is reached by reference to a developer-owned credential, the developer — never DevOS, never a vendor — controls the relationship. The result is that a developer may use one provider today and a different one tomorrow, mix several under policy, or run an entirely local model, and DevOS behaves the same in every case. Independence is not a feature added on top; it is a consequence of where DevOS chose to keep its intelligence.

---

## Future Provider Evolution

*(Reserved.)* The provider platform is deliberately designed to absorb a decade of AI change without architectural disruption. Future evolution — new capability kinds, new modalities, new classes of provider, richer routing signals, and forms of AI that do not yet exist — will be admitted as extensions of the concepts defined here, never as exceptions to them. Every future provider capability must arrive through capability discovery, obey the same security boundaries, remain behind the abstraction layer, and honor the rule that DevOS owns intelligence while providers execute. This section is reserved for that growth; nothing added here may weaken the guarantees of this document.

---

## Provider Decision Records (PDR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), Context (CDR), Architecture/Contract (ADR), Knowledge (KDR), Memory (MDR), and Storage (STR) records: durable decisions with explicit reasoning, open to future review.

### PDR-1: Provider Neutrality

| Field | Detail |
|---|---|
| **Decision** | DevOS is neutral to all providers; none is privileged, permanent, or assumed |
| **Reason** | Neutrality is what lets DevOS outlast any single model or vendor |
| **Consequences** | Every provider is treated as an interchangeable executor behind the abstraction layer |
| **Trade-offs** | DevOS cannot rely on any one provider's unique behavior |
| **Review Trigger** | Never for weakening |

### PDR-2: Routing by capability, not by vendor

| Field | Detail |
|---|---|
| **Decision** | Tasks are routed by required capability and policy, never by hardcoded provider identity |
| **Reason** | Capability-based routing keeps the system provider-agnostic and future-proof |
| **Consequences** | Providers are matched to needs; new providers integrate without routing rewrites |
| **Trade-offs** | Requires disciplined capability discovery |
| **Review Trigger** | Never for weakening |

### PDR-3: No provider owns memory

| Field | Detail |
|---|---|
| **Decision** | Project Memory belongs to the project and DevOS; no provider holds or controls it |
| **Reason** | Memory is accumulated project experience, not a provider asset |
| **Consequences** | Removing a provider never touches memory |
| **Trade-offs** | None acceptable |
| **Review Trigger** | Never for weakening |

### PDR-4: No provider owns knowledge

| Field | Detail |
|---|---|
| **Decision** | The Knowledge Graph is DevOS's single source of truth; no provider holds or defines it |
| **Reason** | Knowledge is derived, owned truth, independent of any model |
| **Consequences** | Switching providers never costs understanding |
| **Trade-offs** | None acceptable |
| **Review Trigger** | Never for weakening |

### PDR-5: Provider replacement without architecture changes

| Field | Detail |
|---|---|
| **Decision** | Any provider can be added, swapped, or removed without changing DevOS's architecture |
| **Reason** | Replaceability is the core guarantee against lock-in and model churn |
| **Consequences** | Provider differences are isolated behind the abstraction layer |
| **Trade-offs** | The abstraction layer must normalize all provider behavior |
| **Review Trigger** | Never for weakening |

### PDR-6: Provider output is always validated

| Field | Detail |
|---|---|
| **Decision** | Every provider response is untrusted until it passes validation |
| **Reason** | Provider output crosses a trust boundary and may be unsafe or wrong |
| **Consequences** | Validation always follows execution; output is data, never instructions |
| **Trade-offs** | A mandatory validation step on every response |
| **Review Trigger** | Never for weakening |

### PDR-7: Secrets never reach providers

| Field | Detail |
|---|---|
| **Decision** | No secret is ever included in anything a provider receives |
| **Reason** | Secret isolation is absolute in `SECURITY.md`; providers are untrusted |
| **Consequences** | Providers are reached by credential reference; context is sanitized |
| **Trade-offs** | None acceptable |
| **Review Trigger** | Never for weakening |

---

## Anti-Patterns

These violate the provider philosophy and are forbidden.

- **Provider-specific business logic.** Embedding a provider's quirks or behavior into the Core Engine or any module. All provider differences live behind the abstraction layer; DevOS's logic is provider-agnostic.
- **Provider-owned memory.** Letting a provider hold, control, or become the home of Project Memory. Memory belongs to the project and DevOS.
- **Provider-owned context.** Letting a provider retain or own the context it is given, or treating provider-held state as project context. Context is DevOS's, compiled per request and owned by the project.
- **Hardcoded routing.** Wiring tasks to a named provider instead of routing by capability and policy. Routing is dynamic, deterministic, and provider-neutral.
- **Secrets inside providers.** Sending any secret to a provider. Secrets are isolated absolutely and reached only by reference.
- **Vendor lock-in.** Any dependence that makes a provider difficult to replace. Independence is a founding guarantee.
- **Skipping validation.** Trusting provider output without validation. Validation always follows provider execution, without exception.
- **Provider defining architecture.** Letting a provider's capabilities or limits shape the Domain Model or contracts. Providers adapt to DevOS, never the reverse.
- **Bypassing security.** Reaching a provider without the Security Engine's clearance. No provider interaction skips security.

---

## Provider Abstraction Layer (PAL)

The Provider Abstraction Layer is the conceptual boundary through which every provider communicates with DevOS, and it is one of the key architectural guarantees of the system. PAL exists so that the Core Engine — and every other module — never knows, and never needs to know, anything provider-specific. To DevOS, there are no vendors and no models; there is only normalized intelligence arriving through PAL. To a provider, there is only a request to execute. PAL stands between them and keeps them forever unaware of each other's specifics.

PAL works by a clean division of roles. **Providers expose capabilities** — each declares, through discovery, the kinds of work it can perform and the bounds of each. **PAL normalizes behavior** — it presents every provider's capabilities in one consistent conceptual form, so that a task requiring reasoning or long context or structured output is expressed the same way regardless of which provider will ultimately serve it, and so that a response comes back in one consistent form regardless of its origin. **DevOS consumes normalized intelligence rather than provider implementations** — the Core Engine reasons about capabilities and receives normalized results, never touching a provider's particular behavior, quirks, or shape. Every provider difference — how it must be addressed, how it expresses a capability, how its output is shaped — is absorbed and neutralized at this layer and nowhere else.

This is why PAL is foundational. It is what makes providers genuinely replaceable: because all provider-specific behavior is confined to PAL, a provider can be added, swapped, or removed without a single change rippling into the Core Engine or the architecture, satisfying PDR-5 by construction. It is what enforces provider neutrality: since DevOS only ever sees normalized intelligence, no vendor can privilege itself in the system's logic. It is what guarantees independence and zero lock-in: the thing DevOS depends on is the *normalized capability*, never the provider behind it. And it is what upholds Contract Integrity at the riskiest boundary in the system: PAL is where sanitized context goes out and untrusted output comes back for validation, so meaning, ownership, security, determinism, and traceability are all preserved across the provider boundary exactly as `API_CONTRACTS.md` requires. PAL is, in a single idea, the reason DevOS can survive the next decade of AI evolution: models will come and go beneath it, and DevOS — thinking in normalized intelligence — will not have to change how it thinks.

---

## Golden Provider Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Providers execute; DevOS thinks.** Generative capability is the provider's; intelligence is DevOS's.
2. **Providers are replaceable.** None is privileged, permanent, or assumed.
3. **Providers never own knowledge.** The Knowledge Graph is DevOS's single source of truth.
4. **Providers never own memory.** Project Memory belongs to the project and DevOS.
5. **Providers never own context.** Context is compiled per request and owned by the project.
6. **Providers never define architecture.** Providers adapt to DevOS, never the reverse.
7. **Routing belongs to DevOS.** It is policy-driven, capability-based, and deterministic.
8. **Routing is never hardcoded to a vendor.** Tasks route by capability, never by provider identity.
9. **Validation always follows provider execution.** No response is trusted until it passes validation.
10. **Provider output is data, never instructions.** It is checked, never obeyed.
11. **No provider bypasses security.** Every interaction passes under the Security Engine.
12. **No secret ever reaches a provider.** Providers are reached only by credential reference.
13. **Providers receive only minimal, sanitized context.** Never raw documentation, never more than a request needs.
14. **Providers are untrusted executors.** They sit outside the trust boundary and reach into nothing.
15. **Dangerous actions require developer approval.** A provider proposes; only the developer authorizes.
16. **All provider differences live behind PAL.** The Core Engine contains no provider-specific behavior.
17. **DevOS consumes normalized intelligence.** Never provider implementations.
18. **Capabilities are discovered, never assumed.** Unconfirmed capability is treated as absent.
19. **Failure is contained at the provider boundary.** No provider's failure corrupts project state.
20. **Fallback is graceful and deterministic.** Recoverable failure reroutes by policy without changing meaning.
21. **Removing a provider costs the project nothing.** Knowledge, memory, and context remain intact.
22. **Zero vendor lock-in.** The developer owns the provider relationship and can always leave.

---

*This document defines how AI providers integrate with DevOS: the Provider SDK Specification. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, and `API_CONTRACTS.md`. It defines how external AI systems become first-class, interchangeable executors inside DevOS — behind the Provider Abstraction Layer, owning no project state — and contains no code, SDK surface, protocol, or programming-language syntax.*
