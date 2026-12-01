# How Poltergeist was built with Kiro

A running log for the write-up. Judges asked to see the process (specs, steering, hooks), not just the result, and
"bonus points if Kiro surprised you along the way".

## Surfaces and features used

- **Kiro CLI (v3), headless:** every build step ran as `kiro-cli chat --no-interactive` with built-in tools trusted,
  resuming the same session (`-r`) between steps, so one conversation carried the whole build.
- **Steering (4 docs):** `product.md`, `tech.md`, `structure.md` always included; `voice-and-mischief.md` included
  only when Kiro touches the UI or Spirit Box (`fileMatch`). The non-negotiables live there: the detectors decide and
  the model only explains, and the electrical safety text is fixed.
- **Spec:** `requirements.md` (EARS), `design.md` (detector algorithms with exact thresholds, correctness
  properties), `tasks.md` (30 tasks, each traced to requirements). Kiro marks tasks `[x]` as it finishes them.
- **Hooks (3, `.kiro/hooks/*.json`):** run the property tests on every detector or test save; type-check every source
  save; an agent-prompt guard on `src/spirit/` that re-checks the fixed safety text after every edit.
- **Property-based testing:** fast-check properties for every detector (35+), generated from the design's
  correctness tables.
- Planned: a custom **power** packaging the detector know-how, and an **MCP** browser server for the end-to-end smoke
  test.

## The spec loop (first draft → review → revision)

The first spec (commit `e0db947`) was good but would have failed on real phones. A review pass sent back five
problems and Kiro revised all three spec files (commit `e1f4f41`):

1. **Drip:** a 10 s recording can't show a steady rhythm at a 10 s interval → 15 s recording, at least 4 clicks,
   0.3–4 s intervals.
2. **Hum:** phone microphones roll off below ~100 Hz, so the 50/60 Hz fundamental can vanish while the harmonics stay
   → detect from two harmonics alone; measure against a local low-frequency floor, not the whole spectrum.
3. **Flicker:** a 30 fps camera sees a 100 Hz mains light as a 10 Hz "flicker" (aliasing) → compute the alias for
   the measured frame rate and report it as "may be normal mains ripple" at half confidence.
4. **Whine:** 44.1 vs 48 kHz phones → cap the search at the Nyquist limit.
5. **Hooks** added to the spec as their own task.

## Where Kiro surprised us

- **Its first hook wasn't a hook.** Asked for an agent hook, Kiro wrote a readable Markdown description in
  `.kiro/agents/`. Kiro's docs define hooks as `.kiro/hooks/*.json` (v1 schema, `PostFileSave` trigger, command or
  agent action); a second pass replaced it with three real hooks.
- **Property tests caught a flaw in a test, not the code.** The drip "≤ 15% jitter" property failed at a 3.84 s
  interval: with only 4 clicks (3 intervals), uniform ±14% jitter can measure above 15% by chance. The fix was to
  measure the jitter the generator actually produced (`fc.pre`), which made the property true by construction.
- **Property tests caught a units bug.** Another drip test assumed uniform ±20% jitter means 20%, but the spec
  measures standard deviation ÷ median, so ±20% uniform is only ~11.5%.
- **fast-check v3 rejects non-32-bit float bounds** (`fc.float({ min: 0.3 })` throws); every bound became
  `Math.fround(...)` with `noNaN: true`.
- **Flicker reported a peak outside its own band** (a 1.69 Hz wave came out as "1.0 Hz flicker"), and the mains
  alias landed at 5.1 Hz instead of 10 Hz. Both were real detector bugs the properties found before any UI existed.
- **Long headless runs get throttled.** A small wrapper resumes the same Kiro session after a pause, so a throttle
  costs a minute, not the context.

## Progress

| Step | Commit |
|---|---|
| Steering + first spec | `e0db947` |
| Spec revised after review | `e1f4f41` |
| Scaffold, hooks, detectors (21/35 green) | `67f1f31` |
| Detector fixes (31/35) | next |
| Detectors 34/35, mischief steering | next |
