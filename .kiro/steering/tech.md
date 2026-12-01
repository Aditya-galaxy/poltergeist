---
inclusion: always
---
# Tech

- **App:** Vite + React 19 + TypeScript (strict). A single-page web app that works in a phone browser (Android Chrome,
  iOS Safari) and on desktop. No backend of our own.
- **Audio:** `getUserMedia` with `echoCancellation`, `noiseSuppression` and `autoGainControl` all **off**, so the raw
  spectrum survives. Web Audio `AnalyserNode` for the live spectrogram; the detectors run on the recorded PCM
  (Float32Array + sample rate), not on the analyser, so they can be tested offline.
- **Camera:** `getUserMedia({ video })`, sample mean brightness of a centre region from a canvas at the camera frame
  rate (requestVideoFrameCallback where available).
- **Detectors:** pure functions in `src/detect/`, no DOM, no Web Audio. Input: samples and sample rate (or a brightness
  series and its timestamps). Output: a typed `Finding` with `kind`, `confidence` (0..1), `evidence` (numbers a person
  can check, e.g. "50.0 Hz, 18 dB above the floor; harmonics at 100 and 150 Hz") and `detected: boolean`.
  Use a real FFT (radix-2, Hann window), not the analyser's byte data.
- **Spirit Box:** Gemini through Firebase AI Logic (`firebase/ai`, `AgentPlatformBackend("global")`), model
  `gemini-3.5-flash` falling back to `gemini-3.5-flash-lite` on HTTP 429. Send the 16 kHz mono WAV of the clip plus
  the detector findings; ask for JSON via `responseSchema`. App Check with reCAPTCHA Enterprise in production and the
  debug provider only in development. If Firebase keys are missing, the kit still works and the Spirit Box says it
  is not set up.
- **Voice:** the browser's `speechSynthesis` (low pitch, slow rate) with a timeout fallback.
- **Storage:** `localStorage` for Case Files, wrapped in try/catch.
- **Tests:** Node's built-in test runner (`node --test`) plus `fast-check` property-based tests for every detector:
  synthesised signals (pure tones, harmonics, noise, click trains, brightness waves) must be found, and pure noise or
  silence must not be. Run with `npm test`.
- **Hosting:** Firebase Hosting (project `talkthrough-hybrid`), with `Permissions-Policy: microphone=(self),
  camera=(self)`. A `docker-compose.yml` serves the built app with nginx on port 3000 for anyone who wants to run it.
- **Secrets:** the Firebase web config is public by design and comes from `.env.local` (git-ignored). Never commit a
  debug token.
