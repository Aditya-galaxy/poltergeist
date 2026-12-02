import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fc from "fast-check";
import type { Finding, FindingKind } from "../src/detect/types.ts";
import { validateReading, type SpiritReading } from "../src/spirit/validate.ts";
import { ELECTRICAL_SAFETY, needsSafety } from "../src/spirit/safety.ts";

const KINDS: FindingKind[] = ["hum", "whine", "drip", "flicker"];
const finding = fc.record({
  kind: fc.constantFrom(...KINDS),
  detected: fc.boolean(),
  confidence: fc.double({ min: 0, max: 1, noNaN: true }),
  evidence: fc.string(),
}) as fc.Arbitrary<Finding>;
const reading = fc.record({
  summary: fc.string(),
  detail: fc.string(),
  nextStep: fc.string(),
  kind: fc.constantFrom<FindingKind | "none">("hum", "whine", "drip", "flicker", "none"),
}) as fc.Arbitrary<SpiritReading>;

describe("validateReading: the model can never change what the detectors found", () => {
  it("returns a detected kind, or none exactly when nothing is detected", () => {
    fc.assert(fc.property(reading, fc.array(finding, { maxLength: 6 }), (r, fs) => {
      const out = validateReading(r, fs);
      const detected = fs.filter((f) => f.detected).map((f) => f.kind);
      if (detected.length === 0) assert.equal(out.kind, "none");
      else assert.ok(detected.includes(out.kind as FindingKind), `${out.kind} not in ${detected}`);
    }));
  });

  it("keeps the model's kind when it names a detected finding", () => {
    fc.assert(fc.property(reading, fc.array(finding, { minLength: 1, maxLength: 6 }), (r, fs) => {
      const pick = fs[0];
      const input = [{ ...pick, detected: true }, ...fs.slice(1)];
      const out = validateReading({ ...r, kind: pick.kind }, input);
      assert.equal(out.kind, pick.kind);
    }));
  });

  it("never changes the words, only the kind", () => {
    fc.assert(fc.property(reading, fc.array(finding, { maxLength: 6 }), (r, fs) => {
      const out = validateReading(r, fs);
      assert.equal(out.summary, r.summary);
      assert.equal(out.nextStep, r.nextStep);
    }));
  });
});

describe("safety text is fixed, not generated", () => {
  it("is the exact constant from the steering", () => {
    assert.equal(ELECTRICAL_SAFETY,
      "If you smell burning, see scorch marks, or a socket or switch feels warm, switch off at the breaker and call a licensed electrician.");
  });

  it("is needed exactly when a hum or flicker is detected", () => {
    fc.assert(fc.property(fc.array(finding, { maxLength: 6 }), (fs) => {
      const expected = fs.some((f) => f.detected && (f.kind === "hum" || f.kind === "flicker"));
      assert.equal(needsSafety(fs), expected);
    }));
  });
});
