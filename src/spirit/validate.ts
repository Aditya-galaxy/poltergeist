import type { Finding, FindingKind } from "../detect/types.ts";

export interface SpiritReading {
  summary: string;    // one sentence: what is haunting the room, or "The room is quiet."
  detail: string;     // at most two sentences: confidence and context
  nextStep: string;   // one sentence: what the person should do next
  kind: FindingKind | "none";
}

/**
 * Validates that the model's returned kind is consistent with actual detector results.
 *
 * The model is never allowed to invent or override a finding. After parsing, we check
 * that the returned kind matches a detected finding. If not, we fall back to the detected
 * finding with the highest confidence, or "none" when nothing was detected.
 */
export function validateReading(
  reading: SpiritReading,
  findings: Finding[],
): SpiritReading {
  const detectedFindings = findings.filter((f) => f.detected);

  // "none" is only valid when nothing was detected.
  if (reading.kind === "none") {
    if (detectedFindings.length === 0) return reading;
    // Model said "none" but detectors found something — use highest-confidence finding.
    return { ...reading, kind: bestKind(detectedFindings) };
  }

  // Any other kind must correspond to a finding that actually detected something.
  const matchesDetected = detectedFindings.some((f) => f.kind === reading.kind);
  if (matchesDetected) return reading;

  // Model returned a kind not supported by the detectors — fall back.
  if (detectedFindings.length === 0) {
    return { ...reading, kind: "none" };
  }
  return { ...reading, kind: bestKind(detectedFindings) };
}

function bestKind(detectedFindings: Finding[]): FindingKind {
  return detectedFindings.reduce((best, f) =>
    f.confidence > best.confidence ? f : best,
  ).kind;
}
