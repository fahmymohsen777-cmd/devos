# Plugin System Specification

**Version 1.0**

> This document defines the extensibility architecture of DevOS — the architectural rules every third-party extension must follow to become a trusted participant inside the system. It is not implementation, not a plugin SDK, and not an API reference. It names no package manager, no editor extension model, and no code. It defines *what a plugin may be, what it may do, what it must never do, and how DevOS admits and contains it* — conceptually, never mechanically.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, and `PROVIDER_SDK_SPECIFICATION.md`. It elaborates the Plugin and Plugin Metadata entities reserved in the Domain Model, honors the Plugin Manager contract and Capability Boundaries of `API_CONTRACTS.md`, treats extensions with the same isolation discipline the Provider SDK applies to providers, and operates entirely within the trust model of `SECURITY.md`. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Consistent with the Engineering Principles and Technical Decisions, this document contains no code, no SDK surface, no package or distribution mechanics, and no programming-language syntax — concepts and contracts only.

---

## Executive Summary

No platform can anticipate everything its developers will need, and a platform meant to last a decade least of all. The workflows, tools, languages, and services a project depends on will change many times over the life of DevOS, and a system that could only ever do what its authors imagined at version one would age into irrelevance. Extensibility is the answer: a way for DevOS to grow new capabilities — contributed by the developer, the community, or third parties — without the core having to change. Plugins are how DevOS stays open-ended without becoming unbounded.

But extensibility is also the most dangerous power a platform can offer, because an extension is foreign code invited inside a trusted system. Done carelessly, it becomes the easiest way to compromise security, destabilize the core, degrade performance, entangle the architecture, or quietly take ownership of data that belongs to the developer. DevOS therefore treats extensibility and containment as one inseparable design problem. A plugin may *extend* DevOS, but it may never *redefine* it: it operates behind explicit, least-privilege permissions, in isolation, through the same contracts every module honors, and always under the developer's control and the Security Engine's judgment. The core remains fully functional with no plugin installed; plugins are always additive and always optional.

This specification defines the philosophy that keeps plugins subordinate to the core, the full lifecycle of a plugin from discovery to removal, the categories of extension DevOS anticipates, the capability-based permissions a plugin may request, how plugins are isolated and secured, how their failures are contained, how they stay compatible over time, and the immutable rules that bind them. Above all it defines the **Plugin Capability Manifest (PCM)** — the single declared source of truth for a plugin's identity, capabilities, permissions, and trust, which DevOS evaluates before a plugin is ever activated. Throughout, one hierarchy is absolute: **the core owns; plugins extend; and no plugin ever owns architecture, project state, or the developer's secrets.**

---

## Plugin Philosophy

Six statements govern how DevOS regards every plugin. They are absolute.

- **Plugins extend capabilities.** A plugin adds new abilities at the edges of DevOS — new tools, analyses, integrations, surfaces — built upon the core's contracts. Extension is its entire purpose; it contributes capability, never authority.
- **Plugins never own architecture.** No plugin shapes the Domain Model, alters a module contract, or changes how DevOS thinks. Plugins adapt to DevOS's architecture exactly as providers do; the architecture never bends to accommodate a plugin.
- **Plugins never own project state.** Knowledge, memory, context, configuration, and secrets belong to the project and the developer, held by DevOS. A plugin may be granted, by explicit permission, the ability to *read* certain state through a contract, but it never holds, controls, or becomes the home of any project state.
- **Plugins never bypass security.** Every plugin action passes under the Security Engine and through contracts. There is no privileged path, no exemption, and no back channel. Security applies to plugins exactly as it applies to every other participant.
- **Plugins are optional.** A plugin is always something the developer chooses to add. Nothing in DevOS requires a plugin to exist, and removing one is always safe.
- **Core DevOS remains functional without any plugin.** The core is complete on its own. Plugins enhance it; they are never a dependency of it. A DevOS with no plugins installed is a fully working DevOS.

The governing sentence, inherited from the Vision and reinforced by the Provider SDK: **plugins are optional, isolated, permissioned extensions of a core that remains whole and sovereign without them.**

---

## Plugin Lifecycle

A plugin moves through a defined lifecycle. Every stage is explicit; a plugin never exists in an undefined condition, and never executes real work before it has been verified, reviewed, and explicitly approved.

