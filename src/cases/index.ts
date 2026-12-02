import type { Finding } from "../detect/types.ts";
import type { SpiritReading } from "../spirit/validate.ts";

/** One investigation, kept on this device only. Never audio or video: just what was found and said. */
export interface CaseFile {
  id: string;
  at: number; // epoch ms
  room: string;
  tool: "evp" | "light";
  findings: Finding[];
  reading?: SpiritReading;
}

export const KEY = "poltergeist:cases";
export const MAX_CASES = 50;

/** The subset of Storage we use, so tests can pass a fake (or one that throws). */
export type Store = Pick<Storage, "getItem" | "setItem">;

const defaultStore = (): Store | undefined => {
  try { return globalThis.localStorage; } catch { return undefined; }
};

/** Newest first. A private window, blocked storage or corrupt data gives an empty list, never an error. */
export function loadCases(store: Store | undefined = defaultStore()): CaseFile[] {
  try {
    const raw = store?.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as CaseFile[]).filter((c) => c && typeof c.id === "string") : [];
  } catch {
    return [];
  }
}

/** Saves a case at the top of the list, keeping at most MAX_CASES. Returns the list as stored (or as it would be). */
export function saveCase(c: CaseFile, store: Store | undefined = defaultStore()): CaseFile[] {
  const next = [c, ...loadCases(store).filter((x) => x.id !== c.id)].slice(0, MAX_CASES);
  try { store?.setItem(KEY, JSON.stringify(next)); } catch { /* storage full or blocked: keep it for this visit */ }
  return next;
}

/** How many earlier cases in the same room found the same kind: "it came back". */
export function returns(cases: CaseFile[], room: string, kind: Finding["kind"]): number {
  const r = room.trim().toLowerCase();
  return cases.filter((c) => c.room.trim().toLowerCase() === r && c.findings.some((f) => f.kind === kind && f.detected)).length;
}
