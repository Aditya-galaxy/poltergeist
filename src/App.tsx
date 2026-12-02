import { useEffect, useRef, useState } from "react";
import type { Finding } from "./detect/types.ts";
import { detectHum } from "./detect/hum.ts";
import { detectWhine } from "./detect/whine.ts";
import { detectDrip } from "./detect/drip.ts";
import { detectFlicker } from "./detect/flicker.ts";
import { startRecording, type AudioCapture } from "./sense/mic.ts";
import { playSample } from "./sense/sample.ts";
import { startCamera, type BrightnessCapture } from "./sense/camera.ts";
import { encodeWav } from "./sense/wav.ts";
import { consult, firebaseConfigured } from "./spirit/firebase.ts";
import type { SpiritReading } from "./spirit/validate.ts";
import { loadCases, returns, saveCase, type CaseFile } from "./cases/index.ts";
import { Mortimer } from "./ui/Mortimer.tsx";
import { Spectrogram } from "./ui/Spectrogram.tsx";
import { BrightnessGraph } from "./ui/BrightnessGraph.tsx";
import { Findings } from "./ui/Findings.tsx";
import { CaseFiles } from "./ui/CaseFiles.tsx";
import { ROOMS, SAY } from "./ui/copy.ts";

type Tool = "evp" | "light";
type Phase = "home" | "running" | "result" | "cases";

const EVP_SECONDS = 15;
const LIGHT_SECONDS = 10;

const SAMPLES: { label: string; tool: Tool; url: string; room: string }[] = [
  { label: "Humming wall", tool: "evp", url: "/samples/hum.wav", room: "Hall" },
  { label: "Whining charger", tool: "evp", url: "/samples/whine.wav", room: "Bedroom" },
  { label: "Dripping tap", tool: "evp", url: "/samples/drip.wav", room: "Kitchen" },
  { label: "Quiet room", tool: "evp", url: "/samples/quiet.wav", room: "Living room" },
  { label: "Flickering bulb", tool: "light", url: "/samples/flicker.mp4", room: "Garage" },
];

/** Mortimer speaks slowly and low. Resolves even if the browser never fires `end`. */
function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (!("speechSynthesis" in window)) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
    u.voice = voices.find((v) => /daniel|male|arthur|google uk english male/i.test(v.name)) ?? voices[0] ?? null;
    u.pitch = 0.55;
    u.rate = 0.86;
    const done = () => { clearTimeout(timer); resolve(); };
    const timer = setTimeout(done, Math.max(4000, text.length * 95));
    u.onend = done;
    u.onerror = done;
    speechSynthesis.speak(u);
  });
}

