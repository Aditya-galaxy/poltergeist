// Plays a sample haunting through the same path as the microphone: a live AnalyserNode for the spectrogram, then the
// full PCM buffer for the detectors. Lets anyone try the kit without a humming fridge nearby.
import type { AudioCapture, RecordingSession } from "./mic.ts";

export async function playSample(url: string): Promise<RecordingSession & { done: Promise<AudioCapture> }> {
  const ctx = new AudioContext();
  const data = await (await fetch(url)).arrayBuffer();
  const buffer = await ctx.decodeAudioData(data);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);
  analyser.connect(ctx.destination);
  const capture: AudioCapture = { samples: buffer.getChannelData(0).slice(), sampleRate: buffer.sampleRate };
  let finished = false;
  const done = new Promise<AudioCapture>((resolve) => {
    source.onended = () => { finished = true; void ctx.close(); resolve(capture); };
  });
  source.start();
  return {
    analyser,
    done,
    stop: async () => {
      if (!finished) { try { source.stop(); } catch { /* already stopped */ } }
      return done;
    },
  };
}
