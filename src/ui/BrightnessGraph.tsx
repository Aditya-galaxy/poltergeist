import { useEffect, useRef } from "react";

/** The Ghost Light's view: the camera feed and a live trace of how the light's brightness wavers. */
export function BrightnessGraph({ video, live }: { video: HTMLVideoElement | null; live: number[] | null }) {
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!video || !box.current) return;
    video.className = "feed";
    box.current.prepend(video);
    return () => { video.remove(); };
  }, [video]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !live) return;
    const ctx = canvas.getContext("2d")!;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = (canvas.width = canvas.clientWidth * dpr);
    const h = (canvas.height = canvas.clientHeight * dpr);
    let raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      const pts = live.slice(-150);
      if (pts.length > 1) {
        const mean = pts.reduce((a, b) => a + b, 0) / pts.length;
        const span = Math.max(0.02, ...pts.map((p) => Math.abs(p - mean))) * 1.3;
        ctx.strokeStyle = "#b6ffcf";
        ctx.lineWidth = 2 * dpr;
        ctx.shadowColor = "#5cff9d";
        ctx.shadowBlur = 8 * dpr;
        ctx.beginPath();
        pts.forEach((p, i) => {
          const x = (i / 149) * w, y = h / 2 - ((p - mean) / span) * (h / 2);
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [live]);

  return (
    <div className="lightbox" ref={box}>
      <canvas ref={ref} className="trace" role="img" aria-label="Live brightness of the light" />
    </div>
  );
}
