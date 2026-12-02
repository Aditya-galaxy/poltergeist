# Tasks: Poltergeist

Build order: pure detectors and their tests first (no browser needed), then capture, then Spirit Box, then UI, then Case Files, then hosting.

---

## Day 1 — Detectors and tests

- [x] **1. Scaffold the project**
  Set up Vite + React 19 + TypeScript strict, install `fast-check`, configure `node --test` in `package.json`,
  create the directory skeleton (`src/detect/`, `src/sense/`, `src/spirit/`, `src/cases/`, `src/ui/`, `test/`).
  _Requirements: 10.1_

- [x] **2. Define shared types**
  Write `src/detect/types.ts`: `FindingKind` union and `Finding` interface.
  _Requirements: 2.1, 3.1, 4.1, 5.3_

- [x] **3. Implement the FFT**
  Write `src/detect/fft.ts`: radix-2 Cooley-Tukey FFT, Hann window, magnitude in dB. Export `magnitudeSpectrum`.
  _Requirements: 2.1, 3.1, 5.3_

- [x] **4. Write test helpers**
  Write `test/helpers.ts`: `sineTone`, `harmonics`, `whiteNoise`, `pinkNoise`, `clickTrain`, `brightnessWave`
  synthesisers.
  _Requirements: (supports all detector tests)_

- [x] **5. Implement the hum detector**
  Write `src/detect/hum.ts`: local floor (median of 30–400 Hz bins), Path A (fundamental ≥ 15 dB + one harmonic
  ≥ 10 dB) and Path B (two harmonics each ≥ 12 dB, phone roll-off case), single-winner selection between 50 and
  60 Hz, confidence formula, evidence string.
  _Requirements: 2.1_

- [x] **6. Property tests for hum**
  Write `test/hum.test.ts`: all nine properties from design §8.1, including roll-off path, single-frequency
  rule, and pink/brown noise rejection.
  _Requirements: 2.1_

- [x] **7. Implement the whine detector**
  Write `src/detect/whine.ts`: upper bound `min(18000, sampleRate/2 − 1000)` Hz, local floor, peak ≥ 20 dB
  above floor, bandwidth ≤ 500 Hz, confidence formula, evidence string.
  _Requirements: 3.1_

- [x] **8. Property tests for whine**
  Write `test/whine.test.ts`: all nine properties from design §8.2, including 44100 Hz and 48000 Hz sample
  rate cases and 12 kHz fixed-tone cases.
  _Requirements: 3.1_

- [x] **9. Implement the drip detector**
  Write `src/detect/drip.ts`: 10 ms RMS frames, threshold at median × 3.16 (10 dB), 100 ms lockout
  peak-picking, require ≥ 4 clicks, median interval 0.3–4.0 s, jitter ≤ 15 %, confidence formula,
  evidence string.
  _Requirements: 4.1_

- [x] **10. Property tests for drip**
  Write `test/drip.test.ts`: all eight properties from design §8.3, using the updated 0.3–4.0 s range and
  ≥ 4 click minimum.
  _Requirements: 4.1_

- [x] **11. Implement the flicker detector**
  Write `src/detect/flicker.ts`: darkness guard, detrend, 100 Hz resample, FFT, search capped at
  `min(15, fps/2 − 1)` Hz, amplitude ≥ 5 %, mains alias check (100/120 Hz at measured fps, halve confidence
  if within 0.5 Hz), evidence string.
  _Requirements: 5.3_

- [x] **12. Property tests for flicker**
  Write `test/flicker.test.ts`: all nine properties from design §8.4, including fps-limited band edge,
  above-band rejection at fps=120, and the mains alias property.
  _Requirements: 5.3_

- [x] **13. Verify all detector tests pass**
  Run `npm test`. All properties must pass with 0 failures before proceeding.
  _Requirements: 2.1, 3.1, 4.1, 5.3_

- [x] **14. Add Kiro hooks for automatic test runs and type-checking**
  Created three hook files in `.kiro/hooks/` using the v1 schema:
  - `.kiro/hooks/test-detectors.json`: PostFileSave on `src/detect/` or `test/` → runs `npm test --silent`.
  - `.kiro/hooks/typecheck.json`: PostFileSave on `src/**/*.ts(x)` → runs `npx tsc -b --pretty false`.
  - `.kiro/hooks/safety-text-guard.json`: PostFileSave on `src/spirit/` → agent prompt enforcing the fixed `ELECTRICAL_SAFETY` constant.
  Deleted the invalid `.kiro/agents/test-on-detect-change.md`.
  _Requirements: 2.1, 3.1, 4.1, 5.3_

---

## Day 1 (continued) — Capture and WAV encoding

