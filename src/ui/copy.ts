import type { FindingKind } from "../detect/types.ts";

/** Plain names and one-line meanings for each finding. The theme frames them; it never blurs them. */
export const KIND: Record<FindingKind, { title: string; spirit: string; meaning: string; who: string }> = {
  hum: {
    title: "Mains hum",
    spirit: "The Humming One",
    meaning: "A steady electrical hum at the mains frequency. Often a transformer, ballast, fridge or a loose connection.",
    who: "Electrician, if it's new, loud or near a socket or switch.",
  },
  whine: {
    title: "Coil whine",
    spirit: "The Banshee",
    meaning: "A thin, high, steady tone. Usually a charger, LED driver or power brick working hard.",
    who: "Usually no one: unplug things one by one until it stops.",
  },
  drip: {
    title: "A drip",
    spirit: "The Patient Drip",
    meaning: "Sharp clicks at a steady rhythm. Usually a tap or pipe that isn't fully closed.",
    who: "Plumber, if tightening the tap doesn't stop it.",
  },
  flicker: {
    title: "Flickering light",
    spirit: "The Ghost Light",
    meaning: "The light's brightness wavers several times a second. A failing tube, a bad dimmer or a loose bulb.",
    who: "Electrician, if a new bulb doesn't fix it.",
  },
};

/** Mortimer's guiding lines: one short line, always ending in what to do next. */
export const SAY = {
  welcome: "Something going bump in the night? Pick a tool and I'll help you find out what it really is.",
  room: "Which room are we haunting? Name it so I can tell if the ghost comes back.",
  evp: "Hold the phone near the noise and keep still. I'll listen for 15 seconds.",
  light: "Point the camera at the light that flickers. I'll watch it for 10 seconds.",
  listening: "Shh. Listening…",
  watching: "Watching the light. Don't blink.",
  thinking: "Consulting the other side…",
  steady: "The light is steady. Whatever you saw, it isn't flickering now. Try again when it acts up.",
  quiet: "Dead quiet. Either this room is at peace, or you're too far away. Move closer and try again.",
  found: (n: number) => n === 1 ? "Something is here. Here's what it is, and what to do about it." :
    `${n} things are here. Here's what they are, and what to do.`,
  noMic: "I can't hear the dead without a microphone. Allow it in your browser, then tap Listen again.",
  noCamera: "The Ghost Light needs your camera. Allow it, then point me at the flickering bulb.",
  offline: "The spirits aren't taking calls right now. The detectors still work: here's what they found.",
  slowCamera: "My eyes were too slow: the camera gave me too few frames. Keep this screen open and in front, then try again.",
  tooShort: "That was too short to judge. Give me the whole 15 seconds this time.",
  cases: "Your case files. If the same ghost keeps coming back to a room, it's worth a professional's visit.",
};

export const ROOMS = ["Kitchen", "Bedroom", "Living room", "Bathroom", "Hall", "Garage"];
