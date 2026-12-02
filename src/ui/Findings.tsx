import type { Finding } from "../detect/types.ts";
import { ELECTRICAL_SAFETY, needsSafety } from "../spirit/safety.ts";
import { KIND } from "./copy.ts";

const sure = (c: number) => (c >= 0.75 ? "Strong" : c >= 0.45 ? "Clear" : "Faint");

/** What the detectors found. Plain and exact: the theme frames it, it never blurs it. */
export function Findings({ findings, returns }: { findings: Finding[]; returns: (f: Finding) => number }) {
  const found = findings.filter((f) => f.detected).sort((a, b) => b.confidence - a.confidence);
  return (
    <section className="findings">
      {found.map((f) => {
        const k = KIND[f.kind];
        const back = returns(f);
        const ripple = /mains ripple/i.test(f.evidence);
        return (
          <article key={f.kind} className={`finding ${f.kind}`}>
            <header>
              <span className="spirit">{k.spirit}</span>
              <h3>{k.title}</h3>
              <span className={`sure ${sure(f.confidence).toLowerCase()}`}>{ripple ? "Probably harmless" : sure(f.confidence)}</span>
            </header>
            <p>{ripple ? "The camera sees the normal fast flicker of mains lighting. Watch it with your own eyes: if you can't see it flicker, it's fine." : k.meaning}</p>
            <p className="who"><b>Who to call:</b> {k.who}</p>
            {back > 0 && <p className="back">It came back: found in this room {back} time{back > 1 ? "s" : ""} before.</p>}
            <details><summary>Evidence</summary><p className="evidence">{f.evidence}</p></details>
          </article>
        );
      })}
      {needsSafety(findings) && (
        <aside className="safety" role="note">
          <strong>Safety first</strong>
          <p>{ELECTRICAL_SAFETY}</p>
        </aside>
      )}
    </section>
  );
}
