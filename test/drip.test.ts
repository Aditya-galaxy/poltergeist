import { describe, it } from "node:test";
import assert from "node:assert/strict";
import * as fc from "fast-check";
import { detectDrip } from "../src/detect/drip.ts";
import { clickTrain, whiteNoise } from "./helpers.ts";

const SR = 44100;

describe("detectDrip", () => {
  it("detects regular clicks 0.3–4 s interval at 0% jitter", () => {
    fc.assert(
      fc.property(fc.float({ min: 0.3, max: 4.0 }), (interval) => {
        // Use enough clicks that they fit in a reasonable buffer
        const count = Math.max(5, Math.ceil(15 / interval));
        const sig = clickTrain(interval, 0, count, SR);
        const result = detectDrip(sig, SR);
        assert.ok(
          result.detected,
          `expected detected=true for interval=${interval.toFixed(2)} s, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 30 },
    );
  });

  it("detects clicks with ≤ 15% jitter", () => {
    fc.assert(
      fc.property(
        fc.float({ min: 0.3, max: 4.0 }),
        fc.float({ min: 0, max: 0.14 }),
        (interval, jitter) => {
          const count = Math.max(5, Math.ceil(15 / interval));
          const sig = clickTrain(interval, jitter, count, SR);
          const result = detectDrip(sig, SR);
          assert.ok(
            result.detected,
            `expected detected=true for interval=${interval.toFixed(2)}, jitter=${jitter.toFixed(3)}, evidence: ${result.evidence}`,
          );
          return true;
        },
      ),
      { numRuns: 30 },
    );
  });

  it("rejects jitter > 15%", () => {
    fc.assert(
      fc.property(fc.float({ min: 0.2, max: 0.5 }), (jitter) => {
        // Use a 1 s interval so we have room for high jitter
        const sig = clickTrain(1.0, jitter, 8, SR);
        const result = detectDrip(sig, SR);
        assert.ok(
          !result.detected,
          `expected detected=false for jitter=${jitter.toFixed(3)}, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects interval < 0.3 s", () => {
    fc.assert(
      fc.property(fc.float({ min: 0.05, max: 0.29 }), (interval) => {
        const sig = clickTrain(interval, 0, 20, SR);
        const result = detectDrip(sig, SR);
        assert.ok(
          !result.detected,
          `expected detected=false for interval=${interval.toFixed(3)} s, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects interval > 4 s", () => {
    fc.assert(
      fc.property(fc.float({ min: 4.1, max: 10 }), (interval) => {
        // Can only fit a few clicks in a reasonable buffer; use 6
        const sig = clickTrain(interval, 0, 6, SR);
        const result = detectDrip(sig, SR);
        assert.ok(
          !result.detected,
          `expected detected=false for interval=${interval.toFixed(2)} s, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects white noise", () => {
    fc.assert(
      fc.property(fc.float({ min: 0.01, max: 0.5 }), (amp) => {
        const sig = whiteNoise(15, SR, amp);
        const result = detectDrip(sig, SR);
        assert.ok(
          !result.detected,
          `expected detected=false for white noise, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("rejects fewer than 4 clicks", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 3 }), (count) => {
        const sig = clickTrain(1.0, 0, count, SR);
        const result = detectDrip(sig, SR);
        assert.ok(
          !result.detected,
          `expected detected=false for ${count} clicks, evidence: ${result.evidence}`,
        );
        return true;
      }),
      { numRuns: 20 },
    );
  });

  it("confidence is always in [0, 1]", () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constant(new Float32Array(SR * 15)),
          fc.float({ min: 0.3, max: 4.0 }).map((i) =>
            clickTrain(i, 0, 6, SR),
          ),
          fc.float({ min: 0.01, max: 0.5 }).map((a) => whiteNoise(15, SR, a)),
        ),
        (sig) => {
          const result = detectDrip(sig, SR);
          assert.ok(
            result.confidence >= 0 && result.confidence <= 1,
            `confidence out of range: ${result.confidence}`,
          );
          return true;
        },
      ),
      { numRuns: 50 },
    );
  });
});
