# Contributing to DevOS

Thanks for your interest! DevOS is a TypeScript monorepo (npm workspaces).

## Setup

```bash
git clone https://github.com/fahmymohsen777-cmd/devos.git
cd devos
npm install
npm run build
node apps/cli/dist/index.js doctor
```

## Ground rules

- **Deterministic first.** The scanner and knowledge layers must produce the
  same output for the same input — no clocks, randomness, or network in those
  paths (timestamps belong to the edges that already carry them).
- **Contracts over concretes.** Modules depend on `@devos/contracts` ports,
  never on each other's implementations.
- **No invented facts.** Every derived fact carries provenance and confidence.
  If the scanner didn't observe it, DevOS doesn't claim it.
- **Secrets never leave.** Anything compiled into a Context Pack passes the
  security boundary; tests must keep that guarantee.

## Tests

```bash
cd packages/scanner
node --import tsx/esm --test tests/*.test.ts
```

Note: two traversal tests exercise chmod-based permission errors and only
fail when the suite runs as root (root ignores file permissions).

## Pull requests

- Keep changes scoped; add tests for scanner/context behaviour.
- Run `npm run build` and the scanner suite before pushing.
- Describe *what changed and how you verified it*.
