import { initializeApp, type FirebaseApp } from "firebase/app";
import { CustomProvider, initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { AgentPlatformBackend, getAI, getGenerativeModel, Schema, type GenerativeModel } from "firebase/ai";
import type { Finding } from "../detect/types.ts";
import { validateReading, type SpiritReading } from "./validate.ts";

/** The web config is public by design; App Check, not secrecy, protects the model. It comes from .env.local. */
const env = import.meta.env;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};
const siteKey = env.VITE_RECAPTCHA_ENTERPRISE_SITE_KEY as string | undefined;

export const firebaseConfigured = Boolean(config.apiKey && config.projectId && config.appId);

/** Thrown when the Spirit Box can't answer; the UI turns it into Mortimer's "not taking calls" line. */
export class SpiritOffline extends Error {
  readonly code = "spirit-offline" as const;
  constructor(message: string) {
    super(message);
    this.name = "SpiritOffline";
  }
}

let app: FirebaseApp | undefined;

function firebase(): FirebaseApp {
  if (app) return app;
  app = initializeApp(config);
  // Local development uses App Check's debug provider (a registered debug token) instead of reCAPTCHA.
  if (env.DEV) (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string }).FIREBASE_APPCHECK_DEBUG_TOKEN =
    env.VITE_APPCHECK_DEBUG_TOKEN || true;
  const provider = siteKey
    ? new ReCaptchaEnterpriseProvider(siteKey)
    : env.DEV
      ? new CustomProvider({ getToken: () => Promise.reject(new Error("no reCAPTCHA site key")) })
      : undefined;
  if (provider) initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
  return app;
}

const KINDS = ["hum", "whine", "drip", "flicker", "none"];

const schema = Schema.object({
  properties: {
    summary: Schema.string({ description: "One sentence: what is haunting the room, or that the room is quiet." }),
    detail: Schema.string({ description: "At most two sentences: how sure the detectors are and what usually causes it." }),
    nextStep: Schema.string({ description: "One sentence: the one thing the person should do next." }),
    kind: Schema.enumString({ enum: KINDS, description: "The detected finding this reading is about, or none." }),
  },
});

const INSTRUCTIONS = `You are Mortimer, the Spirit Box in a ghost-hunting app called Poltergeist. You are a dry, kind old ghost.
The app's fixed, tested detectors have already decided what is in the room. You only explain their findings.

Rules, without exception:
- Talk only about findings with detected=true. Never add, remove or overrule a finding, even if you think you hear
  something else in the audio. If nothing is detected, the room is quiet: say so.
- Only a flicker finding whose evidence says "may be normal mains ripple" is probably harmless; say so gently. Never
  call a hum, a whine or a drip harmless or normal: say what usually causes it and what to do.
- Never tell anyone to open an electrical panel, touch wiring, climb, or repair anything themselves. For a hum, the
  next step is to note where and when it happens and, if it continues or is near a socket or switch, call a licensed
  electrician; for a flickering light, with the switch off, try a new bulb first, and call an electrician if it still
  flickers; for a drip,
  find and tighten the tap or call a plumber; for coil whine, unplug the suspect charger or adapter and see if it stops.
- Do not repeat the safety warning; the app shows it separately.
- summary: one sentence. detail: at most two sentences. nextStep: one sentence.
- Be a little spooky and a little funny, but plain and calm. No jargon in summary or nextStep.`;

// Gemini Flash first; when it is rate-limited (429), Flash-Lite has its own quota and still hears audio.
const MODELS = ["gemini-3.5-flash", "gemini-3.5-flash-lite"];
const models = new Map<string, GenerativeModel>();

function model(name: string): GenerativeModel {
  let m = models.get(name);
  if (!m) {
    const ai = getAI(firebase(), { backend: new AgentPlatformBackend("global") });
    m = getGenerativeModel(ai, {
      model: name,
      systemInstruction: INSTRUCTIONS,
      generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.7 },
    });
    models.set(name, m);
  }
  return m;
}

const busy = (e: unknown) => /\b429\b|resource exhausted|quota/i.test(String((e as Error)?.message ?? e));

/** Base64 in chunks: spreading a 15 s clip into one call would overflow the stack. */
function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/**
 * Asks Mortimer for a reading of one investigation. The audio is optional (the Ghost Light has none). The reply is
 * checked against the detectors before it is returned, so the model can never change what was found.
 */
export async function consult(findings: Finding[], wav?: Uint8Array): Promise<SpiritReading> {
  if (!firebaseConfigured) throw new SpiritOffline("Spirit Box isn't set up in this build");
  const text = `Detector findings:\n${JSON.stringify(findings.map(({ kind, detected, confidence, evidence }) =>
    ({ kind, detected, confidence: Math.round(confidence * 100) / 100, evidence })), null, 1)}\n\nGive your reading.`;
  const parts = [
    { type: "text" as const, text },
    ...(wav ? [{ type: "inlineData" as const, inlineData: { mimeType: "audio/wav", data: base64(wav) } }] : []),
  ];
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new SpiritOffline("no answer in time")), 60_000));
  const attempt = async () => {
    let last: unknown;
    for (const [i, name] of [MODELS[0], MODELS[0], MODELS[1]].entries()) {
      try { return await model(name).generateContent(parts); }
      catch (e) { last = e; if (!busy(e)) throw e; await new Promise((r) => setTimeout(r, 1200 * (i + 1))); }
    }
    throw last;
  };
  try {
    const res = await Promise.race([attempt(), timeout]);
    return validateReading(JSON.parse(res.response.text()) as SpiritReading, findings);
  } catch (e) {
    console.error(e);
    throw e instanceof SpiritOffline ? e : new SpiritOffline(String((e as Error)?.message ?? e));
  }
}
