# Design: Poltergeist

## 1. Architecture overview

Poltergeist is a single-page web application with no backend. All signal processing runs in the browser. The
Gemini call is the only network request, and it is optional and user-initiated.

```
┌─────────────────────────────────────────────────────────┐
│  Browser                                                │
│                                                         │
│  ┌──────────┐   PCM / brightness   ┌────────────────┐  │
│  │  sense/  │ ───────────────────► │   detect/      │  │
│  │  mic     │                      │  hum  whine    │  │
│  │  camera  │                      │  drip flicker  │  │
│  │  wav enc │                      └───────┬────────┘  │
│  └──────────┘                              │ Finding[]  │
│                                            ▼            │
│  ┌──────────┐   WAV + Finding[]   ┌────────────────┐  │
│  │  spirit/ │ ◄───────────────── │   ui/          │  │
│  │  Gemini  │                     │  Kit           │  │
│  │  safety  │ ──► SpiritReading   │  Spectrogram   │  │
│  │  voice   │                     │  Reading       │  │
│  └──────────┘                     │  CaseFiles     │  │
│                                   └───────┬────────┘  │
│  ┌──────────┐                             │            │
│  │  cases/  │ ◄───────────────────────────┘            │
│  │  local   │   CaseFile (save / load / delete)        │
│  │  storage │                                          │
│  └──────────┘                                          │
└─────────────────────────────────────────────────────────┘
```

Data flows in one direction: `sense/` captures raw data, `detect/` analyses it, `ui/` renders results,
`spirit/` optionally enriches them, and `cases/` persists them. No module in `detect/` imports from any
other layer.

---

## 2. Module interfaces

### 2.1 `src/detect/types.ts`

```ts
export type FindingKind = "hum" | "whine" | "drip" | "flicker";

export interface Finding {
  kind: FindingKind;
  detected: boolean;
  confidence: number;      // 0..1
  evidence: string;        // human-readable numbers, shown in expandable detail
}
```

### 2.2 `src/detect/fft.ts`

```ts
// Returns magnitude spectrum in dB (length N/2), Hann-windowed, radix-2 FFT.
export function magnitudeSpectrum(samples: Float32Array, sampleRate: number): {
  magnitudes: Float32Array;  // dB values, length N/2 where N = next power of two ≤ 65536
  binHz: number;             // Hz per bin = sampleRate / N
}
```

Pads or truncates `samples` to the next power of two ≤ 65536. Applies a Hann window before the FFT.
Returns magnitude in dB: `20 * log10(|X[k]| / N)` where N is the FFT size.

### 2.3 `src/detect/hum.ts`

```ts
export function detectHum(samples: Float32Array, sampleRate: number): Finding
```

### 2.4 `src/detect/whine.ts`

```ts
export function detectWhine(samples: Float32Array, sampleRate: number): Finding
```

### 2.5 `src/detect/drip.ts`

```ts
export function detectDrip(samples: Float32Array, sampleRate: number): Finding
```

### 2.6 `src/detect/flicker.ts`

```ts
// brightness[i]: mean pixel value 0..255 of the centre region at timestamps[i] seconds
export function detectFlicker(brightness: Float32Array, timestamps: Float32Array): Finding
```

### 2.7 `src/sense/mic.ts`

```ts
export async function startRecording(): Promise<RecordingSession>

interface RecordingSession {
  analyser: AnalyserNode;       // for the live spectrogram
  stop(): Promise<AudioCapture>;
}

interface AudioCapture {
  samples: Float32Array;        // raw PCM, native sample rate
  sampleRate: number;
}
```

`getUserMedia` constraints: `{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }`.

### 2.8 `src/sense/camera.ts`

```ts
export async function startWatch(): Promise<WatchSession>

interface WatchSession {
  stop(): BrightnessCapture;
}

interface BrightnessCapture {
  brightness: Float32Array;
  timestamps: Float32Array;    // seconds since session start
}
```

Uses `requestVideoFrameCallback` where available, falling back to `requestAnimationFrame`. Mean brightness
formula per pixel: `R*0.299 + G*0.587 + B*0.114`. Samples the centre 25 % of the frame by area.

### 2.9 `src/sense/wav.ts`

```ts
// Encodes PCM as 16 kHz mono WAV, downsampling from sampleRate if needed.
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array
```

### 2.10 `src/spirit/index.ts`

```ts
export async function consult(wav: Uint8Array, findings: Finding[]): Promise<SpiritReading>

export interface SpiritReading {
  summary: string;      // one sentence: what is haunting the room, or "The room is quiet."
  detail: string;       // two to four sentences: confidence level and next steps
  kind: FindingKind | "none";
}
```

