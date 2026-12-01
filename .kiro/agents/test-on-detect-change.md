# Agent hook: run tests on detector change

## Trigger

Run this hook whenever any file matching `src/detect/**` or `test/**` is saved.

## Action

```
npm test
```

If the exit code is non-zero, surface the failure output and block further file writes to `src/ui/`,
`src/sense/`, `src/spirit/`, and `src/cases/` until `npm test` passes.

## Why

The detectors are pure functions with no browser dependency. A regression there silently invalidates
everything built on top. Catching it immediately — before UI or capture code is written — keeps the
feedback loop short.
