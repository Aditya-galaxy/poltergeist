import type { CaseFile } from "../cases/index.ts";
import { KIND } from "./copy.ts";

const when = (at: number) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** Every investigation, kept on this device. Newest first. */
export function CaseFiles({ cases, onClose }: { cases: CaseFile[]; onClose: () => void }) {
  return (
    <section className="cases">
      {cases.length === 0 && <p className="empty">No cases yet. Every investigation lands here, by room.</p>}
      <ol>
        {cases.map((c) => {
          const found = c.findings.filter((f) => f.detected);
          return (
            <li key={c.id}>
              <div className="case-head"><b>{c.room}</b><span>{when(c.at)}</span></div>
              <p>{found.length ? found.map((f) => KIND[f.kind].title).join(", ") : "Quiet: nothing found"}
                <span className="case-tool">{c.tool === "evp" ? " · EVP Recorder" : " · Ghost Light"}</span></p>
              {c.reading && <p className="said">“{c.reading.summary}”</p>}
            </li>
          );
        })}
      </ol>
      <button className="primary" onClick={onClose}>Back to the hunt</button>
    </section>
  );
}
