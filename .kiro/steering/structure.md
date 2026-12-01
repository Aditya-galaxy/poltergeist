---
inclusion: always
---
# Structure

```
src/
  detect/          pure detectors and the FFT; no browser APIs
    fft.ts         radix-2 FFT, Hann window, magnitude spectrum in dB
    hum.ts         mains hum (50/60 Hz + harmonics)
    whine.ts       coil whine (steady narrow tone 8–18 kHz)
    drip.ts        repeating clicks at a steady rhythm
    flicker.ts     light flicker from a brightness series
    types.ts       Finding, FindingKind
  sense/           browser capture: microphone, camera, WAV encoding
  spirit/          Spirit Box: Gemini call, schema, fixed safety text
  cases/           Case Files in localStorage
  ui/              React components (Kit, Spectrogram, Reading, CaseFiles)
  App.tsx
test/              node --test + fast-check, one file per detector
```

## Conventions

- Plain, short names. Comments explain *why*, not what.
- Every user-facing sentence is short and concrete. No jargon in the UI ("hum from the mains", not "60 Hz fundamental
  with harmonic series") except in the expandable "evidence" line.
- A detector never imports from `sense/`, `spirit/` or `ui/`.
- Keep the UI spooky but readable: dark background, high contrast, large tap targets, no tiny grey text.
