/** Mortimer, the guide ghost: one short line at a time. */
export function Mortimer({ line, mood = "calm" }: { line: string; mood?: "calm" | "alert" | "thinking" }) {
  return (
    <div className={`mortimer ${mood}`}>
      <svg className="ghost" viewBox="0 0 64 72" aria-hidden="true">
        <path d="M32 4C17 4 8 15 8 30v34l7-6 6 6 6-6 5 6 5-6 6 6 6-6 7 6V30C56 15 47 4 32 4Z" />
        <ellipse className="eye" cx="24" cy="30" rx="4" ry={mood === "alert" ? 6 : 5} />
        <ellipse className="eye" cx="40" cy="30" rx="4" ry={mood === "alert" ? 6 : 5} />
        {mood === "thinking"
          ? <path className="mouth" d="M27 44h10" />
          : <path className="mouth" d={mood === "alert" ? "M28 44a4 4 0 0 1 8 0a4 4 0 0 1-8 0" : "M26 42q6 5 12 0"} />}
      </svg>
      <p className="line" aria-live="polite"><span className="who">Mortimer</span>{line}</p>
    </div>
  );
}
