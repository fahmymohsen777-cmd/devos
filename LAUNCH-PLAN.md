# DevOS — GitHub launch plan (proposal, awaiting approval)

## Competitor verdict (checked 1 Dec 2026)
- Repomix (~29.5k stars): packs a whole repo into one AI file. Dumb packing +
  token counts + tree-sitter compression + MCP mode + `npx repomix` one-liner.
- Aider (~50k stars): full coding agent; its repo map (tree-sitter symbols,
  ranked) is the closest relative of DevOS's Knowledge Graph.
- Gitingest (~16k stars): repo -> one prompt digest, web + CLI.
- code2prompt (~7.8k stars): Rust codebase-to-prompt CLI, templating, MCP.
- Verdict: the "pack the repo" niche is taken and mature. NOBODY in that set
  has persistent project memory, a provenance/confidence knowledge graph,
  verified secret redaction, or provider routing. DevOS's wedge is:
  "understanding + memory that compounds", not packing.

## Tier 1 — launch essentials
1. npm publish so `npx devos scan .` works with zero clone (bin wiring).
2. `devos mcp` — MCP server exposing scan / ask / remember / recall as tools
   for Claude Code, Cursor, OpenCode, etc.
3. `devos pack` — one AI-ready file built from the ranked knowledge graph
   (symbols + imports + memory), not whole files, with real token counts.
4. Knowledge Graph v2 — file/module/symbol nodes + import edges from the
   scanner facts already collected.
5. Real tokenizer (pure-JS gpt-tokenizer) instead of chars/4 estimates.
6. Repo polish: demo GIF, badges, comparison table in README, CI workflow
   (GitHub Actions: build + tests), tagged release v1.0.0 + changelog,
   topics/description, CONTRIBUTING.

## Tier 2 — wow additions
7. `devos watch` — incremental live re-scan on file changes.
8. Provider routing policy (cost/latency/capability) + native Anthropic and
   Gemini adapters (Dahl works today via the OpenAI-compatible endpoint).
9. Plugin host implementation (today: scaffold).
10. Optional web dashboard (later; Amplify would host only this UI).

## GitHub publishing steps
1. Create public repo `fahmymohsen777-cmd/devos`, push the completed code.
2. Set description + topics (ai, cli, developer-tools, mcp, context-engine,
   llm, typescript), enable Issues/Discussions.
3. Profile README repo `fahmymohsen777-cmd/fahmymohsen777-cmd` presenting
   DevOS as the flagship project.
4. Release v1.0.0 with changelog; publish npm package.
5. Launch posts: Show HN, Product Hunt, r/opensource + r/LocalLLaMA,
   dev.to write-up, X thread, PRs to awesome-mcp-servers / awesome-cli-apps.
