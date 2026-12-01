export type FindingKind = "hum" | "whine" | "drip" | "flicker";

export interface Finding {
  kind: FindingKind;
  detected: boolean;
  confidence: number; // 0..1
  evidence: string;   // human-readable numbers shown in expandable detail
}
