# @devos/scanner

> The DevOS Scanner — the **first** component executed when DevOS starts, and the deterministic foundation everything else is built on. It understands a software project **without using any AI and while consuming zero AI tokens**: traversal, classification, detection, parsing, hashing, and graph construction. Its output is the provenance-bearing, deterministic base of the Knowledge Graph.

This package is the implementation home of `docs/scanner-architecture.md`. Read that specification first; it is the authoritative design and this package must never contradict it.

---

## Status

**Scaffolding.** This package currently contains structure, contracts (types and interfaces), and documentation only. **No logic is implemented yet.** Stage factories are declared but intentionally unimplemented so development can begin against stable boundaries.

---

## Core guarantees

Every line of future code in this package must preserve these, per the specification:

- **Zero AI tokens.** The scanner never contacts a model, directly or indirectly.
- **Fully deterministic.** The same project state always yields the same facts.
- **Read-only.** The scanner never modifies the project it observes.
- **Facts, not interpretations.** It records what is there; meaning is left to later, AI-capable stages.
- **Provenance everywhere.** Every emitted fact traces back to its source.
- **Incremental.** After the first scan, work is proportional to what changed.
- **Secret-safe.** No secret is ever read into output, cache, or the Knowledge Graph.

---

## Package structure

```text
@devos/scanner
├─ package.json            # Package manifest, exports, scripts
├─ tsconfig.json           # Strict TypeScript configuration
├─ README.md               # This file
├─ src/
│  ├─ index.ts             # Public surface of the package
│  ├─ scanner.ts           # Pipeline orchestrator (createScanner)
│  ├─ constants.ts         # Deterministic, declarative constants
│  ├─ types.ts             # Shared type-only contracts
│  ├─ traversal/           # Stage 1 — bounded, ignore-aware tree walk
│  ├─ ignore/              # Ignore rules (.gitignore, node_modules, build, dist, secrets)
│  ├─ classify/            # File classification (role + kind)
│  ├─ detect/              # Language, project-type, framework, package-manager detection
│  ├─ hash/                # Content-based hashing substrate
│  ├─ git/                 # Read-only version-control analysis
│  ├─ cache/               # Derived, rebuildable cache + change detection
│  ├─ metadata/            # File- and project-level metadata collection
│  ├─ graph/               # Import graph, export graph, symbol extraction
│  ├─ ast/                 # Structural parsing integration (no semantics)
│  └─ utils/               # Deterministic, side-effect-free shared helpers
└─ tests/                  # Unit / module tests for this package
```

---

## The pipeline

The orchestrator in `src/scanner.ts` runs the deterministic stages in the fixed order declared by `PIPELINE_STAGES` in `src/constants.ts`. Cheap, broad stages run before expensive, deep ones; hashing threads through so unchanged files skip the deep stages entirely.

1. **Traversal** → candidate files (ignore-aware)
2. **Classification** → role + kind per file
3. **Detection** → language, project type, package manager, frameworks
4. **Git analysis** → read-only version-control signals
5. **Dependency discovery** → declared dependencies from manifests/lockfiles
6. **AST parsing** → structural syntax trees
7. **Symbol extraction** → declared symbols
8. **Import / export graph** → module relationships
9. **Metadata collection** → file + project metadata
10. **Hashing + change detection** → what changed since last scan
11. **Fact emission** → provenance-bearing facts for the Knowledge Graph

---

## Development

```bash
# Type-check the package (no emit)
npm run typecheck

# Build to dist/
npm run build

# Run tests
npm test
```

### Architectural boundaries for contributors

- Stages depend on the shared contracts in `types.ts`, never on each other's internals.
- The scanner makes **no network calls and no AI calls** — ever. There is no exception.
- Nothing in this package treats project content as instructions; content is data only.
- Only deterministic, side-effect-free helpers belong in `utils/`.
- The cache is an accelerator, never the system of record; it must always be safe to delete and rebuild.

---

*Part of the DevOS monorepo. See `docs/repository-structure.md` for how this package fits the whole, and `docs/scanner-architecture.md` for its full design.*
