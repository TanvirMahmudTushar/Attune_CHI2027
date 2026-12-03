"use client";

import { Clock, EyeOff, Map as MapIcon, MessageCircleQuestion, Volume2, VolumeX, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useConferenceNow, useMeta, useNow } from "@/lib/api/queries";
import { GREETING } from "@/lib/atti/lines";
import { useTimeFormat } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { dayOf } from "@/lib/time";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Atti, type AttiMood } from "./atti";
import { startTour, useTour } from "./tour";
import { say, sayText, stopSpeaking, useVoice } from "./voice";

/*
 * Atti in the corner: it follows the pointer with its eyes, waves when you come near, greets you
 * once on your first visit, and opens a small menu: the tour, what is on next, Ask Attune, its voice,
 * and hiding it. It never speaks until you ask it something (no sound without a click).
 */

const GREETED_KEY = "attune:atti";

const calmOrReduced = () =>
  document.documentElement.dataset.calm === "true" ||
  document.documentElement.dataset.motion === "reduce" ||
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The eyes follow the pointer (not on touch, and not with reduced motion or Calm mode). */
function useEyesFollowPointer(host: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    let frame = 0;
    let idle = 0;
    let last = { x: 0, y: 0 };
    const atti = () => host.current?.querySelector<HTMLElement>(".atti");
    const apply = () => {
      frame = 0;
      const el = atti();
      if (!el) return;
      const r = el.getBoundingClientRect();
      const dx = (last.x - (r.left + r.width / 2)) / 320;
      const dy = (last.y - (r.top + r.height * 0.4)) / 320;
      el.style.setProperty("--atti-lx", Math.max(-1, Math.min(1, dx)).toFixed(2));
      el.style.setProperty("--atti-ly", Math.max(-1, Math.min(1, dy)).toFixed(2));
      el.dataset.tracking = "";
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || calmOrReduced()) return;
      last = { x: e.clientX, y: e.clientY };
      if (!frame) frame = requestAnimationFrame(apply);
      window.clearTimeout(idle);
      // After a while without movement Atti goes back to looking about by itself.
      idle = window.setTimeout(() => {
        const el = atti();
        if (!el) return;
        el.style.removeProperty("--atti-lx");
        el.style.removeProperty("--atti-ly");
        delete el.dataset.tracking;
      }, 2500);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
      window.clearTimeout(idle);
    };
  }, [host]);
}

/** One sentence about what is next: the next stop in your plan, else the next session on. */
function useWhatsNext(): () => { text: string; href?: string } {
  const { data: meta } = useMeta();
  const nowMs = useConferenceNow(30_000);
  const now = useNow();
  const t = useTimeFormat();
  const plans = useStore((s) => s.plans);
  return () => {
    if (!meta || nowMs === null) return { text: "I can't reach the programme just now. Try again in a moment." };
    const today = dayOf(nowMs, meta.conference.timezone);
    const myDay = plans[today];
    const stop = myDay?.plan?.timeline.find((e) => e.kind === "session" && e.unit && e.end_ms > nowMs && myDay.uids.includes(e.unit.uid));
    if (stop?.unit) {
      const room = stop.unit.room?.name ? `, in ${stop.unit.room.name}` : "";
      const when = stop.start_ms <= nowMs ? "On now in your plan" : `Next in your plan, at ${t.time(stop.start_ms)}`;
      return { text: `${when}: ${stop.unit.title}${room}.`, href: `/session/${stop.unit.uid}` };
    }
    const unit = now.data?.up_next[0] ?? now.data?.happening_now[0];
    if (unit) {
      const room = unit.room?.name ? `, in ${unit.room.name}` : "";
      const when = unit.start_ms <= nowMs ? "On now" : `Coming up at ${t.time(unit.start_ms)}`;
      return { text: `${when}: ${unit.title}${room}. Build a plan and I'll tell you your own next stop.`, href: `/session/${unit.uid}` };
    }
    return { text: "Nothing more is on today. Time to rest, or explore tomorrow's programme." };
  };
}

export function AttiCompanion() {
  const show = useStore((s) => s.settings.atti);
  const touring = useTour((s) => s.index !== null);
  const pathname = usePathname();
  if (!show || touring || pathname === "/ask") return null;
  return <Companion />;
}