- **Discovery.** A plugin becomes known to DevOS as a candidate. Discovery surfaces what a plugin claims to be — through its manifest — but grants it no trust and no ability to act.
- **Installation.** The developer chooses to bring a discovered plugin into their environment. Installation places the plugin under DevOS's management; it does not activate it or grant any capability.
- **Verification.** DevOS verifies the plugin's integrity and the coherence of its manifest before anything further. A plugin that fails verification never advances. This is the tamper check at the door.
- **Permission Review.** DevOS presents the plugin's declared capabilities and permissions — from its manifest — to the developer in clear terms. The developer sees exactly what the plugin is asking for before granting anything. No permission is ever assumed or silently granted.
- **Activation.** Only after verification and explicit developer approval of its permissions does a plugin become active and eligible to participate. Activation binds the plugin to exactly the permissions granted — no more.
- **Execution.** An active plugin performs its work strictly within its granted capabilities, always through contracts, always under security. Execution is bounded by the manifest the developer approved.
- **Update.** A plugin may offer a new version. An update is re-verified, and if it requests any capability or permission beyond what was previously approved, it requires fresh developer review and approval. Trust is never inherited across an expansion of privilege.
- **Disable.** A plugin can be made inactive — by the developer or by policy — without being removed. A disabled plugin holds no permissions and can take no action until re-enabled.
- **Removal.** A plugin can be fully removed. Because no plugin owns project state, removal costs the project nothing: knowledge, memory, context, and configuration remain wholly intact, and the core continues unaffected.

The governing property: **a plugin earns the ability to act only through verification, transparent permission review, and explicit developer approval — and loses it cleanly — while the project's state and the core's integrity are never affected by any plugin entering or leaving.**

---

## Plugin Categories

A category is a conceptual description of *the kind of extension a plugin provides.* Categories help the developer reason about what a plugin is for and what permissions are reasonable for it; they never grant capability by themselves. DevOS anticipates categories including:

- **AI Providers.** Extensions that introduce a new provider, integrating under the Provider SDK Specification and behind the Provider Abstraction Layer.
- **Developer Tools.** Extensions that add developer-facing utilities and workflows at the edges of DevOS.
- **Documentation.** Extensions that contribute to how documentation is ingested, organized, or presented — always feeding the pipeline, never bypassing the Knowledge Graph as source of truth.
- **Code Analysis.** Extensions that analyze source to produce insights or reports, within read permissions.
- **Security.** Extensions that add security checks or reporting, subordinate always to the Security Engine, which they support but never replace.
- **Testing.** Extensions that add testing capabilities and surface results.
- **Deployment.** Extensions that assist with release and deployment workflows, where any dangerous action still requires developer approval.
- **UI Extensions.** Extensions that add developer-facing surfaces, within the bounds of registered UI permissions.
- **Integrations.** Extensions that connect DevOS to external services the developer uses.
- **Automation.** Extensions that orchestrate repeatable workflows across granted capabilities.
- **Future Categories.** The category vocabulary is open. New kinds of extension will emerge; DevOS admits them as new conceptual categories without loosening any rule in this document. No category ever implies elevated trust.

A plugin's category is descriptive context for the developer's judgment; trust and capability come only from the manifest and the permissions the developer approves.

---

## Plugin Capabilities

Every ability a plugin can have is a **capability-based permission** — a specific, named, granted right to do one bounded thing. DevOS grants nothing implicitly and never grants unrestricted access. The conceptual capability vocabulary includes:

- **Read Documentation.** See project documentation as source material.
- **Read Knowledge.** Query the Knowledge Graph's derived truth, through its contract, read-only.
- **Read Memory.** Consult relevant Project Memory, through its contract, read-only.
- **Request Context.** Ask the Context Compiler for compiled, validated context for a purpose, rather than assembling context itself.
- **Register Commands.** Contribute new commands to the CLI surface, consistent with `CLI_SPECIFICATION.md`.
- **Register UI.** Contribute developer-facing surfaces within defined bounds.
- **Analyze Code.** Examine source to produce insights, within read scope.
- **Suggest Changes.** Propose modifications for developer review — proposals only, never applied without explicit approval.
- **Generate Reports.** Produce reports and summaries from what it is permitted to read.

Two rules bind the entire vocabulary. First, **every capability is specific and bounded** — a permission grants exactly one kind of access, never a general reach. Second, **unrestricted capabilities never exist** — there is no “all access” permission, no capability that grants write access to project state, and no capability that grants a plugin what only the core may hold, such as secrets, direct storage, provider access, or security authority. A plugin can only ever be granted an explicit set of narrow, reviewable rights.

