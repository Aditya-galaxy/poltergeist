// Runs the real detectors on the sample WAVs, so a sample can't ship that the kit wouldn't actually find.
// node --experimental-strip-types --no-warnings scripts/check-samples.ts
import { readFileSync } from "node:fs";
import { detectHum } from "../src/detect/hum.ts";
import { detectWhine } from "../src/detect/whine.ts";
import { detectDrip } from "../src/detect/drip.ts";

function readWav(path: string): { samples: Float32Array; sampleRate: number } {
  const b = readFileSync(path);
  const sampleRate = b.readUInt32LE(24);
  let off = 12;
  while (b.toString("ascii", off, off + 4) !== "data") off += 8 + b.readUInt32LE(off + 4);
  const n = b.readUInt32LE(off + 4) / 2;
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) samples[i] = b.readInt16LE(off + 8 + i * 2) / 32768;
  return { samples, sampleRate };
}

const expect: Record<string, string[]> = { hum: ["hum"], whine: ["whine"], drip: ["drip"], quiet: [] };
let bad = 0;
for (const [name, want] of Object.entries(expect)) {
  const { samples, sampleRate } = readWav(`public/samples/${name}.wav`);
  const found = [detectHum, detectWhine, detectDrip].map((d) => d(samples, sampleRate));
  const got = found.filter((f) => f.detected).map((f) => f.kind);
  const ok = got.length === want.length && want.every((k) => got.includes(k as never));
  if (!ok) bad++;
  console.log(`${ok ? "ok " : "BAD"} ${name.padEnd(6)} found [${got.join(", ")}]`,
    found.filter((f) => f.detected).map((f) => `${f.kind}: ${f.evidence} (${f.confidence.toFixed(2)})`).join("; "));
}
process.exit(bad ? 1 : 0);
