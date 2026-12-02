import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { KEY, MAX_CASES, loadCases, returns, saveCase, type CaseFile, type Store } from "../src/cases/index.ts";

const memory = (): Store & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};
const throwing: Store = {
  getItem: () => { throw new Error("SecurityError"); },
  setItem: () => { throw new Error("QuotaExceededError"); },
};
const make = (i: number, room = "Kitchen", detected = true): CaseFile => ({
  id: `c${i}`, at: i, room, tool: "evp",
  findings: [{ kind: "hum", detected, confidence: 0.8, evidence: "50.0 Hz" }],
});

describe("Case Files", () => {
  it("saves newest first", () => {
    const s = memory();
    saveCase(make(1), s);
    saveCase(make(2), s);
    assert.deepEqual(loadCases(s).map((c) => c.id), ["c2", "c1"]);
  });

  it(`keeps at most ${MAX_CASES}`, () => {
    const s = memory();
    for (let i = 0; i < MAX_CASES + 7; i++) saveCase(make(i), s);
    const list = loadCases(s);
    assert.equal(list.length, MAX_CASES);
    assert.equal(list[0].id, `c${MAX_CASES + 6}`);
  });

  it("never throws when storage is blocked", () => {
    assert.deepEqual(loadCases(throwing), []);
    assert.equal(saveCase(make(1), throwing).length, 1);
    assert.deepEqual(loadCases(undefined), []);
  });

  it("treats corrupt data as empty", () => {
    const s = memory();
    s.data.set(KEY, "{not json");
    assert.deepEqual(loadCases(s), []);
    s.data.set(KEY, JSON.stringify({ nope: 1 }));
    assert.deepEqual(loadCases(s), []);
  });

  it("stores no audio or video", () => {
    const s = memory();
    saveCase(make(1), s);
    assert.doesNotMatch(s.data.get(KEY)!, /audio|wav|video|samples/i);
  });

  it("counts a haunting that came back to the same room", () => {
    const list = [make(1), make(2, " kitchen "), make(3, "Hall"), make(4, "Kitchen", false)];
    assert.equal(returns(list, "Kitchen", "hum"), 2);
  });
});
