"use client";

import { Square, Volume2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";

const noop = () => () => {};
const supported = () => typeof window !== "undefined" && "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;

/**
 * Reads text aloud with the device's own voice, for people who find long abstracts easier to hear
 * than to read. Nothing is sent anywhere: speech is made by the browser. Hidden where unsupported.
 */
export function ReadAloud({ text, what }: { text: string; what: string }) {
  const canSpeak = useSyncExternalStore(noop, supported, () => false);
  const [speaking, setSpeaking] = useState(false);

  // Stop when the page closes, and when the person leaves this screen.
  useEffect(() => {
    if (!canSpeak) return;
    const stop = () => window.speechSynthesis.cancel();
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [canSpeak]);

  if (!canSpeak) return null;

  const toggle = () => {
    const synth = window.speechSynthesis;
    synth.cancel();
    if (speaking) {
      setSpeaking(false);
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en";
    u.rate = 0.95;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
  };

  return (
    <Button variant="outline" size="sm" onClick={toggle} aria-label={speaking ? `Stop reading the ${what}` : `Listen to the ${what}`}>
      {speaking ? <Square aria-hidden /> : <Volume2 aria-hidden />}
      {speaking ? "Stop reading" : "Listen"}
    </Button>
  );
}
