# Poltergeist

**Ghost-hunting gear that finds the real things haunting your home.**

Live: **https://poltergeist-app.web.app** · Kiroween 2026 · Frankenstein category

A hum in the wall at night. A thin whine from somewhere. A drip you can't find. A light that flickers on its own.
Poltergeist takes the ghost hunter's classic kit and wires each tool to real signal processing, so the "haunting"
turns out to be a fault you can fix, and tells you who to call.

| Ghost-hunting tool | Stitched to | Finds |
|---|---|---|
| **EVP Recorder** | the raw microphone (all browser audio processing off) + an FFT and onset timing | mains hum (50/60 Hz and harmonics), charger coil whine (8–18 kHz), a dripping tap (steady clicks) |
| **Ghost Light** | the camera as a light meter + a brightness spectrum | flickering lights (2–15 Hz), and it knows a 100 Hz mains light aliases into the camera's frame rate |
| **Spirit Box** | Gemini (Firebase AI Logic), as **Mortimer**, a dry, kind ghost | explains what was found and what to do next, out loud |
| **Case Files** | this device's storage | every investigation by room, so you can see a haunting come back |

No haunting handy? The home screen has sample hauntings (a humming wall, a whining charger, a dripping tap, a quiet
room, a flickering bulb) that run through exactly the same detectors.

## Rules it never breaks

- **The detectors decide; Mortimer only explains.** Fixed, property-tested detectors decide what was found. Gemini's
  reply is checked against them (`validateReading`), so the model can never add, remove or overrule a finding.
- **Safety text is fixed, not AI.** Any electrical finding shows the same plain advice, never generated.
- **Private.** Audio and video are analysed in the browser. A clip goes to Gemini only when you tap *Ask Mortimer*.
  Nothing is stored on a server, and Case Files never keep audio or video. No analytics.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 51 tests, mostly fast-check properties
```

Or with Docker (runs the tests, then serves the build on port 3000):

```bash
docker compose up --build
```

Firebase keys are optional. Without them every detector and sample works, and Mortimer says he isn't set up. To
enable him, copy `.env.example` to `.env.local` and fill in a Firebase web app with Firebase AI Logic and App Check.

## How it was built with Kiro

The `/.kiro` folder is the build's source of truth:

- **Steering** (`.kiro/steering/`): product rules, tech, structure, and a UI voice guide (`voice-and-mischief.md`,
  loaded only for UI files).
- **Spec** (`.kiro/specs/poltergeist/`): requirements in EARS form, a design with exact detector algorithms and
  correctness properties, and a 30-step task list. The first draft was reviewed and revised; both are in git history.
- **Hooks** (`.kiro/hooks/`): run the property tests on every detector save, type-check every source save, and guard
  the fixed safety text.
- **Kiro CLI**, headless (`scripts/kiro-run.sh`), built the spec, hooks, all four detectors with their property tests,
  and microphone and camera capture.

The full story, including where Kiro surprised us and which parts were finished without Kiro after the free plan's
monthly credits ran out, is in [KIRO-JOURNAL.md](KIRO-JOURNAL.md).

## Layout

```
src/detect   pure detectors and the FFT (no browser APIs)      test/   node --test + fast-check
src/sense    microphone, camera, sample player, WAV encoder    scripts/ sample generator, Kiro runner
src/spirit   Mortimer: Gemini call, reading validation, fixed safety text
src/cases    Case Files (localStorage)                          src/ui  React components
```

## License

MIT