- [x] **15. Implement microphone capture**
  Write `src/sense/mic.ts`: `getUserMedia` with all processing disabled, collect PCM into `Float32Array`,
  expose `AnalyserNode`, record for 15 seconds, return `AudioCapture` on stop.
  _Requirements: 1.1_

- [x] **16. Implement camera capture**
  Write `src/sense/camera.ts`: `getUserMedia({ video })`, `requestVideoFrameCallback` with
  `requestAnimationFrame` fallback, canvas brightness sampling of centre 25 % region, compute measured `fps`,
  return `BrightnessCapture` (brightness, timestamps, fps).
  _Requirements: 5.1_

- [x] **17. Implement WAV encoder**
  Write `src/sense/wav.ts`: downsample to 16 kHz mono, write PCM WAV header, return `Uint8Array`.
  _Requirements: 6.1_

---

## Day 2 — Spirit Box, UI, Case Files, hosting

- [x] **18. Implement Spirit Box** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/spirit/index.ts`: Firebase AI Logic init, `consult(wav, findings)`, prompt from design §4,
  `responseSchema`, `gemini-3.5-flash` with `gemini-3.5-flash-lite` fallback on HTTP 429, missing-config
  guard, `ELECTRICAL_SAFETY` constant exported from this module.
  _Requirements: 6.1, 6.2, 6.3, 6.4, 7.1_

- [x] **19. Implement Case Files storage** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/cases/index.ts`: `saveCase`, `loadCases`, `deleteCase` with `try/catch`, serialised under
  `"poltergeist:cases"` in `localStorage`.
  _Requirements: 8.1, 8.2, 8.3_

- [x] **20. Build the Spectrogram component** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/ui/Spectrogram.tsx`: canvas fed from `AnalyserNode` via `requestAnimationFrame`, green-on-black,
  frequency axis labelled, ≥ 10 fps.
  _Requirements: 1.1_

- [x] **21. Build the BrightnessGraph component** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/ui/BrightnessGraph.tsx`: canvas line graph of live brightness series, updated each frame.
  _Requirements: 5.1_

- [x] **22. Build the FindingCard component** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/ui/FindingCard.tsx`: detected / not-detected states, expandable evidence line,
  `ELECTRICAL_SAFETY` text for `kind: "hum"` or `kind: "flicker"` when `detected: true`.
  _Requirements: 2.2, 5.4, 7.1_

- [x] **23. Build the Reading component** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/ui/Reading.tsx`: "Consult" button, loading state, `SpiritReading` text, `speechSynthesis` at
  pitch < 1.0 and rate < 0.8, 3 s timeout fallback to text-only display.
  _Requirements: 6.1, 6.2, 6.3_

- [x] **24. Build the Kit component** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/ui/Kit.tsx`: EVP Recorder section (Record button, 15 s countdown, Spectrogram, FindingCards) and
  Ghost Light section (Watch button, BrightnessGraph, FindingCard); room name input; orchestrate
  capture → detect → save → Reading flow; inline permission error messages.
  _Requirements: 1.1, 1.2, 5.1, 5.2, 8.1_

- [x] **25. Build the CaseFiles component** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/ui/CaseFiles.tsx`: load from storage, group by room, sort newest-first, tap-to-expand detail
  view, delete with confirmation, empty-state message.
  _Requirements: 8.2, 8.3_

- [x] **26. Wire App.tsx** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `src/App.tsx`: tab navigation between Kit and Case Files, Firebase app initialisation, pass app
  instance to Spirit Box module.
  _Requirements: 1.1, 5.1, 6.3_

- [x] **27. Configure Firebase Hosting** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `firebase.json` with `Permissions-Policy` header and SPA rewrite rule. Write `.firebaserc` with
  project `talkthrough-hybrid`.
  _Requirements: 10.1_

- [x] **28. Add Docker support** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `docker-compose.yml` and nginx config serving `dist/` on port 3000 with `Permissions-Policy` and
  a `Content-Security-Policy` permitting Firebase and Google APIs.
  _Requirements: 10.2_

- [x] **29. Environment and secrets setup** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Write `.env.local.example` listing all required Firebase keys and reCAPTCHA site key. Add `.env.local` to
  `.gitignore`. Document setup in `README.md`.
  _Requirements: 6.3, 9.1_

- [x] **30. End-to-end smoke test** _(finished without Kiro after the monthly credit limit; see KIRO-JOURNAL.md)_
  Run `npm run dev`, perform one EVP and one Ghost Light session, confirm findings appear, Spirit Box
  responds, and Case Files saves and displays the investigation.
  _Requirements: 1.1, 2.1, 3.1, 4.1, 5.1, 5.3, 6.1, 8.1_