Returns `{ summary: "Spirit Box is not set up.", detail: "", kind: "none" }` when Firebase is not
configured. On HTTP 429, retries once with `gemini-3.5-flash-lite`.

### 2.11 `src/cases/index.ts`

```ts
export interface CaseFile {
  id: string;             // crypto.randomUUID()
  room: string;
  timestamp: string;      // ISO 8601, UTC
  findings: Finding[];
  graphDataUrl: string;   // PNG data URL of spectrogram or brightness graph
  reading?: SpiritReading;
}

export function saveCase(c: CaseFile): void
export function loadCases(): CaseFile[]
export function deleteCase(id: string): void
```

All three functions wrap `localStorage` in `try/catch`. `saveCase` serialises with `JSON.stringify` under
the key `"poltergeist:cases"`. `loadCases` returns `[]` on any parse error.

---

## 3. Detector algorithms

### 3.1 Mains hum

**Input:** `samples: Float32Array`, `sampleRate: number`

1. Compute `magnitudeSpectrum(samples, sampleRate)` → `{ magnitudes, binHz }`.
2. `floor_dB` = median of all values in `magnitudes`.
3. For each candidate fundamental `f0` in `[50, 60]` Hz:
   a. `k0 = round(f0 / binHz)`.
   b. `peak0 = max(magnitudes[k0-1], magnitudes[k0], magnitudes[k0+1])`.
   c. If `peak0 - floor_dB < 15`, skip this candidate.
   d. Harmonic list: `[2*f0, 3*f0]`. For each, find peak within ±2 bins. Count how many are ≥ `floor_dB + 10`.
   e. If at least one harmonic passes, record this candidate with
      `score = clamp((peak0 - floor_dB) / 30 + confirmedHarmonics / 2, 0, 1)`.
4. If any candidate passed step 3e, return `detected: true` with the highest-scoring candidate.
   `confidence = score`. `evidence = "${f0} Hz, ${(peak0-floor_dB).toFixed(1)} dB above floor; harmonics at ${list}"`.
5. Otherwise `detected: false`, `confidence: 0`, `evidence: ""`.

### 3.2 Coil whine

**Input:** `samples: Float32Array`, `sampleRate: number`

1. Compute `magnitudeSpectrum`. Restrict to bins for 8 kHz – 18 kHz.
2. `peakBin` = index of maximum in that range. `peakDb = magnitudes[peakBin]`.
3. `localFloor` = median of the 8–18 kHz sub-array.
4. If `peakDb - localFloor < 20`, return `detected: false`.
5. Walk left and right from `peakBin` until magnitude drops below `peakDb - 6`.
   `bandwidth = (rightBin - leftBin) * binHz`.
6. If `bandwidth > 500`, return `detected: false`.
7. `confidence = clamp((peakDb - localFloor - 20) / 20 + (1 - bandwidth/500) * 0.3, 0, 1)`.
8. `detected: true`, `evidence = "${(peakBin*binHz/1000).toFixed(2)} kHz, ${(peakDb-localFloor).toFixed(1)} dB above local floor"`.

### 3.3 Drip

**Input:** `samples: Float32Array`, `sampleRate: number`

1. Compute RMS energy in non-overlapping 10 ms frames → `rms[]`.
2. `threshold = median(rms) * 10` (10 dB above median energy in amplitude terms).
3. Walk `rms[]`; when `rms[i] > threshold` and ≥ 100 ms since the last trigger, record click time `t = i * 0.01` s.
4. If fewer than 3 clicks found, return `detected: false`.
5. `intervals d[i] = t[i+1] - t[i]`. `medianInterval = median(d)`.
6. If `medianInterval < 0.3` or `medianInterval > 10`, return `detected: false`.
7. `jitter = stddev(d) / medianInterval`. If `jitter > 0.15`, return `detected: false`.
8. `confidence = clamp((0.15 - jitter) / 0.15 * 0.7 + min(t.length, 10) / 10 * 0.3, 0, 1)`.
9. `detected: true`, `evidence = "~${medianInterval.toFixed(2)} s between drips, ${t.length} clicks found"`.

### 3.4 Flicker

**Input:** `brightness: Float32Array`, `timestamps: Float32Array`

