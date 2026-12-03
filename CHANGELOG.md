# Changelog

## 1.5.0 — 2026-12-04

The live-demo fix release. On 2026-12-04 DevOS was run live, for the
first time, on a real production codebase (Wazafly) in front of its
owner — and the demo surfaced four real bugs, all fixed here.

### Fixed
- **Recall could not find memory that existed (issue #1, HIGH).**
  `devos recall <project> "payment deploy prices"` answered "No memory
  stored for this project yet" while the memory was right there — and
  the one-word query `payment` found it. Two root causes:
  - The durable store lived under `<cwd>/.devos/storage`, so memory
    silently depended on the directory the command was invoked from.
    The default store is now anchored to the user's home directory
    (`~/.devos/storage`, still overridable with `DEVOS_STORAGE_DIR`),
    keyed by the project's stable id as before.
  - Recall scoring is now explicitly monotonic (matched-term count,
    match on ≥ 1 term): extra query terms can only raise a record's
    score, never dilute a strong match below the threshold. Query terms
    also tolerate surrounding punctuation (`payment?`, `prices,`).
  - The CLI message distinguishes the two empty results: "No memory
    stored for this project yet" only when the store is truly empty,
    otherwise `No memory matched "<query>" — this project has N stored
    memories`, with a hint to try a single distinctive word.
- **Packs opened with generic noise (issue #2).** Every structural
  graph node used to be listed before the ranked facts, and language
  concept nodes carry confidence 1.00 — so ask/pack output opened with
  css, html, javascript, json… and pushed the real symbols down. The
  Context Compiler now lists the ranked files/symbols first and
  compacts structural context into two summary lines after them
  (`project … · languages: …` and `dependencies (N): …`).
- **Counts contradicted each other across commands (issue #3).** On
  the same project `analyze` said 1,175 symbols / 225 imports while
  `pack` said 1,042 / 219: the scanner counts raw occurrences, the
  graph counts unique symbols (by file#name) and unique import edges
  (by from->to), and nothing said so. Every surface now labels its
  counts: `analyze` shows raw and unique side by side, `pack`'s
  summary and section headings state "unique" and carry the raw
  totals alongside, and the ask/pack totals line spells out files,
  unique symbols, concepts and dependencies.
- **`ask` without a provider read as broken (issue #4).** The offline
  behavior is unchanged (no key → no network call → the pack is the
  result), but the command now closes with an explicit explanation:
  nothing failed, the pack is the complete result and is ready to
  paste into any AI chat, and setting `GEMINI_API_KEY` (free tier),
  `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` makes `ask` return a direct
  answer instead.

### Tests
- 9 new regression tests: memory — multi-word recall finds the memory,
  one-of-several-term matches still recall, punctuation-tolerant terms,
  no-match vs no-memory distinction at the service level; context —
  generic concepts never head the pack and the totals line labels its
  counts; CLI e2e — recall finds memory from any working directory,
  the two recall messages, the ask no-provider explanation, and
  analyze↔pack count reconciliation.
- Totals: 220 tests — scanner 129 pass / 2 fail / 25 todo (the 2 fails
  are the pre-existing permission-error traversal tests, which cannot
  fail as expected when the suite runs as root; green in CI), all other
  suites fully green: 193 pass, 0 fail outside that environment
  artifact.

## 1.4.0 — 2026-12-02

### Added
- **Claude Code hooks: survive auto-compact.** Anthropic moved Claude
  Code's auto-compact trigger for 1M-context models from ~97% of the
  window down to 40%, and compaction replaces the whole conversation
  with a summary — early-session detail is lost. DevOS memory lives on
  disk, and now hooks wire it into that lifecycle:
  - `devos hooks install` merges two hook entries into
    `./.claude/settings.json` — a `PreCompact` hook and a
    `SessionStart` hook (matchers `compact` and `startup`). Existing
    settings and other tools' hooks are preserved; re-running changes
    nothing (idempotent). `devos hooks` with no argument prints the
    snippet for manual installation.
  - `devos hook precompact` (the PreCompact hook) saves a session
    snapshot — timestamp, trigger, session id, transcript path, git
    branch + uncommitted-file count — into the project's DevOS store,
    through the same storage boundary Project Memory uses. The last
    10 snapshots are retained.
  - `devos hook sessionstart` (the SessionStart hook) injects a
    compact recall briefing as `additionalContext`: the latest
    snapshot, the top project memories, and a one-line knowledge-graph
    summary, capped at ~110 lines / 6 KB. When there is nothing worth
    injecting it prints nothing.
  - Both hook entry points are fail-soft by contract: garbage or
    missing stdin is tolerated, internal errors are swallowed, stdout
    stays clean, and the exit code is always 0 — a hook must never
    break the host tool.
  - Honest limit, stated in the README: the snapshot is a briefing,
    not the full transcript.

### Tests
- New CLI suite file `hooks.test.ts` (9 tests): precompact saves a
  snapshot and exits 0, garbage/absent stdin still exits 0 silently,
  sessionstart emits valid hook JSON containing the snapshot,
  sessionstart with no memory prints nothing, remembered notes surface
  in the briefing, the manual-install snippet, and install
  create/merge/idempotency against pre-existing settings. Totals:
  scanner 131 pass / 0 fail / 25 todo; CLI 17; all other suites green —
  186 pass, 0 fail across 211 tests.

## 1.3.0 — 2026-12-02

### Added
- **Dependency discovery for Python and Go.** The scanner's dependency
  stage now reads `requirements.txt` (names, with extras/markers
  stripped; option lines and VCS URLs skipped), `pyproject.toml`
  (`[project] dependencies` as runtime, optional-dependency groups as
  optional, PEP 735 dependency-groups as development) and `go.mod`
  require directives (single-line and block), alongside package.json.
  Polyglot projects get a complete dependency graph.
- **Provider retries.** Sends retry transient failures — network
  errors and HTTP 429/5xx — up to twice with backoff (300ms, 900ms).
  Auth, validation and other 4xx failures are not retried.
- **Routing metadata overrides.** `DEVOS_ROUTING_META` (JSON, keyed by
  provider id or vendor) overrides the built-in cost/latency estimates
  used by routing policies; invalid values are ignored.

### Fixed
- **Python `src/` layout resolution.** Absolute imports in src-layout
  projects now resolve (`import pkg.core` finds `src/pkg/core.py`);
  the resolver tries the project root, then the `src/` base.
- **Go package pick.** Internal import resolution prefers a real
  package file over a `*_test.go` file in the target directory.
- **Risk assessment precision.** `assessRisk` matches on word
  boundaries and verb+target patterns: "write a summary" is low-risk
  text work, while "write the config file" still requires approval.
- **No silent provider fallback.** When the router's chosen provider
  has no matching adapter, `ask`/`mcp` now fall back to the pack
  itself instead of silently sending through an arbitrary adapter.
- **FileStorage write serialization.** Concurrent saves to the same
  key are queued per key, so writers sharing a temp filename cannot
  interleave; the last writer wins, intact.

### Changed
- Anthropic adapter default `maxTokens` raised from 1024 to 4096.

### Docs
- README: explicit plugin security note — plugins run in-process with
  the CLI's privileges; no sandbox yet; install only trusted plugins.

### Tests
- Scanner suite: 131 pass / 0 fail (6 new: dependency discovery ×4,
  src-layout resolution, Go test-file preference). Security 9,
  storage 6, CLI 8 (4 new composition tests: retry, transient
  classification, routing-meta overrides). All suites run in CI.

## 1.2.1 — 2026-12-02

### Fixed
- **Python and Go imports now resolve to internal files.** v1.2.0
  extracted them but left them external (or worse): a Python relative
  import like `from .utils import helper` was mangled by slash-based
  path logic into a bogus internal path (`pkg/.utils`) matching no
  file. Python specifiers are now kept verbatim at extraction, and a
  dedicated resolution pass internalizes them through the package
  layout — leading dots as package levels, `module.py` and
  `package/__init__.py` candidates, absolute dotted imports from the
  project root. Go imports prefixed by the module path in `go.mod`
  resolve to the target package's first `.go` file. The Knowledge
  Graph's import edges — and the one-hop excerpt expansion built on
  them — now work for Python and Go as they already did for TS/JS.
- **Tree-sitter parses are released after extraction.** `Tree` objects
  hold WASM-heap memory that a JS `WeakMap` cannot free; the scanner
  now calls `releaseTreeSitterTree` once a file's facts are extracted,
  so long-lived sessions (`watch`, `mcp`) no longer accumulate parse
  trees across rescans.

### Tests
- Scanner suite: 125 pass / 0 fail (3 new: Python resolution, Go module
  resolution, tree-sitter release/re-prepare lifecycle).

## 1.2.0 — 2026-12-02

### Scanner — real parsing for Python and Go
- **Tree-sitter (WASM) grammars** now parse Python and Go, joining the
  TypeScript compiler for TS/JS: symbols, imports and exports come from
  a real syntax tree, so docstrings and comments can no longer invent
  facts. This matters most for Python, whose quote-free imports the old
  patterns could not see at all. Grammars ship as ordinary dependencies
  (`web-tree-sitter` + the grammar packages) — no native binaries, so
  the single-file npm bundle keeps working; loading is lazy and
  fail-soft, and any other language keeps the pattern fallback.

### Context — ranking v2
- Relevance is **identifier-aware and IDF-weighted**: `authenticateUser`
  tokenizes to {authenticate, user}, rare terms outweigh ubiquitous
  ones, a file is scored by its path plus its best symbol (not a raw
  count, so term-stuffing loses), and files import-coupled to a strong
  match get a proximity boost. Still deterministic and fully offline.
  An evaluation fixture where the old counter ranked the wrong file
  first now ranks correctly, and is kept as a regression test.

### Tests
- New suites for **core** (4), **storage** (5), **provider-router** (5)
  and **CLI end-to-end** (4: doctor, scan --json, memory surviving an
  edit, ask redacting a secret fixture), plus **tree-sitter** scanner
  tests (6). Every suite runs in CI. Totals: scanner 122 pass / 0 fail,
  and 40 tests across the other eight suites.

## 1.1.1 — 2026-12-02

### Fixed
- **Secret redaction now happens where the pack is built.** v1.1 stamped
  `secretsRedacted: true` without redacting, and the core's verification
  pass then *rejected* the whole compile when it found a secret in a code
  excerpt — so `ask` / `devos_ask` failed outright on any project whose
  excerpted files contain a token-shaped string (a test fixture is
  enough). The Context Compiler now redacts every fragment through the
  security port before assembly, and the core's safety net substitutes
  the cleaned content instead of failing the command.
- **One parse per file.** The AST stage warmed the TypeScript parse under
  a placeholder `.ts` name, so `.js` / `.jsx` / `.tsx` files were parsed
  twice (once per script kind). The stage now passes the file's real
  path, and the graph stages share that single parse.

### Project
- `*.tgz` is gitignored and the stray `npm/devos-os-1.0.0.tgz` tarball was
  removed from the repository tree; release tarballs ship as GitHub
  Release assets instead.
- Regression test: a secret-bearing excerpt compiles into a pack with
  `[REDACTED]` in place of the secret (context suite, 4 tests).

## 1.1.0 — 2026-12-01

The hardening release: fixes the memory-identity flaw and replaces the
remaining scaffolding-grade pieces with real implementations.

### Fixed
- **Project identity is now stable.** v1.0 keyed Memory and Knowledge by the
  content fingerprint (SHA-256 of every file), so editing one line orphaned
  all remembered notes. Identity now lives in `.devos/project.json` (derived
  once from the git remote / path, then persisted); the fingerprint is back
  to its proper job of detecting change. v1.0 memory snapshots migrate
  automatically on first contact.
- The MCP server's `devos_ask` tool now routes through the ProviderRouter
  (shared `sendWithRouting`) instead of calling the first configured
  provider directly. `ask` uses the same path.

### Scanner
- **Real parsing for TypeScript/JavaScript** via the TypeScript compiler
  API: symbols, imports and exports come from the AST, so comments and
  string literals can no longer invent facts. Other languages keep pattern
  extraction.
- **Real module resolution**: import specifiers are resolved with the
  compiler's resolver — extensions, index files, `.js` -> `.ts`
  substitution, and tsconfig `paths` aliases — against the scanned file set.

### Context Compiler
- Packs now include **real code excerpts**: windows around task-relevant
  lines from the highest-ranked files, expanded one hop along the import
  graph (callers pass a project-confined `readFile` reader).
- Oversized fragments are **trimmed line-by-line** to the token budget
  instead of being dropped whole.

### Security
- Redaction coverage expanded: PEM private-key blocks, JWTs, connection
  strings with embedded passwords, GitHub fine-grained PATs, Slack, Google,
  npm and GitLab tokens, Bearer values, and a conservative high-entropy
  quoted-token pass.

### Project
- Added the Apache-2.0 `LICENSE` file the README always pointed at.
- New test suites for memory, knowledge, context and security (20 tests),
  all wired into CI alongside the scanner suite.

## 1.0.0 — 2026-12-01

First public release.

### Core
- Deterministic, zero-token scanner: traversal with baseline ignores,
  classification, language/framework/package-manager/project-type detection,
  git analysis, content hashing with change detection, symbol/import/export
  extraction, and manifest dependency discovery.
- Knowledge Graph v2: project, language, framework, dependency, file and
  symbol nodes with import edges — every fact provenance-bearing and
  confidence-scored, derived deterministically.
- Context Compiler: minimal secret-free Context Packs with real (o200k)
  token counts, task-ranked graph fragments, and budget enforcement.
- Persistent Project Memory (remember/recall) on a durable, digest-checked
  file store — memory survives across runs, keyed by the stable scan
  fingerprint.

### CLI
- `scan`, `analyze`, `doctor`, `version`
- `ask` — compile context for a task and answer via the routed provider
  (prints the pack offline when no key is configured)
- `pack` — one AI-ready knowledge pack (Markdown/XML) with a real token count
- `remember` / `recall` — persistent project memory
- `watch` — live re-scan on file changes
- `mcp` — MCP server exposing scan/pack/ask/remember/recall to Claude Code,
  Cursor, OpenCode and other MCP clients
- `plugins` — discover, load and activate local plugins with
  least-privilege permission gating

### Providers
- OpenAI-compatible adapter (OpenAI, Groq, OpenRouter, Ollama, Dahl, …)
- Native Anthropic (Claude) and Google Gemini adapters
- Policy routing: cheapest / fastest / first, by request or by default

### Distribution
- Single-file npm bundle published as `devos-os` (`npx devos-os`)
