/**
 * Everything Atti says out loud from a fixed script. Each line can have a recording in Atti's own
 * voice (public/atti/voice, made by scripts/atti-voice.py). The recording is played only if it was
 * made from exactly this text: the manifest stores a hash of the text, so editing a line here can
 * never play stale audio. Lines without a matching recording are spoken by the device's voice.
 */

export interface Line {
  id: string;
  text: string;
}

export const GREETING: Line = {
  id: "greeting",
  text: "Hi, I'm Atti, your guide to CHI. Want a quick tour of Attune? It takes about a minute.",
};

export interface TourStep extends Line {
  title: string;
  /** Screen to open for this step (path only). null: stay where the person is. */
  route: string | null;
  /** Elements to point at, comma-separated and tried in that order; the first visible one wins. */
  target: string | null;
}

export const TOUR: TourStep[] = [
  {
    id: "tour-hello",
    title: "Hello!",
    route: null,
    target: null,
    text: "Hi, I'm Atti! I'll show you how Attune plans CHI around your interests and your energy. Use Next to follow me, or press Escape to stop at any time.",
  },
  {
    id: "tour-now",
    title: "Now",
    route: "/",
    target: "main h1",
    text: "This is Now. It shows the conference clock, your next session, and how much energy you have left today.",
  },
  {
    id: "tour-topics",
    title: "Your interests",
    route: "/interests",
    target: '[data-tour="topics"], main h1',
    text: "First, tell me what you love. Pick a few topics, or papers you liked, and I'll find the work closest to yours.",
  },
  {
    id: "tour-energy",
    title: "Your energy",
    route: "/plan/energy",
    target: '[data-tour="energy"], main h1',
    text: "Then choose your energy for the day. Crowds, walking and back-to-back talks all cost points, so your plan never runs you down.",
  },
  {
    id: "tour-plan",
    title: "My plan",
    route: "/plan",
    target: '[data-tour="plan-summary"], [data-tour="plan-empty"], main h1',
    text: "This is your plan. Every session says why it's there and how tiring it may be, and your breaks stay free.",
  },
  {
    id: "tour-explore",
    title: "Explore",
    route: "/explore",
    target: '[data-tour="search"]',
    text: "Explore searches every paper, session and author. Try a name, a topic, or even your own abstract.",
  },
  {
    id: "tour-ask",
    title: "Ask Attune",
    route: "/ask",
    target: '[data-tour="ask"], main h1',
    text: "Have a question? Ask Attune answers from the real programme and links every session, so you can add it to your plan in one tap.",
  },
  {
    id: "tour-command",
    title: "Find anything",
    route: null,
    target: '[data-tour="command"]',
    text: "Press Control K, or tap search, to jump to any screen or find anything in a second.",
  },
  {
    id: "tour-comfort",
    title: "Comfort",
    route: "/settings",
    target: '[data-tour="calm"]',
    text: "Need things quieter? Calm mode, larger text and more contrast are all in Settings. Attune adapts to you.",
  },
  {
    id: "tour-guide",
    title: "First time at CHI?",
    route: "/guide",
    target: "main h1",
    text: "New to CHI? The guide explains every kind of session in plain words.",
  },
  {
    id: "tour-done",
    title: "You're all set",
    route: null,
    target: null,
    text: "That's the tour! Tap me any time you need a hand. Enjoy CHI!",
  },
];

/** Every scripted line, for the voice generator and its tests. */
export const LINES: Line[] = [GREETING, ...TOUR];

/** FNV-1a (32-bit) of the text, as 8 hex digits. scripts/atti-voice.py computes the same value. */
export function lineHash(text: string): string {
  let h = 0x811c9dc5;
  const bytes = new TextEncoder().encode(text);
  for (const b of bytes) {
    h ^= b;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}
