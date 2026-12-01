# @devos/scanner — tests

Unit and module tests for the scanner package live here, close to the code they
verify. Cross-cutting integration and end-to-end suites that span multiple
packages live in the monorepo's top-level `tests/` directory, per
`docs/testing-strategy.md`.

Tests use Node's built-in test runner:

```bash
npm test   # runs `node --test`
```

## What must eventually be verified here

Per the specification, the scanner's tests must prove, among other things:

- **Determinism** — the same project state always yields identical facts.
- **Zero tokens / no network** — the scanner makes no AI or network calls.
- **Incremental equivalence** — an incremental scan yields the same result a full
  scan would for the same final state.
- **Ignore correctness** — derived and secret-sensitive paths are never read.
- **Provenance** — every emitted fact traces to its source.
- **Fail-soft** — one bad file never aborts the scan or fabricates a fact.

The files here are placeholders (`todo`) that name these obligations; assertions
are added as each stage is implemented.
