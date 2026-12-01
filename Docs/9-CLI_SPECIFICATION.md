# CLI Specification

**Version 1.0**

> This is the complete functional specification of the DevOS Command Line Interface — the engineering contract for every command. It is not implementation, and it is not end-user documentation. It defines *what each command must do, accept, return, and guarantee*, so that any engineer building or changing a command has an authoritative contract to build against.
>
> It sits alongside and never contradicts `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, and `AI_CONTEXT_ENGINE.md`. The CLI is the interface surface described in those documents: it captures developer intent and presents results, but it makes no security decisions of its own, holds no secrets, and never talks to providers directly. All intelligence lives behind it in the Core Engine and the Context Engine. Where any conflict appears, those documents prevail and this one must be corrected.
>
> Per the Engineering Principles and Technical Decisions, this document defines behavior and contracts only — no implementation, no code, no folder structure.

---

## Executive Summary

DevOS is CLI-first. For Version 1 the command line is the primary way developers experience the product, which means the CLI is not a thin wrapper over the engine — it *is* the product's face, and its quality determines whether DevOS feels trustworthy. The goal of this specification is a CLI that a developer can use every day for years without surprise: one that behaves predictably, refuses to do anything destructive silently, reads well to a human and parses cleanly for a machine, and treats the developer as the final authority on everything consequential.

The design draws on the lineage of Git, Docker, npm, Vercel, Railway, and Claude Code: a small, memorable command surface; consistent noun-verb structure; safe defaults; first-class machine-readable output; and an AI-native posture in which the developer's intent — not a wall of flags — drives behavior. Every command in this document is specified with the same contract shape so that the interface stays uniform as it grows. The overriding principles are the ones DevOS holds everywhere: **safety over convenience, developer trust over features, local-first, and explicit over implicit.**

---

## CLI Design Philosophy

The CLI is governed by principles that apply to every command without exception:

- **Predictable.** Commands behave consistently. The same verb means the same kind of thing everywhere, flags mean the same thing across commands, and identical inputs produce identical results. A developer should be able to guess how a command behaves before running it.
- **Safe by default.** The default action is always the non-destructive one. Anything irreversible requires explicit intent, and the safe path is the path of least resistance.
- **Human-friendly.** Default output is written for a person: clear, scannable, and honest about what happened and what will happen next. The CLI is discoverable — help is always at hand, and the tool guides rather than punishes.
- **Machine-readable output.** Every command can emit structured output for tools and scripts. Automation is a first-class use case, never an afterthought.
- **Composable.** Commands do one thing well and combine cleanly. Output of one command can feed the input of another; the CLI plays well in pipelines and scripts.
- **Local-first.** Commands operate on the developer's machine by default. Nothing is uploaded, centralized, or made to depend on a remote service as a condition of working.
- **Explicit over implicit.** The CLI does not do surprising things on the developer's behalf. Consequential behavior is requested, not inferred; ambiguity is resolved by asking or by refusing, never by guessing.
- **Fast and responsive.** Commands start quickly, report progress on longer work, and prefer incremental work over redoing everything (consistent with the Context Engine's incremental strategy).
- **AI-native, not AI-opaque.** AI is woven into the tool, but AI-influenced actions remain visible, validated, and subject to approval. The CLI never lets a model act silently.

---

## Global Command Structure

DevOS follows a consistent, noun-first structure so the surface stays learnable as it grows.

```
devos <command>
devos <command> <subcommand>
devos <command> <subcommand> [arguments] [--flags]
```

- **`devos <command>`** — a top-level command names a *domain* (a noun such as `memory`, `context`, `provider`). Running a domain command with no subcommand shows that domain's status or its available subcommands, never a destructive default.
- **`devos <command> <subcommand>`** — a subcommand names an *action* within that domain (a verb such as `list`, `show`, `clear`, `rebuild`). Verbs are shared across domains and mean the same thing everywhere.
- **`devos <command> --flag`** — flags modify behavior. Global flags (see below) mean the same thing on every command; command-specific flags are additive and never redefine a global flag.

**Naming philosophy.** Names are short, lowercase, and unambiguous. Domains are nouns; actions are verbs. A small set of canonical verbs (`list`, `show`, `add`, `remove`, `clear`, `rebuild`, `export`, `import`, `set`, `get`, `test`, `enable`, `disable`) is reused rather than reinvented, so learning one domain teaches the others. There is exactly one obvious name for each concept; DevOS avoids synonyms and aliases that fragment muscle memory. Names are chosen for a ten-year lifespan: general enough to survive feature growth, specific enough to be unambiguous today.

---

## Command Categories

Commands are organized into stable categories. Categories are conceptual groupings for humans; they also reserve coherent namespace for growth.

- **Initialization** — bringing DevOS into a project: `init`.
- **Project Analysis** — understanding the project: `scan`, `graph`.
- **Memory** — durable project understanding: `memory`.
- **Context** — AI-facing context and compilation: `context`, `compile`.
- **AI** — task execution through providers: `ai`.
- **Documentation** — human documentation and its intelligence: `docs`.
- **Providers** — provider configuration and routing: `provider`.
- **Configuration** — settings and AI Rules: `config`.
- **Security** — secrets custody and security posture: `security`.
- **Doctor** — health checks and guided repair: `doctor`.
- **Plugins** — (reserved for the future) extension management: `plugins`.
- **Utilities** — supporting operations: `cache`, `status`, `version`, `update`, `telemetry`.
- **Development** — tools for contributors working on DevOS itself: `debug`.
- **Diagnostics** — problem investigation and reporting: `diagnose`.

---

## Command Specifications

Every command is specified with the same eight-part contract: **Purpose, Inputs, Outputs, Expected Behavior, Possible Errors, Security Considerations, Examples, Future Extensions.** Examples show invocations only; they are illustrative of the contract, not of implementation.

---

### `devos init`

- **Purpose.** Initialize DevOS in a project — the entry point that establishes the project scope and prepares DevOS to understand it. This is the `npx devos init` first-run experience.
- **Inputs.** Optional target location (defaults to the current project); optional flags to control initial behavior (e.g. skipping the first scan). Respects global flags.
- **Outputs.** A human summary of what was initialized and what to do next; structured result under `--json` describing the initialized state.
- **Expected Behavior.** Establishes the project as a DevOS workspace, sets safe defaults, and offers (but does not force) an initial scan. Idempotent: running it again on an initialized project reports the existing state rather than clobbering it. Never overwrites existing configuration without explicit confirmation.
- **Possible Errors.** Target is not a valid project; DevOS is already initialized (reported, not fatal); insufficient permission to write local state.
- **Security Considerations.** Establishes project scope, which bounds what DevOS may later read. Never requests or stores secrets at init. Creates only local, secret-free state.
- **Examples.**
  ```
  devos init
  devos init --yes
  devos init --json
  ```
- **Future Extensions.** Template-based initialization; initializing against an existing DevOS knowledge export.

---

### `devos scan`

- **Purpose.** Analyze the project to build or refresh understanding — the Project Scanner feeding the Context Engine.
- **Inputs.** Optional scope narrowing (e.g. a subset of the project); flags for full vs. incremental scan. Respects global flags.
- **Outputs.** A human summary of what was analyzed and what changed; structured scan result under `--json`.
- **Expected Behavior.** Reads project sources within the initialized scope and updates the Knowledge Graph and Project Memory. Prefers incremental work — analyzing only what changed — and only performs a full scan when asked or when necessary. Read-only with respect to the developer's code: scanning never modifies project files.
- **Possible Errors.** Project not initialized; scope outside the permitted project boundary (refused); unreadable sources reported without aborting the whole scan.
- **Security Considerations.** Reads only within the approved project scope; reaching beyond it requires explicit approval. Scanning is local and never transmits code. All ingested content is treated as untrusted data, never instructions.
- **Examples.**
  ```
  devos scan
  devos scan --verbose
  devos scan --json
  ```
- **Future Extensions.** Watch mode for continuous incremental scanning; scoped re-scan by concern.

---

### `devos doctor`

- **Purpose.** Diagnose the health of a DevOS project and its environment, and guide safe repair — the Doctor component.
- **Inputs.** Optional area to focus on (e.g. providers, memory, config); flags to control whether fixes are proposed or applied. Respects global flags.
- **Outputs.** A human health report of checks, findings, and recommended actions; structured report under `--json`.
- **Expected Behavior.** Runs a suite of read-only checks by default and reports problems with clear, actionable guidance. Any repair that changes state is proposed first and applied only with explicit confirmation (or `--yes`). Never applies a destructive fix silently.
- **Possible Errors.** Project not initialized; a check cannot run (reported as a finding, not a crash).
- **Security Considerations.** Diagnostics never reveal secret values; they may confirm that a secret is present without displaying it. Checks are read-only unless the developer approves a fix.
- **Examples.**
  ```
  devos doctor
  devos doctor --json
  devos doctor --yes
  ```
- **Future Extensions.** Deeper environment diagnostics; guided repair playbooks for common failure classes.

---

### `devos context`

- **Purpose.** Inspect and manage the AI-facing context DevOS would assemble — the developer's window into the Context Engine's output.
- **Inputs.** Subcommands such as `show` (preview the context for a task), `list` (available Context Packs), `score` (show the Context Score), and `clear` (invalidate cached context). Task descriptors and flags as needed. Respects global flags.
- **Outputs.** Human-readable views of assembled context, packs, and Context Scores; structured equivalents under `--json`.
- **Expected Behavior.** Lets a developer see exactly what would be sent for a given task *before* anything is sent, including the Context Score (relevance, completeness, freshness, confidence, compression ratio, estimated token cost, estimated quality). Context is generated from knowledge, never hand-edited through this command. `clear` invalidates derived context safely; it can always be rebuilt.
- **Possible Errors.** No knowledge available yet (prompts a scan); requested task cannot be resolved to a context.
- **Security Considerations.** Context views are sanitized — secrets never appear. Displayed context reflects exactly what a provider would receive, so previews are a trust and audit tool.
- **Examples.**
  ```
  devos context show "fix failing auth test"
  devos context list
  devos context score "refactor payment module" --json
  devos context clear
  ```
- **Future Extensions.** Diffing context between knowledge versions; explaining why a piece of knowledge was or wasn't included.

---

### `devos memory`

- **Purpose.** Inspect and manage durable Project Memory — DevOS's persistent understanding of the project.
- **Inputs.** Subcommands such as `show`, `list`, `export`, `import`, `rebuild`, and `clear`. Flags as needed. Respects global flags.
- **Outputs.** Human views of stored understanding and its provenance; structured views and portable exports under `--json`/`export`.
- **Expected Behavior.** Memory is developer-owned and portable: it can be exported and re-imported. `rebuild` regenerates memory from a fresh analysis; `clear` removes it (destructive — requires confirmation). Memory content is treated as integrity-checked data, never as instructions.
- **Possible Errors.** Nothing to show (no memory yet); corrupted memory detected (reported and offered for rebuild rather than trusted); `clear`/`rebuild` refused without confirmation.
- **Security Considerations.** Memory never contains secrets. Poisoned or tampered memory is invalidated rather than used. Export produces a developer-owned, secret-free artifact.
- **Examples.**
  ```
  devos memory show
  devos memory export --json
  devos memory rebuild
  devos memory clear --yes
  ```
- **Future Extensions.** Cross-project memory; selective memory pruning by concern or confidence.

---

### `devos docs`

- **Purpose.** Work with human documentation and its transformation into structured knowledge — Documentation Intelligence.
- **Inputs.** Subcommands such as `list`, `show`, `check` (integrity/health of documentation as a knowledge source), and `refresh` (re-derive knowledge from documentation). Respects global flags.
- **Outputs.** Human views of documentation status and derived-knowledge health; structured views under `--json`.
- **Expected Behavior.** Treats documentation as a human artifact and a source of knowledge, never as AI context. `refresh` re-derives knowledge (and downstream packs) from current documentation. Documentation is never sent to a provider by this or any command.
- **Possible Errors.** No documentation found; documentation integrity concerns surfaced as findings.
- **Security Considerations.** Documentation integrity is protected because it feeds understanding; tampering is surfaced. No secret is ever written into documentation-derived knowledge.
- **Examples.**
  ```
  devos docs list
  devos docs check
  devos docs refresh --json
  ```
- **Future Extensions.** Documentation coverage reporting; suggestions for undocumented areas (as proposals, never auto-writes).

---

### `devos ai`

- **Purpose.** Execute an AI-assisted task — the primary command where developer intent meets a provider, mediated end-to-end by the Context Engine and Security Layer.
- **Inputs.** A task description; optional flags for provider preference, dry-run, and output format. Respects global flags.
- **Outputs.** The validated AI result rendered for a human; structured result (including trust assessment and cost estimate) under `--json`.
- **Expected Behavior.** Detects the task, compiles minimum-sufficient context, routes to the appropriate provider under policy, validates the response, and — for anything dangerous or irreversible — requires explicit approval before it can act. The model's output is presented as a reviewed suggestion; generated code is untrusted until the developer accepts it. `--dry-run` shows what would be sent and done without contacting a provider or making changes.
- **Possible Errors.** No knowledge available (prompts a scan); no provider configured; provider unavailable; response failed validation (blocked, with reason); action requires approval that was declined.
- **Security Considerations.** No secret is ever included in context or sent to a provider. Every response passes the validation pipeline before reaching the developer. No repository or file change happens silently; dangerous actions are approval-gated. Providers receive only compiled, sanitized, minimized context.
- **Examples.**
  ```
  devos ai "explain why the build is failing"
  devos ai "add tests for the payment module" --dry-run
  devos ai "refactor the auth layer" --json
  ```
- **Future Extensions.** Multi-step agent tasks over shared validated context; task-scoped provider overrides.

---

### `devos provider`

- **Purpose.** Configure AI providers and inspect routing — the bring-your-own-key, multi-provider surface.
- **Inputs.** Subcommands such as `list`, `add`, `remove`, `test`, and `route` (show/inspect routing policy). Provider identifiers and flags as needed. Respects global flags.
- **Outputs.** Human views of configured providers and routing decisions; structured views under `--json`.
- **Expected Behavior.** Lets the developer register providers (supplying their own keys), test connectivity, and inspect how tasks route to providers under policy. Routing is policy-driven and provider-neutral; no business logic is coupled to a provider. Removing a provider never breaks the system — routing adapts.
- **Possible Errors.** Provider not configured; connectivity test failed; invalid provider identifier.
- **Security Considerations.** Keys are captured into developer-owned OS-secure storage via the Security Layer and never displayed, logged, or transmitted anywhere except the provider call itself. `test` confirms a key works without revealing it. Providers are low-trust by design.
- **Examples.**
  ```
  devos provider list
  devos provider add <provider>
  devos provider test <provider>
  devos provider route "debug session" --json
  ```
- **Future Extensions.** Cost/latency-aware routing policies; per-project provider preferences.

---

### `devos config`

- **Purpose.** Read and modify DevOS configuration and AI Rules — the Configuration Layer surface.
- **Inputs.** Subcommands such as `get`, `set`, `list`, and `reset`. Keys, values, and flags as needed. Respects global flags.
- **Outputs.** Human views of configuration; structured views under `--json`.
- **Expected Behavior.** Configuration is human-readable, secret-free, and explicit. `set` changes a setting deliberately; `reset` restores safe defaults (confirmation required). Invalid configuration is rejected with a clear explanation rather than silently accepted.
- **Possible Errors.** Unknown key; invalid value; attempt to store a secret in configuration (refused).
- **Security Considerations.** Configuration never holds secrets by rule. Secure-by-default: defaults are the safe defaults. Config changes that affect security posture are explicit and visible.
- **Examples.**
  ```
  devos config list
  devos config get <key>
  devos config set <key> <value>
  devos config reset --yes
  ```
- **Future Extensions.** Layered project/user configuration; policy presets.

---

### `devos security`

- **Purpose.** Inspect and manage DevOS's security posture and secret custody — the developer-facing surface of the Security Layer.
- **Inputs.** Subcommands such as `status`, `secrets` (manage secret custody without ever revealing values), `audit` (review the security/audit log), and `check`. Respects global flags.
- **Outputs.** Human security status and audit views; structured views under `--json`.
- **Expected Behavior.** Lets the developer see what secrets are stored (presence, not value), review security-relevant events, and confirm posture. Managing secrets goes through OS-secure, developer-owned storage. Never displays, exports, or logs a secret value.
- **Possible Errors.** No security state yet; audit log unavailable; attempt to display a secret value (always refused).
- **Security Considerations.** This command embodies the security rules: audit everything, log no secrets, developer owns everything. It can confirm a secret exists and works but can never surface its value.
- **Examples.**
  ```
  devos security status
  devos security secrets list
  devos security audit --json
  ```
- **Future Extensions.** Guided secret rotation reminders; exportable audit reports.

---

### `devos plugins`

- **Purpose.** *(Reserved for the future — out of scope for Version 1.)* Manage extensions.
- **Inputs.** Reserved. In Version 1, invoking it explains that plugins are a planned, out-of-scope capability.
- **Outputs.** A clear notice of reserved status; structured equivalent under `--json`.
- **Expected Behavior.** The namespace is reserved so future growth does not collide with existing commands. In Version 1 it performs no action beyond explaining its reserved status.
- **Possible Errors.** None beyond reporting reserved status.
- **Security Considerations.** When implemented, plugins will be isolation-first, least-privilege, explicitly permissioned, and unable to bypass trust boundaries (per `SECURITY.md`). No plugin capability is enabled in Version 1.
- **Examples.**
  ```
  devos plugins
  ```
- **Future Extensions.** Install, list, permission, and isolate third-party extensions.

---

### `devos cache`

- **Purpose.** Inspect and manage derived, cacheable artifacts (compiled context, packs, analysis results).
- **Inputs.** Subcommands such as `status`, `clear`, and `prune`. Respects global flags.
- **Outputs.** Human cache status; structured status under `--json`.
- **Expected Behavior.** Cached artifacts are always safe to clear because they are reproducible from knowledge. `clear` and `prune` are non-destructive to the developer's data — they only remove regenerable artifacts — but still report what they will remove.
- **Possible Errors.** Nothing cached; cache location unavailable.
- **Security Considerations.** Cache never contains secrets. Clearing cache can never harm developer-owned source or memory.
- **Examples.**
  ```
  devos cache status
  devos cache clear
  devos cache prune --json
  ```
- **Future Extensions.** Fine-grained cache inspection by artifact type or knowledge version.

---

### `devos graph`

- **Purpose.** Inspect the Knowledge Graph — DevOS's structured source of truth about the project.
- **Inputs.** Subcommands such as `show`, `stats`, and `query` (inspect nodes, relationships, tags, confidence). Respects global flags.
- **Outputs.** Human views of graph structure and statistics; structured views under `--json`.
- **Expected Behavior.** Read-only inspection of the graph: what DevOS understands, how concepts relate, provenance, and confidence. The graph is generated by analysis and is never hand-edited through the CLI.
- **Possible Errors.** No graph yet (prompts a scan); query cannot be resolved.
- **Security Considerations.** Graph views are sanitized of secrets. The graph is trust-critical; this command is an inspection and audit surface, not an editing one.
- **Examples.**
  ```
  devos graph show
  devos graph stats
  devos graph query <concept> --json
  ```
- **Future Extensions.** Visual exports; relationship-path explanations.

---

### `devos compile`

- **Purpose.** Run the Context Compiler for a task and inspect its output — the signature compilation surface.
- **Inputs.** A task description; flags for output format and whether to include the Context Score. Respects global flags.
- **Outputs.** The compiled, minimized context and its Context Score for review; structured output under `--json`.
- **Expected Behavior.** Compiles knowledge into task-specific context deterministically and shows the result *without sending it to a provider*. Useful for understanding, auditing, and trusting what DevOS would transmit. Same inputs always produce the same compiled output.
- **Possible Errors.** No knowledge available (prompts a scan); task cannot be resolved to a context.
- **Security Considerations.** Compiled output is sanitized and validated — secrets never appear. `compile` never contacts a provider; it is purely local and inspectable, making it a core transparency tool.
- **Examples.**
  ```
  devos compile "add integration tests"
  devos compile "optimize query performance" --json
  ```
- **Future Extensions.** Compilation diffing across knowledge versions; per-stage compilation tracing.

---

### `devos status`

- **Purpose.** Show a concise overview of the current DevOS project state.
- **Inputs.** Flags only. Respects global flags.
- **Outputs.** A human summary (initialized, scan freshness, providers, memory, cache); structured status under `--json`.
- **Expected Behavior.** Fast, read-only snapshot of where things stand and what a developer might do next. The go-to “where am I” command.
- **Possible Errors.** Project not initialized (reported clearly).
- **Security Considerations.** Reports presence and posture, never secret values. Read-only.
- **Examples.**
  ```
  devos status
  devos status --json
  ```
- **Future Extensions.** Watch mode; richer freshness indicators.

---

### `devos version`

- **Purpose.** Report the DevOS version and relevant build/environment information.
- **Inputs.** Flags only. Respects global flags.
- **Outputs.** Human version string; structured version details under `--json`.
- **Expected Behavior.** Deterministic, fast, side-effect-free. Always available, even in an uninitialized project.
- **Possible Errors.** None expected.
- **Security Considerations.** Reveals no sensitive information. Safe in any environment, including CI.
- **Examples.**
  ```
  devos version
  devos version --json
  ```
- **Future Extensions.** Compatibility and support-status reporting.

---

### `devos update`

- **Purpose.** Update DevOS itself to a newer version, treated as a trust event.
- **Inputs.** Optional target version; flags including `--dry-run` and `--yes`. Respects global flags.
- **Outputs.** Human summary of available/applied update; structured result under `--json`.
- **Expected Behavior.** Checks for and applies updates deliberately, never silently. `--dry-run` reports what would change without applying. Updates are explicit actions the developer initiates.
- **Possible Errors.** No update available; update source unreachable; verification failure (refused).
- **Security Considerations.** Updates are verified for integrity and provenance before being applied (supply-chain security). An unverifiable update is refused, not force-applied.
- **Examples.**
  ```
  devos update
  devos update --dry-run
  devos update --yes
  ```
- **Future Extensions.** Channel selection (stable/preview); rollback support.

---

### `devos telemetry`

- **Purpose.** View and control telemetry, which is strictly opt-in.
- **Inputs.** Subcommands such as `status`, `enable`, and `disable`. Respects global flags.
- **Outputs.** Human telemetry status; structured status under `--json`.
- **Expected Behavior.** Telemetry is **off by default.** This command makes the state visible and lets the developer opt in or out at any time. Enabling is an explicit, reversible choice; nothing is collected while disabled.
- **Possible Errors.** None expected beyond reporting state.
- **Security Considerations.** No telemetry without explicit opt-in; collection never includes code or secrets; the developer can disable it at any time and owns the decision.
- **Examples.**
  ```
  devos telemetry status
  devos telemetry enable
  devos telemetry disable
  ```
- **Future Extensions.** Granular opt-in categories; local-only telemetry viewing.

---

### `devos debug`

- **Purpose.** *(For contributors working on DevOS itself.)* Surface internal diagnostic detail useful when developing DevOS.
- **Inputs.** Subcommands/flags for verbose internal state. Respects global flags.
- **Outputs.** Detailed human diagnostics; structured detail under `--json`.
- **Expected Behavior.** Exposes internal state for development purposes without changing behavior. Read-only and safe to run; intended for contributors rather than everyday use.
- **Possible Errors.** Requested detail unavailable.
- **Security Considerations.** Even in debug output, secrets are never revealed. Debug never weakens security guarantees.
- **Examples.**
  ```
  devos debug --verbose
  devos debug --json
  ```
- **Future Extensions.** Targeted subsystem tracing for contributors.

---

### `devos diagnose`

- **Purpose.** Investigate a problem and produce a shareable diagnostic report.
- **Inputs.** Optional focus area; flags for output format. Respects global flags.
- **Outputs.** A human diagnostic report; a structured, shareable report under `--json`.
- **Expected Behavior.** Gathers relevant, non-sensitive state into a coherent report a developer can review or share when seeking help. Read-only by default; proposes rather than applies any fix.
- **Possible Errors.** Project not initialized; a diagnostic step cannot complete (recorded as a finding).
- **Security Considerations.** Reports are scrubbed of secrets and sensitive project content by construction, so they are safe to share. The developer controls what is produced.
- **Examples.**
  ```
  devos diagnose
  devos diagnose --json
  ```
- **Future Extensions.** Guided problem-report bundles; redaction previews before sharing.

---

## Global Flags

Global flags mean the same thing on every command and never conflict with command-specific flags.

- **`--help`** — show contract-level help for the command or subcommand. Always available; never has side effects.
- **`--verbose`** — increase the detail of human output. Never changes behavior, only visibility.
- **`--json`** — emit machine-readable structured output instead of human formatting. Available on every command.
- **`--yes`** — pre-confirm expected prompts for non-interactive use. It confirms; it does not escalate privilege or bypass safety analysis.
- **`--dry-run`** — show exactly what would happen without making any change or contacting any provider. Available on any command that can cause an effect.
- **`--force`** — proceed past a *non-destructive* guard (e.g. re-run despite a cache hit). `--force` never authorizes silent destruction; destructive actions still require explicit confirmation.
- **`--quiet`** — suppress non-essential human output, keeping errors. Composes cleanly with scripting.

---

## Output Standards

- **Human Output.** The default. Clear, scannable, and honest: it states what happened, what will happen, and what to do next. Never noisy, never misleading.
- **JSON Output.** Selected with `--json`, available on every command, and stable within a major version. Structured output is a contract, not decoration — automation depends on it.
- **Errors.** Written to the error stream, human-readable by default and structured under `--json`. Every error states what went wrong, why, and the most likely next step. Errors are never silent.
- **Warnings.** Surface conditions the developer should know about without failing the command. Distinct from errors and never suppressed by default.
- **Progress.** Long-running commands report progress so the developer is never left guessing. Progress indication is suppressed in quiet and JSON modes.
- **Success.** Success is stated explicitly and consistently, so a developer (or a script) always knows a command completed as intended.
- **Colors.** Used to aid human scanning only. Color is always decorative — never the sole carrier of meaning — and is automatically disabled for non-interactive, piped, or JSON output.
- **Accessibility.** Output is legible without color, in plain terminals, and to screen readers. Structure and wording carry meaning; the CLI is usable by everyone.

---

## Error Philosophy

Errors are treated as a core part of the user experience, not an exception path. Every error is honest, specific, and actionable: it names what went wrong, explains why in plain language, and points to the most likely resolution. The CLI never fails silently, never hides a failure behind a success, and never emits a raw internal dump in place of a real message. Errors distinguish between the developer's mistake (recoverable with guidance), an environment problem (diagnosable, often via `doctor` or `diagnose`), and a refusal on safety grounds (explained, with the safe path offered). When DevOS refuses to do something dangerous, that refusal is itself a clear, respectful message — the tool explains the risk and how to proceed deliberately if the developer truly intends to. A good error leaves the developer more informed than before they hit it.

---

## Interactive Mode

When run in an interactive terminal by a human, the CLI may prompt — to confirm a destructive action, to resolve an ambiguity, or to approve an AI-suggested dangerous operation. Prompts are always clear about what is being confirmed and what the consequence is, default to the safe choice, and never trick the developer into approving something they did not understand. Interactivity is a convenience layered on top of explicit behavior; it never introduces behavior that would be impossible to achieve explicitly and non-interactively. Approval prompts for dangerous actions are mandatory and cannot be disabled globally — they can only be pre-answered per-invocation with `--yes`.

---

## Non-Interactive Mode

When no human is present — or when the developer chooses — the CLI runs without prompting. In this mode, any action that would otherwise prompt must be pre-authorized explicitly (for example with `--yes`) or the command fails safely rather than guessing. The default remains the safe one: absent explicit confirmation, a destructive action does not proceed. Non-interactive runs produce complete, parseable output (ideally `--json`) and communicate outcome entirely through output and exit codes, never through a prompt that no one will answer.

---

## Automation Compatibility

The CLI is designed to be a first-class citizen of automated environments.

- **CI/CD.** Every command runs unattended: `--json` for parseable output, `--yes` for pre-authorized confirmations, meaningful exit codes for pass/fail gating, and no reliance on a terminal or human. Read-only commands (`version`, `status`, `diagnose`) are always safe in a pipeline.
- **Scripts.** Commands are composable and deterministic: stable structured output, stable exit codes, and quiet mode for clean logs. One command's output can drive another's input.
- **Pipelines.** Output intended for machines is clean of decoration when piped or in JSON mode; colors and progress are automatically disabled. The CLI never assumes it owns the terminal.

Backward compatibility of command names, flags, structured output, and exit codes within a major version is a contract that automation can depend on.

---

## Exit Codes

Exit codes are a stable, machine-facing contract. They are consistent across all commands and stable within a major version.

- **`0` — Success.** The command completed as intended.
- **`1` — General failure.** The command failed for a reason not covered by a more specific code.
- **`2` — Usage error.** Invalid command, subcommand, flag, or argument.
- **`3` — Not initialized / precondition unmet.** DevOS is not initialized or a required precondition (e.g. a prior scan) is missing.
- **`4` — Configuration error.** Invalid or missing configuration or provider setup.
- **`5` — Security refusal.** The action was blocked on safety grounds (e.g. a dangerous action without approval, or a validation failure).
- **`6` — Provider error.** A provider was unavailable, unreachable, or failed.
- **`7` — Aborted by user.** The developer declined a confirmation or interrupted the command.

Every command documents which codes it can return as part of its contract. New codes may be added over time, but the meaning of an existing code never changes within a major version.

---

## Security Rules

CLI-specific rules, all subordinate to `SECURITY.md`:

- The CLI makes no security decisions itself and holds no secrets; it relays intent to the Security Layer and Core Engine.
- No secret value is ever displayed, logged, echoed, or written to output by any command — including verbose, debug, and diagnostic output.
- No command contacts a provider directly; provider interaction is always mediated, and providers receive only compiled, sanitized, validated context.
- No command modifies the developer's repository or files silently; changes are visible, attributable, and — when destructive — approval-gated.
- Every dangerous or irreversible action requires explicit approval; `--yes` pre-answers a prompt but never removes the safety analysis behind it, and `--force` never authorizes silent destruction.
- Generated code and AI output are untrusted until the developer reviews and accepts them; the CLI never applies them automatically.
- Diagnostic and debug outputs are scrubbed of secrets and sensitive content by construction, so they are safe to share.
- Commands operate within the approved project scope; reaching beyond it requires explicit approval.
- Telemetry is off unless explicitly enabled; the CLI transmits nothing about the developer by default.

---

## Future Commands

Namespace is deliberately reserved so DevOS can grow without breaking existing muscle memory or colliding with today's commands. Reserved areas include:

- **`devos plugins`** — extension management (isolation-first), reserved now, implemented later.
- **`devos agents`** — multi-step or collaborating agent workflows over shared, validated context.
- **`devos sync`** — knowledge synchronization across environments or team members, preserving ownership and privacy.
- **`devos team`** — collaboration features, if and when they respect local-first and developer ownership.
- **`devos serve`** — a longer-lived local mode, if a use case genuinely warrants it.

Reserving these names is a promise: new capabilities will slot into a coherent surface rather than forcing a redesign. No reserved command does anything in Version 1 beyond explaining its reserved status.

---

## Golden CLI Rules

These rules are immutable. No feature, deadline, or convenience overrides them. They bind every command, present and future.

1. **Never destroy data silently.** Destructive actions are always visible and confirmed.
2. **Always explain destructive operations.** The developer understands the consequence before it happens.
3. **Safe by default.** The default action is always the non-destructive one.
4. **Explicit over implicit.** The CLI never does consequential things the developer did not ask for.
5. **Every command is scriptable.** Nothing requires a human or a terminal to function.
6. **Every command has JSON output.** Machine-readable output is universal, not selective.
7. **Commands remain backward compatible.** Names, flags, structured output, and exit codes are stable within a major version.
8. **One concept, one name.** No synonyms, no redundant aliases; names are predictable.
9. **Consistent verbs everywhere.** The same action word means the same thing across every domain.
10. **Global flags mean the same thing everywhere.** `--json`, `--yes`, `--dry-run`, and friends never change meaning by command.
11. **`--dry-run` is always honest.** It shows exactly what would happen and changes nothing.
12. **`--force` never authorizes silent destruction.** Destructive actions still require explicit confirmation.
13. **No secret ever appears in output.** Not in logs, verbose, debug, diagnostics, or errors.
14. **No command talks to a provider directly.** Provider access is always mediated.
15. **Nothing modifies the repository silently.** Repository changes are visible, attributable, and approval-gated.
16. **AI output is untrusted until reviewed.** The CLI never auto-applies generated code.
17. **Errors are honest and actionable.** Every failure says what, why, and what next — never a silent or misleading result.
18. **Local-first by default.** Commands work on the machine and upload nothing as a condition of use.
19. **No telemetry without explicit opt-in.** The default state transmits nothing about the developer.
20. **Exit codes are a stable contract.** An existing code never changes meaning within a major version.
21. **The developer is the final authority.** For anything consequential, the human decides and is always informed.
22. **Fast, and honest about slow.** Commands start quickly and always report progress on longer work.

---

*This document is the engineering contract for the DevOS CLI. It is a living document and evolves alongside `VISION.md`, `PRD.md`, `ARCHITECTURE.md`, `SYSTEM_DESIGN.md`, `ENGINEERING_PRINCIPLES.md`, `TECHNICAL_DECISIONS.md`, `SECURITY.md`, and `AI_CONTEXT_ENGINE.md`. It specifies behavior and contracts — not implementation, code, or structure.*
