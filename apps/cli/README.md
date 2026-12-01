# @devos/cli

The DevOS command-line interface — the deployable surface of DevOS Version 1.

The CLI is a thin **composition root**: it captures developer intent, drives the
deterministic [`@devos/scanner`](../../devos-scanner/scanner) engine, and
presents the results. It holds no domain, knowledge, memory, or security logic
of its own.

## Commands

| Command | Description |
| --- | --- |
| `devos scan <path>` | Scan a project and print a deterministic snapshot of its facts. |
| `devos analyze <path>` | Scan and print an in-depth analytical report (composition, graphs, dependencies, performance, diagnostics). |
| `devos doctor` | Run environment health checks and report readiness. |
| `devos version` | Print CLI, engine, and runtime versions. |
| `devos help [command]` | Show help for the CLI or a specific command. |

## Global flags

| Flag | Effect |
| --- | --- |
| `--json` | Emit structured JSON on stdout (per command). |
| `--no-color` | Disable colored output (also honors `NO_COLOR`). |
| `-q, --quiet` | Only print errors. |
| `--verbose` | Print verbose diagnostic output. |
| `-v, --version` | Print the DevOS version. |

`scan` and `analyze` additionally accept `--incremental`, `--ignore <glob...>`,
`--max-depth <n>`, and `--cache-dir <dir>`.

## Example

```console
$ devos scan .
╭──────────────────────────────────────────╮
│ DevOS · my-app                            │
├──────────────────────────────────────────┤
│ Project              my-app               │
│ Files Scanned        128                  │
│ Languages            TypeScript, JSON     │
│ Frameworks           React                │
│ Package Manager      pnpm                  │
│ Workspace Type       application          │
│ Scan Duration        342ms                │
│ Project Fingerprint  9f2c…                 │
╰──────────────────────────────────────────╯
```

## Design

- **Clean composition** — commands live in `src/commands/*`, presentation and
  infrastructure helpers in `src/utils/*`, and the entry point wires them
  together in `src/index.ts`.
- **Diagnostics on stderr, results on stdout** — so `--json` and Unix pipelines
  stay clean.
- **Predictable exit codes** — `0` success, `1` error, `2` invalid usage,
  `130` cancelled.
- **Open/Closed** — a new command is a new file plus one line in the registry.

## Development

```bash
# Run from source (no build step)
npm run dev -- scan .

# Type-check and build
npm run typecheck
npm run build

# Run the compiled binary
npm start -- scan .
```

The CLI depends on `@devos/scanner` as a workspace package and never modifies
it.