---

## Permission Philosophy

Permissions are the heart of plugin trust, and six principles govern them absolutely.

- **Least Privilege.** A plugin receives the minimum set of capabilities its declared purpose genuinely requires, and nothing more. The default is no access; every right is a deliberate exception. This is the same least-privilege posture `SECURITY.md` requires everywhere.
- **Developer Approval.** Every permission is granted by the developer, explicitly, before it takes effect. DevOS never grants a permission on a plugin's say-so; the developer is always the one who decides.
- **Explicit Permissions.** There are no implicit, inherited, or bundled permissions. Each right is named and granted individually, so what a plugin can do is always exactly what was approved — never more by accident.
- **Permission Isolation.** A plugin's permissions apply only to that plugin. One plugin's grants never extend to another, permissions never leak across the boundary between extensions, and no plugin can act on behalf of another's rights.
- **Permission Transparency.** What a plugin has been granted is always visible to the developer in clear terms. There are no hidden permissions and no undisclosed abilities; the developer can always see, and understand, exactly what each plugin may do.
- **Revocation.** Any permission can be withdrawn at any time. Revocation takes effect immediately and completely, and a plugin whose permission is revoked simply loses that ability without harming the core or the project. The developer's control is never one-way.

Together these make plugin capability a continuously developer-governed relationship: explicit, minimal, visible, isolated, and revocable at will.

---

## Plugin Isolation

A plugin is foreign to the system and is contained accordingly. Isolation is the principle that a plugin can reach only what it has been explicitly permitted to reach, and only through the same contracts every participant uses — never by reaching directly into the machinery of DevOS. In particular, **a plugin never directly accesses**:

- **the Knowledge Graph** — it may only ask, through the graph's contract and with Read Knowledge permission, and only ever reads derived truth; it never touches the graph's internals or alters it.
- **Project Memory** — it may only consult, through Memory's contract and with Read Memory permission; it never holds, writes, or owns memory.
- **Storage** — it never persists or reads state directly; only the Storage Layer persists, and only on behalf of owning modules, exactly as `DATABASE_DESIGN.md` and `API_CONTRACTS.md` require.
- **the Security Engine** — it never invokes, configures, or overrides security; it is subject to security, never a participant in its authority.
- **Providers** — it never contacts an AI provider directly; all provider interaction remains behind the Provider Router and the Provider Abstraction Layer.

**Everything goes through contracts.** A plugin's every interaction is a contract invocation, validated before execution and bounded by the plugin's granted capabilities, precisely as the Capability Boundaries of `API_CONTRACTS.md` describe. Because a plugin is confined to its permitted contracts, it has no way to reach around the system, no access to another module's internals, and no path to state or authority it was not explicitly granted. Isolation is what makes it safe to run foreign extensions inside a trusted system: the fence, not good behavior, is what guarantees containment.

---

## Plugin Security

Plugins are governed entirely by `SECURITY.md`, and because a plugin is foreign code invited inside, it is treated as untrusted by default and contained at every turn.

- **Trust Boundaries.** A firm boundary surrounds every plugin. Permitted, validated requests flow in and out through contracts; nothing a plugin does crosses into the core's state or authority unchecked. The boundary is explicit and one plugin can never cross into another.
- **Sandbox Philosophy.** A plugin runs contained, able to touch only what its granted capabilities allow and nothing else. It has no ambient access to the filesystem, the repository, storage, knowledge, memory, providers, or secrets — only the narrow, permissioned contract surface it was approved for. The sandbox is the default; capability is the only way out of it, and only as far as each grant permits.
- **Approval Requirements.** Any dangerous action a plugin proposes — modifying a repository, running a command, changing configuration — requires explicit developer approval, exactly as `SECURITY.md` and `CLI_SPECIFICATION.md` require. A plugin may suggest; only the developer authorizes.
- **Secret Isolation.** A plugin never receives a secret. No capability grants access to credentials, no secret appears in anything a plugin is given, and there is no path by which a plugin can read or exfiltrate a secret. Secret isolation is absolute for plugins as for everything else.
- **Auditability.** Every significant plugin action — permission grants, capability use, proposed dangerous actions, failures — produces an audit record, so the developer can always trace what a plugin did and why. Plugin behavior is never opaque.
- **Tamper Detection.** A plugin's integrity is verified before activation and its integrity is protected thereafter; tampering is detectable and a tampered or altered plugin is refused rather than trusted. This is the plugin-facing expression of the integrity guarantees that protect the rest of DevOS.