function Companion() {
  const pathname = usePathname();
  const host = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [greeting, setGreeting] = useState(false);
  const [message, setMessage] = useState<{ text: string; href?: string } | null>(null);
  const [wave, setWave] = useState(false);
  const voiceOn = useStore((s) => s.settings.attiVoice);
  const setSetting = useStore((s) => s.setSetting);
  const { speaking } = useVoice();
  const whatsNext = useWhatsNext();
  useEyesFollowPointer(host);

  // First visit: a friendly hello on the home screen (shown, not spoken: no sound without a click).
  useEffect(() => {
    if (pathname !== "/") return;
    let greeted = true;
    try {
      greeted = localStorage.getItem(GREETED_KEY) !== null;
    } catch {
      /* storage unavailable: do not greet */
    }
    if (greeted) return;
    const id = window.setTimeout(() => {
      setGreeting(true);
      setWave(true);
    }, 1400);
    return () => window.clearTimeout(id);
  }, [pathname]);

  useEffect(() => {
    if (!wave) return;
    const id = window.setTimeout(() => setWave(false), 2900);
    return () => window.clearTimeout(id);
  }, [wave]);

  useEffect(() => () => stopSpeaking(), []);

  const remember = () => {
    try {
      localStorage.setItem(GREETED_KEY, JSON.stringify({ greeted: Date.now() }));
    } catch {
      /* storage unavailable */
    }
  };

  const tour = () => {
    remember();
    setGreeting(false);
    setOpen(false);
    setMessage(null);
    startTour();
  };

  const tellNext = () => {
    setOpen(false);
    setGreeting(false);
    const m = whatsNext();
    setMessage(m);
    void sayText(m.text);
  };

  const hide = () => {
    setOpen(false);
    stopSpeaking();
    setSetting("atti", false);
    toast("Atti is hidden. You can bring it back in Settings.");
  };

  // The hello belongs to the home screen only.
  const greetingShown = greeting && pathname === "/";
  const mood: AttiMood = greetingShown || wave ? "happy" : open ? "think" : "idle";
  const bubble = greetingShown ? { text: GREETING.text } : message;

  return (
    <div ref={host} className="atti-companion fixed right-3 bottom-[calc(6.25rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-end gap-2 lg:right-6 lg:bottom-6 print:hidden">
      {bubble && (
        <div role="status" className="glass-strong relative max-w-[17rem] rounded-2xl rounded-br-md bg-[oklch(0.17_0.03_265/0.96)]! p-4 pr-9 text-sm leading-relaxed shadow-xl contrast:bg-background">
          <p>{bubble.text}</p>
          {greetingShown ? (
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={tour} className="rounded-full bg-white px-3.5 py-2 text-sm font-medium text-black hover:bg-white/90">
                Show me around
              </button>
              <button
                type="button"
                onClick={() => {
                  remember();
                  setGreeting(false);
                }}
                className="rounded-full px-3 py-2 text-sm text-muted-foreground hover:bg-white/8 hover:text-foreground"
              >
                Not now
              </button>
            </div>
          ) : (
            message?.href && (
              <Link href={message.href} onClick={() => setMessage(null)} className="mt-2 inline-block font-medium text-sky underline-offset-4 hover:underline">
                Open the session
              </Link>
            )
          )}
          <button
            type="button"
            onClick={() => {
              if (greeting) remember();
              setGreeting(false);
              setMessage(null);
              stopSpeaking();
            }}
            className="absolute top-2 right-2 grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-white/8 hover:text-foreground"
            aria-label="Close"
          >
            <X aria-hidden className="size-4" />
          </button>
        </div>
      )}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="atti-button group relative rounded-full outline-offset-4"
            aria-label="Atti, your guide"
            aria-haspopup="dialog"
            onPointerEnter={() => !wave && setWave(true)}
            onClick={() => setGreeting(false)}
          >
            <span className="block max-lg:hidden">
              <Atti size={84} voice mood={mood} waving={wave} />
            </span>
            <span className="block lg:hidden">
              <Atti size={64} voice mood={mood} waving={wave} />
            </span>
            {speaking && <span className="sr-only">Atti is speaking</span>}
          </button>
        </PopoverTrigger>
        <PopoverContent side="top" align="end" sideOffset={10} className="glass-strong w-64 rounded-2xl border-0 p-2">
          <p className="px-2.5 pt-1.5 pb-2 text-sm">
            <span className="font-semibold">Hi, I&apos;m Atti.</span> <span className="text-muted-foreground">How can I help?</span>
          </p>
          <div className="flex flex-col">
            <MenuItem icon={<MapIcon aria-hidden />} onSelect={tour}>
              Take the tour
            </MenuItem>
            <MenuItem icon={<Clock aria-hidden />} onSelect={tellNext}>
              What&apos;s on next?
            </MenuItem>
            <MenuItem icon={<MessageCircleQuestion aria-hidden />} href="/ask" onSelect={() => setOpen(false)}>
              Ask a question
            </MenuItem>
            <MenuItem
              icon={voiceOn ? <VolumeX aria-hidden /> : <Volume2 aria-hidden />}
              onSelect={() => {
                if (voiceOn) stopSpeaking();
                setSetting("attiVoice", !voiceOn);
                if (!voiceOn) void say({ id: "voice-on", text: "Okay, I'll talk again." });
              }}
            >
              {voiceOn ? "Mute my voice" : "Turn my voice on"}
            </MenuItem>
            <MenuItem icon={<EyeOff aria-hidden />} onSelect={hide}>
              Hide Atti
            </MenuItem>
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}

function MenuItem({ icon, children, onSelect, href }: { icon: React.ReactNode; children: React.ReactNode; onSelect: () => void; href?: string }) {
  const cls = cn(
    "flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 text-left text-sm transition-colors hover:bg-white/8 focus-visible:bg-white/8 [&_svg]:size-4 [&_svg]:text-muted-foreground",
  );
  if (href)
    return (
      <Link href={href} onClick={onSelect} className={cls}>
        {icon}
        {children}
      </Link>
    );
  return (
    <button type="button" onClick={onSelect} className={cls}>
      {icon}
      {children}
    </button>
  );
}
