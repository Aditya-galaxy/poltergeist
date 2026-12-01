---
inclusion: always
---
# Detector development rule

Every change to `src/detect/` or `test/` must leave `npm test` green before any work in `src/ui/`,
`src/sense/`, `src/spirit/`, or `src/cases/` proceeds.

The agent hook in `.kiro/agents/test-on-detect-change.md` runs the tests automatically on every save.
If the hook is not running, run `npm test` manually and confirm 0 failures before moving on.

This rule exists because the detectors are pure functions with no browser dependency — they are the
easiest part of the codebase to verify correctly, and a silent regression there invalidates everything
built on top.