export default function App() {
  const [phase, setPhase] = useState<Phase>("home");
  const [tool, setTool] = useState<Tool>("evp");
  const [room, setRoom] = useState("Kitchen");
  const [line, setLine] = useState(SAY.welcome);
  const [mood, setMood] = useState<"calm" | "alert" | "thinking">("calm");
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [live, setLive] = useState<number[] | null>(null);
  const [left, setLeft] = useState(0);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [reading, setReading] = useState<SpiritReading | null>(null);
  const [asking, setAsking] = useState(false);
  const [cases, setCases] = useState<CaseFile[]>(() => loadCases());
  const [previous, setPrevious] = useState<CaseFile[]>([]);
  const stopRef = useRef<(() => Promise<unknown>) | null>(null);
  const wavRef = useRef<Uint8Array | undefined>(undefined);
  const caseRef = useRef<CaseFile | null>(null);

  // Countdown while an investigation runs; stops it when time is up.
  useEffect(() => {
    if (phase !== "running") return;
    const id = setInterval(() => setLeft((s) => {
      if (s <= 1) { clearInterval(id); void stopRef.current?.(); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [phase]);

  function finish(t: Tool, found: Finding[], where: string) {
    setAnalyser(null); setVideo(null); setLive(null); stopRef.current = null;
    // Count earlier visits before saving this one, so "it came back" means a previous case.
    const before = cases;
    const c: CaseFile = { id: crypto.randomUUID(), at: Date.now(), room: where.trim() || "Somewhere", tool: t, findings: found };
    caseRef.current = c;
    setCases(saveCase(c));
    setFindings(found);
    setPrevious(before);
    setReading(null);
    const n = found.filter((f) => f.detected).length;
    setMood(n ? "alert" : "calm");
    setLine(n ? SAY.found(n) : t === "light" ? SAY.steady : SAY.quiet);
    setPhase("result");
  }
  function analyseAudio({ samples, sampleRate }: AudioCapture, where: string) {
    if (samples.length < sampleRate * 4) { setLine(SAY.tooShort); setMood("calm"); setAnalyser(null); setPhase("home"); return; }
    wavRef.current = encodeWav(samples, sampleRate);
    finish("evp", [detectHum(samples, sampleRate), detectWhine(samples, sampleRate), detectDrip(samples, sampleRate)], where);
  }

  function analyseLight({ brightness, timestamps, fps }: BrightnessCapture, where: string) {
    wavRef.current = undefined;
    // A hidden or throttled page gets too few frames to see a flicker; say so rather than call the light steady.
    if (fps < 8 || brightness.length < 40) {
      setVideo(null); setLive(null); stopRef.current = null;
      setLine(SAY.slowCamera); setMood("calm"); setPhase("home");
      return;
    }
    finish("light", [detectFlicker(Float32Array.from(brightness), Float32Array.from(timestamps), fps)], where);
  }

  async function listen(sampleUrl?: string, where = room) {
    speechSynthesis?.cancel();
    setTool("evp");
    try {
      const sample = sampleUrl ? await playSample(sampleUrl) : null;
      const s = sample ?? (await startRecording());
      setAnalyser(s.analyser);
      setLeft(EVP_SECONDS);
      setLine(SAY.listening); setMood("thinking");
      setPhase("running");
      let done = false;
      stopRef.current = async () => { if (done) return; done = true; analyseAudio(await s.stop(), where); };
      // A sample ends on its own; judge it as soon as it has finished playing.
      if (sample) void sample.done.then(() => stopRef.current?.());
    } catch {
      setLine(SAY.noMic); setMood("alert");
    }
  }

  async function watch(sampleUrl?: string, where = room) {
    speechSynthesis?.cancel();
    setTool("light");
    try {
      const s = await startCamera(sampleUrl);
      setVideo(s.video); setLive(s.live);
      setLeft(LIGHT_SECONDS);
      setLine(SAY.watching); setMood("thinking");
      setPhase("running");
      let done = false;
      stopRef.current = async () => { if (done) return; done = true; analyseLight(await s.stop(), where); };
    } catch {
      setLine(SAY.noCamera); setMood("alert");
    }
  }

  async function ask() {
    setAsking(true); setMood("thinking"); setLine(SAY.thinking);
    try {
      const r = await consult(findings, wavRef.current);
      setReading(r);
      if (caseRef.current) setCases(saveCase({ ...caseRef.current, reading: r }));
      setMood(findings.some((f) => f.detected) ? "alert" : "calm");
      setLine(r.kind === "none" ? "The spirits agree: nothing here. My reading is below." : "The spirits have spoken. My reading is below.");
      await speak(`${r.summary} ${r.detail} ${r.nextStep}`);
    } catch {
      setLine(SAY.offline); setMood("calm");
    } finally {
      setAsking(false);
    }
  }

  function home(say = SAY.welcome) {
    speechSynthesis?.cancel();
    setPhase("home"); setLine(say); setMood("calm"); setReading(null);
  }

  const total = tool === "evp" ? EVP_SECONDS : LIGHT_SECONDS;

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => home()} aria-label="Poltergeist home">Poltergeist</button>
        <button className="link" onClick={() => { setPhase("cases"); setLine(SAY.cases); setMood("calm"); }}>
          Case files{cases.length ? ` (${cases.length})` : ""}
        </button>
      </header>

      <Mortimer line={line} mood={mood} />

      {phase === "home" && (
        <main className="home">
          <div className="room">
            <label htmlFor="room">Room</label>
            <input id="room" value={room} onChange={(e) => setRoom(e.target.value)} autoComplete="off" list="rooms" />
            <datalist id="rooms">{ROOMS.map((r) => <option key={r} value={r} />)}</datalist>
          </div>
          <div className="kit">
            <button className="tool evp" onClick={() => listen()}>
              <span className="tool-name">EVP Recorder</span>
              <span className="tool-what">Listens for hums, whines and drips</span>
              <span className="tool-go">Listen · 15 s</span>
            </button>
            <button className="tool light" onClick={() => watch()}>
              <span className="tool-name">Ghost Light</span>
              <span className="tool-what">Watches a light for flicker</span>
              <span className="tool-go">Watch · 10 s</span>
            </button>
          </div>
          <div className="samples">
            <p>No haunting handy? Try one of ours:</p>
            <div className="chips">
              {SAMPLES.map((s) => (
                <button key={s.label} className="chip" onClick={() => { setRoom(s.room); if (s.tool === "evp") void listen(s.url, s.room); else void watch(s.url, s.room); }}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </main>
      )}

      {phase === "running" && (
        <main className="running">
          {tool === "evp" ? <Spectrogram analyser={analyser} /> : <BrightnessGraph video={video} live={live} />}
          <div className="timer" style={{ ["--p" as string]: String(1 - left / total) }}>
            <span>{left}</span>
          </div>
          <button className="secondary" onClick={() => void stopRef.current?.()}>Stop and judge now</button>
        </main>
      )}

      {phase === "result" && (
        <main className="result">
          <Findings findings={findings} returns={(f) => returns(previous, caseRef.current?.room ?? room, f.kind)} />
          {reading && (
            <section className="reading">
              <p className="summary">{reading.summary}</p>
              <p>{reading.detail}</p>
              <p className="next"><b>Next:</b> {reading.nextStep}</p>
              <button className="link" onClick={() => void speak(`${reading.summary} ${reading.detail} ${reading.nextStep}`)}>Hear it again</button>
            </section>
          )}
          <div className="actions">
            {!reading && (
              <button className="primary" onClick={ask} disabled={asking}>
                {asking ? "Mortimer is listening…" : "Ask Mortimer"}
              </button>
            )}
            <button className="secondary" onClick={() => home("Another room? Pick a tool.")}>New investigation</button>
          </div>
          {!reading && (
            <p className="fine">
              {firebaseConfigured
                ? `Asking sends ${tool === "evp" ? "this 15-second clip and " : ""}the findings to Gemini for Mortimer's reading. Nothing is stored.`
                : "Mortimer isn't set up in this build (no Firebase keys). The detectors above still work."}
            </p>
          )}
        </main>
      )}

      {phase === "cases" && <CaseFiles cases={cases} onClose={() => home()} />}

      <footer className="stitched">
        <span>Stitched from</span> EVP recorder + FFT · Ghost light + camera · Spirit box + Gemini
      </footer>
    </div>
  );
}
