import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import {
  getAI,
  getGenerativeModel,
  AgentPlatformBackend,
  ObjectSchema,
  StringSchema,
  SchemaType,
  type GenerativeModel,
} from "firebase/ai";
import type { Finding } from "../detect/types.ts";
import { validateReading, type SpiritReading } from "./validate.ts";

// --- Configuration detection ---

const {
  VITE_FIREBASE_API_KEY,
  VITE_FIREBASE_AUTH_DOMAIN,
  VITE_FIREBASE_PROJECT_ID,
  VITE_FIREBASE_STORAGE_BUCKET,
  VITE_FIREBASE_MESSAGING_SENDER_ID,
  VITE_FIREBASE_APP_ID,
  VITE_RECAPTCHA_ENTERPRISE_SITE_KEY,
  VITE_APPCHECK_DEBUG_TOKEN,
} = import.meta.env;

export const firebaseConfigured: boolean = Boolean(
  VITE_FIREBASE_API_KEY &&
    VITE_FIREBASE_PROJECT_ID &&
    VITE_FIREBASE_APP_ID &&
    VITE_RECAPTCHA_ENTERPRISE_SITE_KEY,
);

// --- Typed error for missing/offline Spirit Box ---

export class SpiritOffline extends Error {
  readonly code = "spirit-offline" as const;
  constructor(message: string) {
    super(message);
    this.name = "SpiritOffline";
  }
}

// --- Lazy singleton Firebase app + model ---

let _app: FirebaseApp | null = null;
let _model: GenerativeModel | null = null;

function getApp(): FirebaseApp {
  if (_app) return _app;

  _app = initializeApp({
    apiKey: VITE_FIREBASE_API_KEY,
    authDomain: VITE_FIREBASE_AUTH_DOMAIN,
    projectId: VITE_FIREBASE_PROJECT_ID,
    storageBucket: VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: VITE_FIREBASE_APP_ID,
  });

  // Set the debug token before initializeAppCheck in DEV so the debug provider
  // picks it up.  We only touch self.FIREBASE_APPCHECK_DEBUG_TOKEN in DEV builds;
  // production never reaches this branch.
  if (import.meta.env.DEV) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (self as any).FIREBASE_APPCHECK_DEBUG_TOKEN =
      VITE_APPCHECK_DEBUG_TOKEN || true;
  }

  initializeAppCheck(_app, {
    provider: new ReCaptchaEnterpriseProvider(VITE_RECAPTCHA_ENTERPRISE_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  });

  return _app;
}

function getModel(modelName: string): GenerativeModel {
  const app = getApp();
  const ai = getAI(app, { backend: new AgentPlatformBackend() });

  const responseSchema = new ObjectSchema(
    {
      description: "Spirit Box reading from Mortimer",
      properties: {
        summary: new StringSchema({ description: "One sentence: what is haunting the room." }),
        detail: new StringSchema({ description: "At most two sentences: confidence and context." }),
        nextStep: new StringSchema({ description: "One sentence: what the person should do next." }),
        kind: new StringSchema({
          description: "The finding kind, or 'none' if the room is quiet.",
          enum: ["hum", "whine", "drip", "flicker", "none"],
          format: SchemaType.STRING,
        }),
      },
    },
    {
      summary: new StringSchema({}),
      detail: new StringSchema({}),
      nextStep: new StringSchema({}),
      kind: new StringSchema({ enum: ["hum", "whine", "drip", "flicker", "none"] }),
    },
  );

  return getGenerativeModel(ai, {
    model: modelName,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema,
    },
    requestOptions: { timeout: 60_000 },
  });
}

// --- Prompt builder ---

const SYSTEM_PROMPT = `You are Mortimer, the Spirit Box for a ghost-hunting app called Poltergeist. You are a dry, kind ghost. You speak in a slow, eerie voice — but your advice is always plain and calm.

Rules you must follow without exception:
- Base your reading ONLY on the provided detector findings. Do not use the audio to invent new findings.
- If all findings have detected=false, say the room is quiet. Never invent a fault.
- Do not tell anyone to open an electrical panel, touch wiring, or perform repairs themselves.
- summary: one sentence only.
- detail: at most two sentences.
- nextStep: one sentence telling the person what to do next (e.g. call a plumber, watch the light for a week, nothing needed).
- kind: must match a finding that has detected=true, or "none" if no finding is detected.`;

function buildPrompt(findings: Finding[]): string {
  return `${SYSTEM_PROMPT}

Findings: ${JSON.stringify(findings, null, 2)}

Respond in JSON matching the response schema exactly.`;
}

// --- The consult function ---

const PRIMARY_MODEL = "gemini-2.5-flash";
const FALLBACK_MODEL = "gemini-2.5-flash-lite";
const MAX_RETRIES = 2;
const BASE_BACKOFF_MS = 500;

function isResourceExhausted(err: unknown): boolean {
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes("429") ||
      msg.includes("resource exhausted") ||
      msg.includes("quota")
    );
  }
  return false;
}

async function callModel(
  model: GenerativeModel,
  wav: Uint8Array,
  prompt: string,
): Promise<string> {
  const result = await model.generateContent([
    {
      inlineData: {
        data: btoa(String.fromCharCode(...wav)),
        mimeType: "audio/wav",
      },
    },
    prompt,
  ]);
  return result.response.text();
}

export async function consult(
  wav: Uint8Array,
  findings: Finding[],
): Promise<SpiritReading> {
  if (!firebaseConfigured) {
    throw new SpiritOffline("Firebase is not configured");
  }

  const prompt = buildPrompt(findings);
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    // Switch to the lite model on the second attempt (after the first 429).
    const modelName = attempt === 0 ? PRIMARY_MODEL : FALLBACK_MODEL;

    try {
      if (attempt > 0) {
        await sleep(BASE_BACKOFF_MS * 2 ** (attempt - 1));
      }
      const model = getModel(modelName);
      const text = await callModel(model, wav, prompt);
      const raw = JSON.parse(text) as SpiritReading;
      return validateReading(raw, findings);
    } catch (err) {
      lastError = err;
      if (!isResourceExhausted(err)) break; // non-429 errors don't retry
    }
  }

  throw new SpiritOffline(
    lastError instanceof Error ? lastError.message : "Spirit Box is unavailable",
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
