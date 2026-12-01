# Changelog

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