1. `mean = average(brightness)`. If `mean < 5`, return `detected: false` (scene too dark).
2. Detrend: subtract `mean` from each sample.
3. Resample to a uniform 100 Hz grid using linear interpolation over `timestamps`.
4. Run `magnitudeSpectrum` on the resampled series (treating `sampleRate = 100`).
5. Restrict to bins for 2–15 Hz. `peakBin` = index of maximum. `peakDb = magnitudes[peakBin]`.
6. `noiseFloor` = median of the 2–15 Hz sub-array.
7. If `peakDb - noiseFloor < 6`, return `detected: false`.
8. `ampLinear = 10^(peakDb/20)`. `ampPercent = ampLinear / mean * 100`.
9. If `ampPercent < 5`, return `detected: false`.
10. `confidence = clamp((ampPercent - 5) / 20, 0, 1)`.
11. `detected: true`, `evidence = "${peakFreqHz.toFixed(1)} Hz flicker, ${ampPercent.toFixed(1)} % amplitude"`.

---

## 4. Spirit Box prompt and schema

### Prompt template

```
You are the Spirit Box for a ghost-hunting app called Poltergeist.
You will receive:
  1. An audio clip (WAV) from an EVP Recorder.
  2. JSON detector findings from fixed signal-processing algorithms.

Rules you must follow without exception:
- Base your reading ONLY on the provided findings. Do not use the audio to invent new findings.
- If all findings have detected=false, say the room is quiet. Never invent a fault.
- Do not tell anyone to open an electrical panel, touch wiring, or perform repairs themselves.
- Speak in a slow, eerie but plain voice. One sentence for the summary; two to four for detail.

Findings: {{findingsJson}}

Respond in JSON matching this schema exactly.
```

### `responseSchema` (Gemini JSON mode)

```json
{
  "type": "object",
  "properties": {
    "summary": { "type": "string" },
    "detail":  { "type": "string" },
    "kind":    { "type": "string", "enum": ["hum","whine","drip","flicker","none"] }
  },
  "required": ["summary", "detail", "kind"]
}
```

### Fixed safety constant

```ts
export const ELECTRICAL_SAFETY =
  "If you smell burning, see scorch marks, or a socket or switch feels warm, " +
  "switch off at the breaker and call a licensed electrician.";
```

Shown for `kind: "hum"` or `kind: "flicker"` with `detected: true`. Never generated by the model.

### App Check

- Production: `ReCaptchaEnterpriseProvider` with site key from `.env.local`.
- Development only: `ReCaptchaV3Provider` debug token from `.env.local`. Never committed to git.

---

## 5. Data models

### `CaseFile` (localStorage key `"poltergeist:cases"`)

```ts
{
  id: string;            // crypto.randomUUID()
  room: string;          // user-entered, max 64 chars
  timestamp: string;     // new Date().toISOString(), UTC
  findings: Finding[];
  graphDataUrl: string;  // canvas.toDataURL("image/png")
  reading?: SpiritReading;
}
```

Stored as `JSON.stringify(CaseFile[])`. `saveCase` catches `QuotaExceededError` and displays a warning.

---

## 6. UI components

| Component | Responsibility |
|-----------|----------------|
| `App.tsx` | Tab routing between Kit and Case Files; holds Firebase app instance |
| `ui/Kit.tsx` | EVP Recorder and Ghost Light sections; orchestrates capture → detect → Spirit Box flow; room name input |
| `ui/Spectrogram.tsx` | Canvas rendering of `AnalyserNode` data at ≥ 10 fps |
| `ui/BrightnessGraph.tsx` | Canvas line graph of live brightness series |
| `ui/FindingCard.tsx` | Single `Finding` display; expandable evidence; fixed safety text for electrical findings |
| `ui/Reading.tsx` | "Consult" button, loading state, `SpiritReading` text, `speechSynthesis` trigger with 3 s timeout fallback |
| `ui/CaseFiles.tsx` | Lists, groups by room, sorts newest-first, tap-to-expand, delete with confirmation |

### Visual style

- Background `#0a0a0f`, accent `#39ff14` (sickly green), body text `#e8e8e8`.
- System-ui font; monospace for evidence lines.
- All tap targets ≥ 44 × 44 px. Minimum text size 14 px.

---

## 7. Error handling

| Scenario | Behaviour |
|----------|-----------|
| `getUserMedia` denied (mic or camera) | Inline error; no crash |
| `getUserMedia` device not found | Inline error; no crash |
| Recording interrupted mid-session | Partial PCM passed to detectors; findings reported with available data |
| `localStorage` quota exceeded on save | Warning toast; app continues |
| `localStorage` corrupt on load | Returns `[]`; logs to console |
| Gemini HTTP 429 | Retry once with `gemini-3.5-flash-lite`; on second failure show error card |
| Gemini other HTTP error | Show error card with status code; no crash |
| `speechSynthesis` no audio within 3 s | Display text only; no crash |
| Firebase not configured | Spirit Box shows "not set up"; rest of kit operational |
| FFT input length 0 or 1 | Return `detected: false` for all detectors |

---

## 8. Testing strategy

