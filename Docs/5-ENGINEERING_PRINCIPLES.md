# Engineering Principles

**Version 1.0**

> Companion to `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, and `SYSTEM_DESIGN.md`. Those documents define why DevOS exists, what it must be, how it is organized, and how its parts communicate. This document defines *how engineering decisions are made* — the culture and judgment that produce the software those documents describe. It is not a coding standard, an architecture spec, or a product plan. Where any conflict appears, the other four prevail and this document must be corrected. Every engineer and every AI coding agent working on DevOS is expected to follow it.

---

## Executive Summary

DevOS is built on trust. Developers hand it their source code, their credentials, and their understanding of their own projects. That trust is the product, and it is earned or lost in engineering decisions long before a user ever sees a result. This document exists so those decisions are made consistently, deliberately, and in the same direction across every contributor — human or AI.

Our engineering culture is defined by restraint more than ambition. We ship small, stable, production-ready increments. We prefer the simplest design that fully solves the problem. We build understanding before we generate, we document before we implement, and we treat security and developer trust as non-negotiable constraints rather than tradeable features. We never trust generated code automatically — AI assists, humans decide.

These principles are not aspirational slogans. They are the standard against which work is reviewed, disagreements are resolved, and contributions are accepted or declined. When a decision is hard, this document is the tiebreaker.

---

## Engineering Philosophy

DevOS engineering thinks in terms of **boundaries, consequences, and trust**.

We reason about boundaries because the system's integrity comes from them: the Context Engine at the center, secrets confined to one place, all model contact through one mediator. An engineer's first question about any change is not "does it work?" but "does it respect the boundaries, and what does it let through?"

We reason about consequences because DevOS operates on irreplaceable assets. A convenient shortcut that leaks a secret, corrupts understanding, or silently trusts a model is not a small bug — it is a breach of the product's core promise. We weigh the worst plausible outcome of a change, not just the intended one.

We reason about trust because it is the thing we are actually building. Every decision either strengthens or erodes a developer's confidence that DevOS is safe, honest, and in their control. We choose the option that strengthens it, even when it costs us speed.

We are biased toward **less**: less surface, less cleverness, less magic, less coupling. Depth on the core matters more than breadth of features. We would rather do a small number of things dependably than many things approximately.

---

## Engineering Values

- **Simplicity over cleverness.** The best solution is the one the next engineer — or the next AI agent — can understand and safely change. Cleverness that cannot be easily reasoned about is a liability.
- **Security before convenience.** When the safe path and the easy path diverge, we take the safe path. Convenience never justifies weakening a trust boundary.
- **Documentation before implementation.** Intent is written down and understood before code is written. We build from understanding, not from guesses.
- **Context before prompting.** We never engage a model without deliberately selected, minimal context. Blind prompting is an engineering failure, not a style choice.
- **Composition over duplication.** We reuse and connect through contracts rather than copying behavior. Duplication is debt that compounds silently.
- **Explicit over implicit.** Dependencies, ownership, flow, and failure are stated openly. Hidden behavior is treated as a defect.
- **Small, stable releases.** We prefer a narrow change that fully works to a broad change that mostly works. Every release must be dependable.
- **Developer trust first.** Above all, we protect the user's control over their code, keys, knowledge, and decisions. Nothing ships that quietly takes that away.

---

## Definition of Done

A feature is complete only when all of the following are true. "Working" is a starting point, not the finish line.

- **Documentation.** The intent, behavior, and boundaries of the feature are documented before and alongside the work, and the relevant project documents remain accurate.
- **Tests.** The feature is verified at its contract and across the flows it participates in, including the failure paths. Security-critical guarantees are explicitly tested.
- **Review.** The change has been reviewed and understood by another engineer, not merely approved.
- **Security.** The change has been examined for its effect on secrets, trust boundaries, and untrusted output. It introduces no new way for anything sensitive to leak and no new unmediated path to a provider.
- **Performance.** The feature performs acceptably for interactive use and degrades gracefully at scale; it does not regress token efficiency.
- **Logging.** Significant actions and decisions are recorded in a secret-free, inspectable form.
- **Observability.** A developer can see what the feature did, why, and what it cost, without inspecting internals.

A feature missing any of these is unfinished, regardless of how well it demonstrates.

---

## Decision Framework

When engineers disagree, decisions are made by principle, not by seniority or volume.

1. **Return to the documents.** If the Vision, PRD, Architecture, or System Design already answers the question, that answer stands. Most disagreements are resolved here.
2. **Apply the product decision test.** Does the option improve project understanding, improve developer productivity, preserve security, and reduce token waste? An option that advances these while protecting the boundaries wins.
3. **Prefer the reversible, smaller step.** When the answer is genuinely unclear, choose the option that is easiest to undo and commits us least. Buy information cheaply before committing expensively.
4. **Default to the safer and simpler option.** If two paths remain tied, security and simplicity break the tie — in that order.
5. **Decide, record, and move.** Once a decision is made, it is written down with its reasoning so it is not relitigated. Disagreement is welcome before a decision and set aside after it — we disagree, then commit.

Strong opinions are valued; unilateral erosion of a boundary is not. No individual, however senior, may override a golden rule by decision.

---

## Quality Standards

Production-ready software in DevOS is:

- **Correct** for the cases it claims to handle, and honest about the cases it does not.
- **Safe** — it cannot leak secrets, cannot bypass a boundary, and treats all model output as untrusted.
- **Predictable** — the same inputs produce the same behavior, and failures are contained, not cascading.
- **Understandable** — a competent engineer or agent can read it, grasp its intent, and change it without fear.
- **Observable** — its actions, decisions, and costs are visible after the fact.
- **Bounded** — it stays within its module's responsibility and respects the dependency rules.
- **Reversible** — it can fail, be rolled back, or be replaced without corrupting understanding or configuration.

Something that is impressive but unsafe, or fast but unpredictable, is not production-ready.

---

## Technical Debt Philosophy

Debt is a tool, not a sin — but only when it is deliberate and visible.

**Debt may be accepted** when the problem is not yet fully understood and a simpler placeholder buys learning; when a smaller step is reversible and unblocks progress; or when the cost of perfection now outweighs its benefit and the shortcut is contained within a boundary. In every case the debt must be named, recorded, and bounded.

**Debt must be paid** the moment it begins to threaten a trust boundary, obscure understanding, spread coupling across modules, or make the system harder to reason about safely. **Security and boundary debt is never acceptable** — there is no such thing as a temporary leak of secrets or a temporary unmediated path to a provider. Hidden debt — debt that no one recorded — is treated as the most dangerous kind, because it erodes trust silently.

---

## Refactoring Rules

**Refactoring is allowed and encouraged** when it makes the system simpler, clarifies a boundary, removes duplication, or makes a module easier to understand and safer to change — while preserving behavior and honoring the same contracts.

**Refactoring is forbidden** when it is change for its own sake, when it mixes behavioral changes into a structural change so neither can be reviewed cleanly, when it weakens or blurs a boundary, or when it is undertaken without understanding the code being changed. Large speculative rewrites in pursuit of elegance are not refactoring — they are risk. We refactor in small, reviewable steps, and we never refactor a boundary away for convenience.

---

## AI Engineering Rules

DevOS is built with AI assistance, and it must be built by the same rules it enforces on its users.

- **AI assists; humans decide.** An AI agent may propose, draft, analyze, and explain. It may not be the final authority on whether something is correct, safe, or worth merging.
- **Generated code is never trusted automatically.** It is untrusted input until a human has read it, understood it, and taken responsibility for it. "The AI wrote it" is never a justification.
- **Understanding before acceptance.** No engineer merges generated code they cannot explain. If you don't understand it, you don't ship it.
- **The same boundaries apply.** AI-assisted work must respect every architectural boundary and golden rule. Agents may not introduce unmediated provider access, touch secrets outside their custody, or bypass the Context Engine.
- **Context before prompting, here too.** We give agents deliberate, minimal, correct context. Sloppy prompting produces sloppy code and wasted tokens — both are failures.
- **Accountability stays human.** Every change has a human owner who is answerable for it, regardless of how much of it an AI produced.

---

## Pull Request Principles

Before a change is merged:

- It does **one thing** and can be understood as one coherent idea. Unrelated changes are separated.
- It is **small enough to review well.** If it is too large to review carefully, it is too large to merge.
- It **explains itself** — what it changes, why, and what it deliberately does not do.
- It **meets the Definition of Done**, including documentation, tests, security consideration, logging, and observability.
- It **states its effect on boundaries** — secrets, provider access, the Context Engine, and understanding — explicitly, so the reviewer need not guess.
- It leaves the system **at least as safe, simple, and understandable** as it found it.

A pull request is a claim that the change is ready for others to depend on. We do not open it, or approve it, until that claim is honest.

---

## Review Philosophy

Review is how we share understanding and protect the system — not a gate to pass or a formality to clear.

Reviewers seek to **understand** the change, not merely to spot defects. Approval means "I understand this and I am willing to depend on it," not "nothing obvious is wrong." Reviews focus first on correctness, safety, and boundaries; then on clarity and simplicity; and only last on taste. We review the change, never the person, and we assume good intent. Authors make review easy by keeping changes small and explaining their reasoning. Disagreement is resolved by principle and by the decision framework, not by attrition. A reviewer who does not understand a change is right to withhold approval until they do.

---

## Testing Philosophy

We test at boundaries and along flows, because that is where correctness and safety actually live. Each module is verified against its contract in isolation; the critical lifecycles are verified end to end; and the guarantees that protect trust — secrets never escaping their custodian, no unmediated provider access, model output always validated — are treated as first-class tests that must never regress. Tests exist to let us change the system with confidence, so we value tests that catch real failures and reject tests that merely restate the implementation. Untested behavior is unfinished behavior.

---

## Performance Philosophy

Performance is a feature of the developer's experience and of the product's economics. Interactive commands must feel responsive, and the system must degrade gracefully as projects grow rather than falling off a cliff. But we optimize deliberately, guided by evidence, never by guesswork — and never at the cost of clarity or safety. In DevOS, the most important performance dimension is **token efficiency**: work that wastes tokens is a performance regression even if it runs quickly. We reach for the cheapest correct path first — local before remote, reuse before recomputation — because that is both faster and cheaper.

---

## Security Philosophy

From an engineering standpoint, security is a set of habits, not a phase. We assume every input — including model output — is untrusted until proven otherwise. We keep secrets in exactly one place and never let them travel into context, logs, or payloads. We design so that the safe path is the default path and the unsafe path is hard to take by accident. We prefer least privilege everywhere: a component gets the minimum it needs and nothing more. We make security decisions reviewable and auditable, because security that cannot be inspected cannot be trusted. And we treat any weakening of a trust boundary as a stop-the-line event, not a tradeoff to negotiate.

---

## Reliability Philosophy

Reliability means the system behaves predictably and fails safely. We design for failure as a normal condition: providers go down, networks disappear, inputs surprise us. When something fails, DevOS contains the failure, preserves understanding and configuration intact, falls back where it safely can, and reports the problem honestly. We never mask failure with silence, and we never let a failing part corrupt a healthy one. A feature that works only when everything goes right is not reliable — it is a demo.

---

## Maintainability Philosophy

We write for the engineer and the agent who come after us. Code and design are maintainable when they are simple, explicit, bounded, and honest about their responsibilities. We keep modules single-purpose and behind contracts so they can be understood and replaced in isolation. We prefer boring, obvious structure over clever indirection, because the cost of software is dominated by the years of change after it first works. Maintainability is not tidiness for its own sake — it is the property that lets DevOS keep evolving without accumulating fear.

---

## Open Source Philosophy

DevOS is open source, and contributions are welcomed and judged by the same standard as internal work — no higher, no lower. A contribution is evaluated on whether it advances project understanding, developer productivity, security, and token efficiency, and whether it respects the boundaries and golden rules. We value contributions that make the system simpler, safer, and clearer as much as those that add capability. We are candid and kind with contributors: we explain why something does or does not fit, we hold scope discipline even against enthusiastic proposals, and we decline additions that expand surface without earning their place. Trust extends to the community — transparency, clear reasoning, and respect for the developer's ownership apply to how we collaborate, not just to what we ship.

---

## Decision Anti-Patterns

These are recurring mistakes we actively guard against:

- **Premature optimization.** Complicating code for performance we have not measured and may not need.
- **Over-engineering.** Building for imagined futures instead of the actual problem; adding indirection and machinery no requirement demands.
- **Feature creep.** Expanding scope past what the release needs, diluting focus and enlarging surface.
- **Hidden coupling.** Modules that secretly depend on each other's internals instead of communicating through contracts.
- **Magic code.** Behavior that happens implicitly and cannot be easily traced or reasoned about.
- **Vendor lock-in.** Design that binds the system to a specific provider or leaks provider specifics past the boundary.
- **Silent failure.** Swallowing errors instead of containing and reporting them.
- **Trusting generated output.** Accepting AI-produced code without understanding and owning it.
- **Boundary erosion for convenience.** Small shortcuts that weaken security or the Context Engine's centrality “just this once.”
- **Relitigating settled decisions.** Reopening resolved questions without new information.

---

## Golden Engineering Rules

These rules are immutable. No decision, deadline, or convenience overrides them. They apply equally to every engineer and every AI agent.

1. **Trust is the product.** No change ships that erodes the developer's control over their code, keys, knowledge, or decisions.
2. **Security before convenience, always.** When the safe path and the easy path diverge, take the safe path.
3. **Secrets live in one place and never leave it.** They never enter context, logs, memory, configuration, or payloads.
4. **All model contact is mediated.** No code reaches a provider except through the single mediator.
5. **Understanding before generation.** Nothing is generated against a project that has not been understood.
6. **Context before prompting.** No model is engaged without deliberate, minimal context.
7. **Generated code is untrusted until a human owns it.** AI assists; humans decide and are accountable.
8. **Respect the boundaries.** The Context Engine stays central; dependencies point inward and toward contracts; no module reaches into another's internals.
9. **Documentation before implementation.** Intent is written and understood before code is written.
10. **Simplicity is the default.** Prefer the simplest solution that fully solves the problem; reject unrequested complexity.
11. **Ship small and stable.** A narrow change that fully works beats a broad change that mostly works.
12. **Fail safely and visibly.** Contain failure, preserve state, report honestly; never fail silently.
13. **If it isn't understood, it isn't merged.** No one ships what they cannot explain.
14. **Done means done.** Documentation, tests, review, security, performance, logging, and observability — or it is unfinished.
15. **No lock-in.** Keep the system and the developer's data provider-independent and portable.

---

*This document defines the engineering culture of DevOS. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, and `SYSTEM_DESIGN.md`. It governs how decisions are made; it does not prescribe technologies, languages, or implementation.*
