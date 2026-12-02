// Camera capture for the Ghost Light tool.
// Samples mean brightness from the centre 25 % of the frame at the camera's
// native frame rate for 10 seconds, then stops the stream.
//
// No imports from detect/, spirit/, or cases/ — this module is pure capture.

export interface BrightnessCapture {
  /** Brightness values in [0, 1], one per frame. */
  brightness: number[];
  /** Timestamp of each frame in seconds, starting near 0. */
  timestamps: number[];
  /** Measured fps = (frames-1) / (last_ts - first_ts). */
  fps: number;
}

export interface CameraSession {
  /** Stop the session early and collect results. */
  stop(): Promise<BrightnessCapture>;
}

/** Start a camera session that records brightness for up to 10 seconds.
 *  Requests the rear camera (`facingMode: 'environment'`) and falls back to
 *  whatever the browser provides if unavailable. Exposure and white-balance
 *  are left at the browser default — we only need relative brightness.
 */
export async function startCamera(): Promise<CameraSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: { ideal: "environment" } },
  });

  const video = document.createElement("video");
  video.srcObject = stream;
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

  function sampleFrame(): void {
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
      sum += (data[i]! * 0.2126 + data[i + 1]! * 0.7152 + data[i + 2]! * 0.0722) / 255;
    }
    brightness.push(sum / pixels);
    timestamps.push(performance.now() / 1000);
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
    stream.getTracks().forEach((t) => t.stop());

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

  // Use requestVideoFrameCallback when available for accurate per-frame timing,
  // fall back to requestAnimationFrame.
  if ("requestVideoFrameCallback" in video) {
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

  return { stop: () => { flush(); return stopPromise; } };
}