Tests live in `test/`, one file per detector. Run with `node --test`. All use `fast-check`. No browser APIs
required.

### Shared helpers (`test/helpers.ts`)

```ts
sineTone(freq: number, durationSec: number, sampleRate: number): Float32Array
harmonics(fundamentalHz: number, count: number, sampleRate: number, durationSec: number): Float32Array
whiteNoise(durationSec: number, sampleRate: number): Float32Array
clickTrain(intervalSec: number, jitter: number, count: number, sampleRate: number): Float32Array
brightnessWave(freqHz: number, ampPct: number, mean: number, durationSec: number, fps: number): { brightness: Float32Array, timestamps: Float32Array }
```

### 8.1 Hum detector properties (`test/hum.test.ts`)

| Property | Generator | Assertion |
|----------|-----------|-----------|
| Detects 50 Hz tone | `fc.float(0.3,1.0)` amplitude | `detected: true` |
| Detects 60 Hz tone | `fc.float(0.3,1.0)` amplitude | `detected: true` |
| Detects 50 Hz with harmonics | 50 + 100 + 150 Hz, ≥ 15 dB above noise | `detected: true`, evidence contains `"50"` |
| Rejects white noise | `fc.float(0.01,0.5)` amplitude noise | `detected: false` |
| Rejects silence | Zero array | `detected: false` |
| Rejects out-of-band tone | `fc.integer(200,2000)` Hz | `detected: false` |
| Confidence in [0,1] | Any input | `confidence >= 0 && confidence <= 1` |

### 8.2 Whine detector properties (`test/whine.test.ts`)

| Property | Generator | Assertion |
|----------|-----------|-----------|
| Detects narrow tone 8–18 kHz | `fc.integer(8000,18000)` Hz | `detected: true` |
| Rejects white noise | Noise only | `detected: false` |
| Rejects broadband 8–18 kHz | Sum of 20 tones spanning the range | `detected: false` |
| Rejects tone below 8 kHz | `fc.integer(100,7900)` Hz | `detected: false` |
| Rejects tone above 18 kHz | `fc.integer(18100,20000)` Hz | `detected: false` |
| Confidence in [0,1] | Any input | `confidence >= 0 && confidence <= 1` |

### 8.3 Drip detector properties (`test/drip.test.ts`)

| Property | Generator | Assertion |
|----------|-----------|-----------|
| Detects regular clicks 0.3–10 s | `fc.float(0.3,10)` interval, 0 % jitter | `detected: true` |
| Detects clicks with ≤ 15 % jitter | `fc.float(0.3,10)` interval, `fc.float(0,0.14)` jitter | `detected: true` |
| Rejects jitter > 15 % | 1 s interval, `fc.float(0.2,0.5)` jitter | `detected: false` |
| Rejects interval < 0.3 s | `fc.float(0.05,0.29)` interval | `detected: false` |
| Rejects interval > 10 s | `fc.float(10.1,30)` interval | `detected: false` |
| Rejects white noise | Noise only | `detected: false` |
| Rejects fewer than 3 clicks | 1–2 clicks in 10 s | `detected: false` |
| Confidence in [0,1] | Any input | `confidence >= 0 && confidence <= 1` |

### 8.4 Flicker detector properties (`test/flicker.test.ts`)

| Property | Generator | Assertion |
|----------|-----------|-----------|
| Detects 2–15 Hz brightness wave | `fc.float(2,15)` Hz, `fc.float(5,50)` % amplitude | `detected: true` |
| Rejects below 2 Hz | `fc.float(0.1,1.9)` Hz, 20 % amplitude | `detected: false` |
| Rejects above 15 Hz | `fc.float(15.1,40)` Hz, 20 % amplitude | `detected: false` |
| Rejects amplitude < 5 % | 8 Hz, `fc.float(0.1,4.9)` % | `detected: false` |
| Rejects constant brightness | Flat array | `detected: false` |
| Rejects too-dark scene | Mean brightness < 5 | `detected: false` |
| Confidence in [0,1] | Any input | `confidence >= 0 && confidence <= 1` |

---

## 9. Build and hosting

### Firebase Hosting (`firebase.json`)

```json
{
  "hosting": {
    "public": "dist",
    "rewrites": [{ "source": "**", "destination": "/index.html" }],
    "headers": [{
      "source": "**",
      "headers": [
        { "key": "Permissions-Policy", "value": "microphone=(self), camera=(self)" }
      ]
    }]
  }
}
```

### Docker

`docker-compose.yml` runs nginx serving `dist/` on port 3000. The nginx config adds `Permissions-Policy`
and a `Content-Security-Policy` permitting `https://*.googleapis.com` and `https://*.firebaseapp.com`.
