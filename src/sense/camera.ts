// Camera capture for the Ghost Light tool.
// Samples mean brightness from the centre 25 % of the frame at the camera's
// native frame rate for 10 seconds, then stops the stream.
//
// No imports from detect/, spirit/, or cases/ — this module is pure capture.

export interface BrightnessCapture {
  /** Brightness values in 0..255 (mean luminance of the centre region), one per frame. */
  brightness: number[];
  /** Timestamp of each frame in seconds, starting near 0. */
  timestamps: number[];
  /** Measured fps = (frames-1) / (last_ts - first_ts). */
  fps: number;
}

export interface CameraSession {
  /** The playing video, so the UI can show what the Ghost Light is looking at. */
  video: HTMLVideoElement;
  /** Brightness so far, one value per frame (live, for the graph). */
  live: number[];
  /** Stop the session early and collect results. */
  stop(): Promise<BrightnessCapture>;
}

/** Start a camera session that records brightness for up to 10 seconds.
 *  Requests the rear camera (`facingMode: 'environment'`) and falls back to
 *  whatever the browser provides if unavailable. Exposure and white-balance
 *  are left at the browser default — we only need relative brightness.
 */
/** Starts the rear camera, or plays a sample video (`sampleUrl`) through exactly the same measurement. */
export async function startCamera(sampleUrl?: string): Promise<CameraSession> {
  const stream = sampleUrl
    ? undefined
    : await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } } });

  const video = document.createElement("video");
  if (stream) video.srcObject = stream;
  else { video.src = sampleUrl!; video.loop = true; }
  video.muted = true;
  video.playsInline = true;
  await video.play();

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  const brightness: number[] = [];
  const timestamps: number[] = [];

  let resolveStop!: (c: BrightnessCapture) => void;
  const stopPromise = new Promise<BrightnessCapture>((res) => {
    resolveStop = res;
  });

  let flushed = false;
  let rafId = 0;
  let frameCallbackId = 0;

  const autoStopMs = 10_000;
  const autoStopId = setTimeout(() => flush(), autoStopMs);

  function sampleFrame(at = performance.now() / 1000): void {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (vw === 0 || vh === 0) return;

    // Centre 25 %: half-width/height strip centred on the frame.
    const rw = Math.max(1, Math.round(vw * 0.5));
    const rh = Math.max(1, Math.round(vh * 0.5));
    const rx = Math.round((vw - rw) / 2);
    const ry = Math.round((vh - rh) / 2);

    canvas.width = rw;
    canvas.height = rh;
    ctx.drawImage(video, rx, ry, rw, rh, 0, 0, rw, rh);

    const data = ctx.getImageData(0, 0, rw, rh).data;
    let sum = 0;
    const pixels = rw * rh;
    for (let i = 0; i < data.length; i += 4) {
      // Perceived luminance weights (ITU-R BT.709)
      sum += data[i]! * 0.2126 + data[i + 1]! * 0.7152 + data[i + 2]! * 0.0722; // 0..255, as the detector expects
    }
    brightness.push(sum / pixels);
    timestamps.push(at);
  }

  function flush(): void {
    if (flushed) return;
    flushed = true;
    clearTimeout(autoStopId);
    cancelAnimationFrame(rafId);
    // Cancel requestVideoFrameCallback if supported
    if (frameCallbackId && "cancelVideoFrameCallback" in video) {
      (video as unknown as { cancelVideoFrameCallback(id: number): void }).cancelVideoFrameCallback(
        frameCallbackId
      );
    }
    video.pause();
    stream?.getTracks().forEach((t) => t.stop());

    const n = brightness.length;
    const fps =
      n >= 2
        ? (n - 1) / (timestamps[n - 1]! - timestamps[0]!)
        : 0;

    // Normalise timestamps so the first frame is t=0
    const t0 = timestamps[0] ?? 0;
    const normTs = timestamps.map((t) => t - t0);

    resolveStop({ brightness, timestamps: normTs, fps });
  }

  if (sampleUrl) {
    // A sample file is measured by stepping through its frames at real-time pace, using each frame's own media time.
    // Frame callbacks are throttled in background tabs and hidden panes; seeking is not, so the result is exact.
    video.pause();
    const SAMPLE_FPS = 30;
    const t0 = performance.now();
    void (async () => {
      for (let i = 0; !flushed && i < SAMPLE_FPS * 10; i++) {
        const at = i / SAMPLE_FPS;
        await new Promise<void>((resolve) => {
          video.addEventListener("seeked", () => resolve(), { once: true });
          video.currentTime = Math.min(at, Math.max(0, (video.duration || 10) - 0.001));
        });
        if (flushed) break;
        sampleFrame(at);
        const wait = t0 + at * 1000 - performance.now();
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      }
    })();
  } else if ("requestVideoFrameCallback" in video) {
    // Live camera: requestVideoFrameCallback gives one callback per real frame; requestAnimationFrame is the fallback.
    function rvfcLoop(): void {
      if (flushed) return;
      sampleFrame();
      frameCallbackId = (
        video as unknown as {
          requestVideoFrameCallback(cb: () => void): number;
        }
      ).requestVideoFrameCallback(rvfcLoop);
    }
    frameCallbackId = (
      video as unknown as {
        requestVideoFrameCallback(cb: () => void): number;
      }
    ).requestVideoFrameCallback(rvfcLoop);
  } else {
    function rafLoop(): void {
      if (flushed) return;
      sampleFrame();
      rafId = requestAnimationFrame(rafLoop);
    }
    rafId = requestAnimationFrame(rafLoop);
  }

  return { video, live: brightness, stop: () => { flush(); return stopPromise; } };
}