Where plugin convenience and security tension, security wins without exception. No plugin, however useful or trusted, is ever exempt from these boundaries.

---

## Plugin Failure Model

Plugin failure is expected and designed for, never treated as catastrophic. Every failure is classified — consistent with the Error Contracts of `API_CONTRACTS.md` — and contained so it can never destabilize the core.

- **Failure Isolation.** A plugin's failure is confined to that plugin. It never crashes the core, never corrupts project state, and never affects another plugin. The core continues whole regardless of what any plugin does.
- **Timeouts.** A plugin that takes too long is stopped rather than allowed to hang the system; the timeout is classified and the plugin's contribution is skipped.
- **Permission Denied.** A plugin attempting something beyond its granted capabilities is refused. The denial is classified and audited; the attempt changes nothing.
- **Dependency Missing.** A plugin whose declared dependencies are unmet is not activated, or is cleanly disabled, rather than run in a broken state.
- **Compatibility Failure.** A plugin incompatible with the current DevOS is refused activation rather than allowed to misbehave, per the compatibility rules below.
- **Graceful Degradation.** When a plugin fails or is unavailable, DevOS continues without it — the capability it added is simply absent, and everything the core provides remains intact. A missing or failed extension degrades the edges, never the center.

No single plugin's failure ever destabilizes DevOS, corrupts project state, or costs the developer their knowledge or memory. Failure is contained at the plugin boundary.

---

## Plugin Compatibility

*(Conceptual only.)* Plugins and DevOS both evolve, and compatibility is how they evolve without breaking each other. **Versioning** gives every plugin and every capability it depends on explicit version identity, so DevOS always knows what a plugin expects and whether it can be honored. **Capability Evolution** means the capability vocabulary grows by addition — new permissions and new kinds of extension — without invalidating what already exists; a plugin never loses its footing because the platform added something. **Backward Compatibility** means a plugin built against an earlier understanding of DevOS's contracts continues to work as those contracts evolve, because contracts are stable by design and change only deliberately and with versioning, exactly as `API_CONTRACTS.md` guarantees. When a plugin genuinely cannot be supported by the current DevOS, it is cleanly refused rather than run in a degraded or unsafe state. Compatibility is conceptual throughout; it describes the discipline by which extensions and core advance together, never a mechanism.

---

## Plugin Marketplace (Future)

*(Conceptual only.)* DevOS anticipates a future in which plugins can be discovered and shared through a marketplace, so the ecosystem's extensions become findable and the community's contributions become reusable. Such a marketplace would change nothing about the guarantees in this document: every plugin obtained through it would still arrive with a manifest, still be verified for integrity, still undergo transparent permission review and explicit developer approval, still run isolated and least-privileged under the Security Engine, and still leave the core sovereign and the developer in control. A marketplace would govern distribution and discovery; it would never be a path around trust. This section is reserved for that future; nothing it may add can weaken the rules defined here.

---

## Plugin Decision Records (PLR)

Recorded in the same spirit as the Technical (TDR), Security (SDR), Context (CDR), Architecture/Contract (ADR), Knowledge (KDR), Memory (MDR), Storage (STR), and Provider (PDR) records: durable decisions with explicit reasoning, open to future review.

### PLR-1: Plugins never own project data

| Field | Detail |
|---|---|
| **Decision** | Knowledge, memory, context, and configuration belong to the project and DevOS; no plugin owns them |
| **Reason** | Developer ownership of project state is a founding guarantee |
| **Consequences** | Plugins may read permitted state through contracts; removing a plugin costs the project nothing |
| **Trade-offs** | Plugins cannot persist project state of their own |
| **Review Trigger** | Never for weakening |

### PLR-2: Plugins never bypass contracts

| Field | Detail |
|---|---|
| **Decision** | Every plugin interaction goes through a module contract, validated and bounded |
| **Reason** | Contracts are the only safe door; direct access breaks security, ownership, and integrity |
| **Consequences** | No plugin touches internals, storage, or another module directly |
| **Trade-offs** | All plugin capability must be expressed as contract-mediated permissions |
| **Review Trigger** | Never for weakening |

