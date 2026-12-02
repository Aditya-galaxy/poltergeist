// Microphone capture with all browser processing disabled so the raw
// spectrum reaches the detectors intact. Records for up to 15 seconds
// then returns the full PCM buffer.
//
// No imports from detect/, spirit/, or cases/ — this module is pure capture.

export interface RecordingSession {
  /** Live analyser for the spectrogram canvas. */
  analyser: AnalyserNode;
  /** Stop recording and collect PCM. Resolves immediately with whatever
   *  was captured, even if called before the 15 s timeout. */
  stop(): Promise<AudioCapture>;
}

export interface AudioCapture {
  samples: Float32Array;
  sampleRate: number;
}

/** Start a microphone recording session.
 *  Requests the stream with echoCancellation, noiseSuppression and
 *  autoGainControl all disabled so the raw spectrum is preserved.
 *  The recording stops automatically after 15 seconds.
 */
export async function startRecording(): Promise<RecordingSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });

  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);

  // Analyser for the live spectrogram UI
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  source.connect(analyser);

  // ScriptProcessor collects raw PCM into a growing buffer.
  // (ScriptProcessor is deprecated but remains the only way to get PCM
  //  without an AudioWorklet in every target browser.)
  const bufferSize = 4096;
  const processor = ctx.createScriptProcessor(bufferSize, 1, 1);
  source.connect(processor);
  processor.connect(ctx.destination);

  const chunks: Float32Array[] = [];
  processor.onaudioprocess = (e) => {
    const buf = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(buf));
  };

  // Auto-stop after 15 seconds
  const autoStopMs = 15_000;
  let resolveStop!: (capture: AudioCapture) => void;
  const stopPromise = new Promise<AudioCapture>((res) => { resolveStop = res; });

  const autoStopId = setTimeout(() => flush(), autoStopMs);

  let flushed = false;
  function flush(): void {
    if (flushed) return;
    flushed = true;
    clearTimeout(autoStopId);
    processor.disconnect();
    analyser.disconnect();
    source.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close();

    const total = chunks.reduce((n, c) => n + c.length, 0);
    const samples = new Float32Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      samples.set(chunk, offset);
      offset += chunk.length;
    }
    resolveStop({ samples, sampleRate: ctx.sampleRate });
  }

  return {
    analyser,
    stop: () => {
      flush();
      return stopPromise;
    },
  };
}
