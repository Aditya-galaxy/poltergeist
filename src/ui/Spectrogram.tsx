import { useEffect, useRef } from "react";

/**
 * A live, scrolling spectrogram of what the EVP Recorder hears: time runs left to right, pitch bottom to top on a log
 * scale (40 Hz to 20 kHz), loudness as a ghostly glow. Hums show as low bright lines, whines as a thin high line,
 * drips as repeating vertical ticks.
 */
export function Spectrogram({ analyser }: { analyser: AnalyserNode | null }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (canvas.width = canvas.clientWidth * dpr);
    const h = (canvas.height = canvas.clientHeight * dpr);
    ctx.fillStyle = "#07060b";
    ctx.fillRect(0, 0, w, h);
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const nyquist = analyser.context.sampleRate / 2;
    const lo = Math.log(40), hi = Math.log(Math.min(20000, nyquist));
    // For each pixel row, which FFT bin it shows (log frequency).
    const rowBin = Array.from({ length: h }, (_, y) => {
      const f = Math.exp(hi - (y / h) * (hi - lo));
      return Math.min(bins.length - 1, Math.round((f / nyquist) * bins.length));
    });
    const col = ctx.createImageData(2 * dpr, h);
    let raf = 0;
    const draw = () => {
      analyser.getByteFrequencyData(bins);
      ctx.drawImage(canvas, -col.width, 0);
      for (let y = 0; y < h; y++) {
        const v = bins[rowBin[y]] / 255;
        // Dark violet to ghost green to near-white.
        const r = Math.round(30 + 200 * v * v), g = Math.round(10 + 245 * v), b = Math.round(40 + 140 * v);
        for (let x = 0; x < col.width; x++) {
          const i = (y * col.width + x) * 4;
          col.data[i] = r; col.data[i + 1] = g; col.data[i + 2] = b; col.data[i + 3] = 255;
        }
      }
      ctx.putImageData(col, w - col.width, 0);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [analyser]);

  return (
    <figure className="scope">
      <canvas ref={ref} role="img" aria-label="Live spectrogram of what the microphone hears" />
      <figcaption>
        {[[20000, "20 kHz"], [5000, "5 kHz"], [1000, "1 kHz"], [200, "200 Hz"], [50, "50 Hz"]].map(([f, label]) => (
          // Same log scale as the drawing: 40 Hz at the bottom, 20 kHz at the top.
          <span key={label} style={{ top: `${(Math.log(20000 / Number(f)) / Math.log(20000 / 40)) * 100}%` }}>{label}</span>
        ))}
      </figcaption>
    </figure>
  );
}