### PLR-3: Plugins require explicit permissions

| Field | Detail |
|---|---|
| **Decision** | Every capability is explicitly declared, reviewed, and approved by the developer before use |
| **Reason** | Least privilege and developer control demand explicit, transparent grants |
| **Consequences** | No implicit, inherited, or bundled permissions; revocation is always available |
| **Trade-offs** | Developers must review permissions; convenience of silent grants is rejected |
| **Review Trigger** | Never for weakening |

### PLR-4: Core remains independent

| Field | Detail |
|---|---|
| **Decision** | Core DevOS is fully functional with no plugin installed; plugins are always optional |
| **Reason** | The core must never depend on extensions it cannot guarantee |
| **Consequences** | Plugins are additive; their absence or failure never degrades the core |
| **Trade-offs** | Core capability cannot be delegated to plugins |
| **Review Trigger** | Never for weakening |

### PLR-5: Plugins never modify the core

| Field | Detail |
|---|---|
| **Decision** | No plugin patches, alters, or overrides core behavior, contracts, or architecture |
| **Reason** | Core sovereignty is what keeps DevOS stable, secure, and coherent over time |
| **Consequences** | Plugins extend at the edges through contracts; zero core modification |
| **Trade-offs** | Some deep customizations are intentionally impossible |
| **Review Trigger** | Never for weakening |

### PLR-6: Plugins are verified and isolated

| Field | Detail |
|---|---|
| **Decision** | Every plugin is integrity-verified before activation and runs sandboxed and isolated |
| **Reason** | Foreign code inside a trusted system must be contained by design, not trust |
| **Consequences** | Tampered plugins are refused; failures and permissions never cross the plugin boundary |
| **Trade-offs** | Verification and isolation constrain what plugins may reach |
| **Review Trigger** | Never for weakening |

### PLR-7: Secrets never reach plugins

| Field | Detail |
|---|---|
| **Decision** | No plugin ever receives or can access a secret |
| **Reason** | Secret isolation is absolute in `SECURITY.md`; plugins are untrusted |
| **Consequences** | No capability grants secret access; nothing a plugin receives contains a secret |
| **Trade-offs** | None acceptable |
| **Review Trigger** | Never for weakening |

---

## Anti-Patterns

These violate the plugin philosophy and are forbidden.

- **Plugin-owned Memory.** Letting a plugin hold, control, or become the home of Project Memory. Memory belongs to the project and DevOS; a plugin may only read it by permission.
- **Plugin-owned Knowledge.** Letting a plugin own or define the Knowledge Graph. Knowledge is DevOS's derived truth; a plugin may only read it by permission.
- **Hidden permissions.** Any capability a plugin holds without transparent, explicit developer approval. All permissions are visible and reviewed.
- **Direct storage access.** A plugin reading or writing persisted state directly. Only the Storage Layer persists, on behalf of owning modules.
- **Provider-specific plugins modifying Core.** A provider extension reaching into or altering the core rather than integrating behind the Provider Abstraction Layer. Providers and their plugins adapt to DevOS, never the reverse.
- **Core patches.** A plugin altering, overriding, or monkey-patching core behavior or contracts. Zero core modification is absolute.
- **Dynamic privilege escalation.** A plugin acquiring capabilities at runtime beyond what was approved. Capability is fixed to the approved manifest; any expansion requires fresh developer approval.
- **Bypassing security.** A plugin acting outside the Security Engine's judgment or contracts. No plugin interaction skips security.
- **Cross-plugin reach.** One plugin using another's permissions or acting on its behalf. Permissions are isolated per plugin.

---

## Plugin Capability Manifest (PCM)

The Plugin Capability Manifest is the single declared source of truth for a plugin's trust, and it is the cornerstone of the entire extensibility model. Before DevOS will let a plugin do anything, the plugin must declare itself fully and honestly through its manifest, and DevOS evaluates that manifest to decide whether — and on what terms — the plugin may participate. Nothing about a plugin is trusted that is not declared in its PCM; a plugin is exactly, and only, what its manifest says it is. Every plugin declares:

