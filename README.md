# DevOS

**The AI operating system for software development.**

[![CI](https://github.com/fahmymohsen777-cmd/devos/actions/workflows/ci.yml/badge.svg)](https://github.com/fahmymohsen777-cmd/devos/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/devos-os)](https://www.npmjs.com/package/devos-os)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D20-green)](https://nodejs.org)

DevOS turns any repository into **understanding an AI can actually use** — deterministically, locally, and with zero tokens spent on scanning:

1. **Scanner** — a deterministic engine that reads your project and emits only facts it observed: files, languages, frameworks, dependencies, symbols, imports, git state. No LLM, no guessing, no invented facts.
2. **Knowledge Graph** — those facts become a provenance-bearing, confidence-scored graph: project → files → symbols → imports → dependencies.
3. **Project Memory** — persistent notes that survive across runs (`remember` / `recall`), keyed by the project's stable fingerprint.
4. **Context Compiler** — for any task, it compiles the *smallest* secret-free Context Pack that suffices, ranked by relevance, with a **real tokenizer count** and a hard budget.
5. **Provider Router** — sends the pack to the provider *you* choose, by policy: cheapest, fastest, or first. OpenAI-compatible endpoints, Anthropic, and Gemini are built in. **No key? No network call** — DevOS prints the pack and works fully offline.

```bash
npx devos-os scan .          # understand a project in milliseconds
npx devos-os ask . "where is the auth middleware?"   # context + answer
npx devos-os pack . --out pack.md                    # one AI-ready knowledge file
```

## Why not just pack the whole repo?

Tools like Repomix do a great job of *packing files*. DevOS is the layer above that: it packs **understanding**, and it **remembers**.

| | Repo packers (Repomix, Gitingest, code2prompt) | DevOS |
|---|---|---|
| Whole-file packing | ✅ | ✅ (`pack`, from the graph) |
| Token counting | ✅ | ✅ real o200k tokenizer |
| Symbol / import graph | partial (compression) | ✅ first-class Knowledge Graph |
| Persistent project memory | ❌ | ✅ durable, cross-run |
| Provenance + confidence per fact | ❌ | ✅ |
| Verified secret redaction | partial | ✅ security boundary on every pack |
| Provider routing by cost/latency | ❌ | ✅ |
| MCP server for your coding agent | some | ✅ `devos mcp` |
| Deterministic, zero-token scan | ❌ | ✅ same input → same facts |

## Quick start

```bash
# No install
npx devos-os doctor
npx devos-os scan path/to/project

# Or from source
git clone https://github.com/fahmymohsen777-cmd/devos.git
cd devos && npm install && npm run build
node apps/cli/dist/index.js scan .
```

## Commands

| Command | What it does |
|---|---|
| `devos scan <path>` | Deterministic scan → files, languages, frameworks, symbols, imports, fingerprint |
| `devos analyze <path>` | Scan + diagnostics (supports `--incremental`) |
| `devos ask <path> "<task>"` | Compile context for a task; answer via the routed provider, or print the pack offline |
| `devos pack <path>` | One AI-ready knowledge pack (Markdown/XML) built from the graph + memory |
| `devos remember <path> "<note>"` | Store a note in persistent Project Memory |
| `devos recall <path> [query]` | Recall memory, relevance-ranked |
| `devos watch <path>` | Live re-scan on file changes |
| `devos hooks install` | Wire the compaction-survival hooks into Claude Code (`.claude/settings.json`) |
| `devos mcp` | Run DevOS as an MCP server (stdio) |
| `devos plugins <path>` | Discover, load and activate local plugins |
| `devos doctor` | Verify the installation |

## Use DevOS inside Claude Code / Cursor / OpenCode (MCP)

```json
{
  "mcpServers": {
    "devos": { "command": "npx", "args": ["-y", "devos-os", "mcp"] }
  }
}
```

Your agent gets five tools — `devos_scan`, `devos_pack`, `devos_ask`, `devos_remember`, `devos_recall` — backed by the same durable memory the CLI uses. Notes your agent writes in one session are there in the next.

## Surviving Claude Code auto-compact

Claude Code's auto-compact now triggers far earlier than it used to (at 40% of a 1M-token window, down from ~97%) — and compaction replaces the **whole conversation** with a summary. Fine detail from earlier in the session — the exact error, the file read an hour ago, the decision and its reason — can quietly vanish, and the agent resumes from the summary alone.

DevOS keeps project memory on disk, outside the chat. Two Claude Code hooks close the loop:

```bash
npx devos-os hooks install   # merges into ./.claude/settings.json, idempotently
```

- **`PreCompact` → `devos hook precompact`** — right before any compaction (auto or manual), DevOS saves a session snapshot to the project's store: timestamp, trigger, session id, transcript path, and the git state (branch + uncommitted file count).
- **`SessionStart` (sources `compact` and `startup`) → `devos hook sessionstart`** — the new session opens with a compact recall briefing injected as context: the latest snapshot, your top project memories, and a one-line knowledge-graph summary. The agent starts from facts, not amnesia.

Both hooks are fail-soft by contract: they never print noise, never fail, and always exit 0, whatever the input. `devos hooks` with no argument prints the settings snippet for manual installation.

Honest limits: the snapshot is a **briefing, not the full transcript** — it records where the session was and what the project knows, not every word said. The transcript itself stays on disk at the recorded path if you need the verbatim history.

## Providers

Bring your own key; set any combination and the router picks by policy (default: cheapest):

| Env | Provider |
|---|---|
| `OPENAI_API_KEY` (+ `OPENAI_BASE_URL`, `OPENAI_MODEL`) | OpenAI and every compatible endpoint: Groq, OpenRouter, Ollama, LM Studio, Dahl… |
| `ANTHROPIC_API_KEY` (+ `ANTHROPIC_MODEL`) | Anthropic Claude (native Messages API) |
| `GEMINI_API_KEY` / `GOOGLE_API_KEY` (+ `GEMINI_MODEL`) | Google Gemini (native) |

Routing uses built-in cost/latency estimates per provider; override them with `DEVOS_ROUTING_META` (JSON keyed by provider id or vendor, e.g. `{"anthropic":{"costPer1kTokens":0.003,"typicalLatencyMs":900}}`). Transient provider failures (network errors, HTTP 429/5xx) are retried twice with backoff before the pack fallback applies.

## Plugins

Drop a folder into `.devos/plugins/<name>/` with a `plugin.json` manifest and an ESM entry module; `devos plugins <path>` loads and activates it behind a least-privilege permission gate (a plugin only gets the permissions the host grants via `DEVOS_PLUGIN_PERMISSIONS`). See `examples/hello-plugin/`.

> **Plugin security note:** the permission gate controls what the host *hands* a plugin, but plugins currently run **in-process with the CLI's own privileges — there is no sandbox yet**. Only install plugins you trust, as you would a shell script. Sandboxing is planned behind the same plugin contract.

## Architecture

TypeScript monorepo, ports-and-adapters throughout: modules depend on contracts (`@devos/contracts`), never on each other. The scanner, knowledge, memory, context, security, storage, router and plugin host are independent packages; the CLI is a thin composition root.

Nineteen design documents live in [`Docs/`](Docs/) — vision, domain model, knowledge-graph and memory specifications, the provider abstraction layer, security model, and more.

## Development

```bash
npm install
npm run build           # tsc -b across all workspaces
npm run build:npm       # single-file bundle for npm publishing
cd packages/scanner && node --import tsx/esm --test tests/*.test.ts   # 141 tests
```

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## License

Apache-2.0