- **Identity.** What the plugin is — its name, origin, and version — so the developer and DevOS always know precisely which extension is being considered.
- **Capabilities.** The specific capabilities the plugin offers and intends to use, drawn from the bounded capability vocabulary — never a general or unrestricted claim.
- **Permissions.** The exact set of narrow rights the plugin requests, so the developer sees the full extent of what it is asking for before granting anything.
- **Dependencies.** What the plugin relies on to function, so DevOS can determine whether those needs are met and refuse activation cleanly if they are not.
- **Compatibility.** The versions of DevOS and its contracts the plugin is built for, so DevOS can honor it only where it can be supported and refuse it where it cannot.
- **Trust Level.** The declared standing of the plugin — informing how cautiously DevOS and the developer should regard it — always subordinate to verification and never a substitute for explicit approval.
- **Required Approval.** The developer approvals the plugin will need for its capabilities and for any dangerous actions it may propose, so consent is understood up front rather than discovered in use.

**DevOS evaluates the manifest before activation.** During verification and permission review, the PCM is checked for integrity and coherence, its requested permissions are presented to the developer in clear terms, its dependencies and compatibility are confirmed, and only then — with explicit developer approval — is the plugin activated, bound to exactly the capabilities and permissions the manifest declared and the developer approved. Nothing outside the manifest is ever permitted: a plugin can do only what its PCM declared and the developer approved, and any later attempt to exceed it is denied as privilege escalation. An update that expands the manifest requires fresh review, so trust never silently grows.

This is why the PCM is foundational. It makes plugin trust **explicit** (nothing undeclared is trusted), **transparent** (the developer sees exactly what a plugin is and wants), **bounded** (capability can never exceed the manifest), and **auditable** (what a plugin was approved for is always on record). Every other guarantee in this document — least privilege, isolation, developer control, zero core modification — is anchored in the manifest, because the manifest is where a plugin's entire relationship with DevOS is declared, evaluated, and fixed. The PCM is, in a single idea, the contract of trust between a foreign extension and a sovereign core.

---

## Golden Plugin Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every engineer, every AI agent, and every future contributor.

1. **Plugins extend; the core owns.** Extensions add capability; the core holds authority and state.
2. **The core is functional without any plugin.** Plugins are always optional and additive.
3. **Plugins never modify the core.** Zero core patches, overrides, or monkey-patching.
4. **Plugins never own architecture.** Extensions adapt to DevOS; DevOS never bends to them.
5. **Plugins never own project state.** Knowledge, memory, context, and configuration belong to the project.
6. **Plugins communicate only through contracts.** The contract is the only door.
7. **Plugins are isolated.** Each runs sandboxed; one plugin never reaches another or the core's internals.
8. **Permissions are explicit.** Every capability is declared, reviewed, and approved — never implicit.
9. **Least privilege always.** A plugin receives the minimum it needs and nothing more.
10. **Unrestricted capabilities never exist.** There is no “all access” and no write to project state.
11. **The developer approves every permission.** DevOS never grants on a plugin's say-so.
12. **Permissions are transparent.** No hidden abilities; the developer always sees what a plugin may do.
13. **Permissions are revocable.** Any grant can be withdrawn at any time, immediately and completely.
14. **Security is never optional.** Every plugin action passes under the Security Engine.
15. **No plugin bypasses security.** There is no privileged path and no exemption.
16. **No secret ever reaches a plugin.** Secret isolation is absolute.
17. **Dangerous actions require developer approval.** A plugin proposes; only the developer authorizes.
18. **Plugins are verified before activation.** Tampered or altered plugins are refused, not trusted.
19. **Failure is contained at the plugin boundary.** No plugin failure destabilizes the core or project.
20. **The manifest is the single source of plugin trust.** A plugin is only what its PCM declares and the developer approves.
21. **No dynamic privilege escalation.** Capability is fixed to the approved manifest; expansion needs fresh approval.
22. **Removing a plugin costs the project nothing.** Knowledge, memory, context, and the core remain intact.

---

*This document defines the extensibility architecture of DevOS: the Plugin System Specification. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, `AI_CONTEXT_ENGINE.md`, `CLI_SPECIFICATION.md`, `DOMAIN_MODEL.md`, `KNOWLEDGE_GRAPH_SPECIFICATION.md`, `PROJECT_MEMORY_SPECIFICATION.md`, `DATABASE_DESIGN.md`, `API_CONTRACTS.md`, and `PROVIDER_SDK_SPECIFICATION.md`. It defines how third-party extensions become trusted, isolated, permissioned participants inside DevOS — extending a core that remains sovereign and whole without them — and contains no code, SDK surface, distribution mechanics, or programming-language syntax.*
