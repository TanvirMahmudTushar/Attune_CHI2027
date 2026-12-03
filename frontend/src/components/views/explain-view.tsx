"use client";

import { Check, Clapperboard, Download, FileUp, Loader2, RotateCcw, ShieldCheck, Trash2, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent } from "react";
import { PageHeader, Section } from "@/components/attune/page";
import { Spotlight } from "@/components/attune/spotlight";
import { Empty, ErrorState, Loading } from "@/components/attune/states";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { api, ApiError, apiUrl } from "@/lib/api/client";
import { useExplainerJob, useExplainerStatus } from "@/lib/api/queries";
import type { ExplainerJob, ExplainerStatus } from "@/lib/api/types";
import { announce } from "@/lib/announce";
import { cn } from "@/lib/utils";

/** The job being made or watched survives a reload of this tab, and nothing longer. */
const JOB_KEY = "attune.explainer.job";

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function minutes(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  return m === 1 ? "1 minute" : `${m} minutes`;
}

function Notes({ status }: { status: ExplainerStatus }) {
  return (
    <ul className="mt-4 space-y-2 text-sm text-muted-foreground">
      <li className="flex gap-2">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-mint" />
        <span>
          The paper&apos;s text is sent to Groq, a company outside Attune, so OpenAI&apos;s open model {status.model.replace(/^openai\//, "")} can
          write the script. Upload only papers you may share.
        </span>
      </li>
      <li className="flex gap-2">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-mint" />
        <span>
          The PDF is deleted as soon as its text is read. The video is deleted after {status.ttl_minutes} minutes, or as soon as you choose.
          The narration is made on Attune&apos;s own server.
        </span>
      </li>
      <li className="flex gap-2">
        <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-[color:var(--fg-amber)]" />
        <span>Each scene is checked against the paper, but a model can still get things wrong. Treat the video as a way in, and read the paper for the details.</span>
      </li>
    </ul>
  );
}

function Upload({ status, onStarted }: { status: ExplainerStatus; onStarted: (job: ExplainerJob) => void }) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const send = async (file: File | undefined) => {
    if (!file || busy) return;
    setError(null);
    if (file.type && file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setError("That file is not a PDF. Choose the paper as a PDF file.");
      return;
    }
    if (file.size > status.max_mb * 1024 * 1024) {
      setError(`That PDF is larger than ${status.max_mb} MB. Try a version without large images.`);
      return;
    }
    setBusy(true);
    try {
      const job = await api.upload<ExplainerJob>("/v1/explainer", file.type ? file : new Blob([file], { type: "application/pdf" }));
      announce("Upload finished. Making your video.");
      onStarted(job);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail || err.title : "The upload did not work. Please try again.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void send(e.dataTransfer.files?.[0]);
  };

  return (
    <Spotlight className="p-6 sm:p-8">
      <input
        ref={input}
        id="explain-file"
        type="file"
        accept="application/pdf,.pdf"
        className="peer sr-only"
        disabled={busy}
        aria-describedby="explain-file-hint"
        onChange={(e) => void send(e.target.files?.[0])}
      />
      <label
        htmlFor="explain-file"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-white/15 px-6 py-12 text-center transition-colors",
          "hover:border-white/30 hover:bg-white/3 peer-focus-visible:border-white/60 peer-focus-visible:bg-white/4",
          dragging && "border-[oklch(0.72_0.19_292/70%)] bg-[oklch(0.72_0.19_292/8%)]",
          busy && "cursor-progress opacity-70",
        )}
      >
        <span className="grid size-14 place-items-center rounded-2xl bg-[oklch(0.72_0.19_292/15%)] text-violet">
          {busy ? <Loader2 aria-hidden className="size-6 animate-spin" /> : <FileUp aria-hidden className="size-6" />}
        </span>
        <span className="mt-4 text-lg font-semibold">{busy ? "Uploading…" : "Choose a paper (PDF)"}</span>
        <span id="explain-file-hint" className="mt-1 text-sm text-muted-foreground">
          Or drop it here. Up to {status.max_mb} MB; the first {status.max_pages} pages are read.
        </span>
      </label>
      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-xl border border-[oklch(0.72_0.19_22/30%)] bg-[oklch(0.72_0.19_22/10%)] p-3 text-sm text-[color:var(--fg-danger)]" role="alert">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" /> {error}
        </p>
      )}
      <Notes status={status} />
    </Spotlight>
  );
}

function Working({ job, status, onCancel }: { job: ExplainerJob; status: ExplainerStatus; onCancel: () => void }) {
  const current = status.stages.findIndex((s) => s.id === job.stage);
  const pct = Math.round(job.progress * 100);
  return (
    <Spotlight className="p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 className="text-xl font-semibold">{job.state === "queued" ? "Waiting for a free slot" : "Making your video"}</h2>
        <span className="font-mono text-sm text-muted-foreground tabular-nums">{pct}%</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground" aria-hidden>
        {job.message}
      </p>
      <Progress value={pct} className="mt-4 h-1.5" aria-label="Progress making the video" />
      <ol className="mt-6 grid gap-2.5">
        {status.stages.map((s, i) => {
          const state = job.state === "queued" ? "todo" : i < current ? "done" : i === current ? "now" : "todo";
          return (
            <li key={s.id} className={cn("flex items-center gap-3 text-sm", state === "todo" && "text-subtle")}>
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border",
                  state === "done" && "border-transparent bg-[oklch(0.8_0.14_165/18%)] text-mint",
                  state === "now" && "border-white/30",
                  state === "todo" && "border-white/10",
                )}
              >
                {state === "done" ? <Check aria-hidden className="size-3.5" /> : state === "now" ? <Loader2 aria-hidden className="size-3.5 animate-spin" /> : null}
              </span>
              <span className={cn(state === "now" && "text-shine font-medium")}>{s.label}</span>
              <span className="sr-only">{state === "done" ? "(done)" : state === "now" ? "(in progress)" : "(to do)"}</span>
            </li>
          );
        })}
      </ol>
      <p className="mt-6 text-sm text-muted-foreground">This usually takes two to five minutes. You can leave this screen open in the background.</p>
      <Button variant="ghost" size="sm" className="mt-3" onClick={onCancel}>
        <Trash2 aria-hidden /> Stop and delete
      </Button>
    </Spotlight>
  );
}

function Watch({ job, onDelete, onAgain }: { job: ExplainerJob; onDelete: () => void; onAgain: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(0);
  const playing = job.chapters.findLast((c) => now >= c.start)?.index ?? 0;

  const seek = (t: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = t + 0.01;
    void v.play().catch(() => {});
    v.focus();
  };

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_24px_60px_-30px_black]">
        <video
          ref={video}
          controls
          playsInline
          preload="metadata"
          className="aspect-video w-full"
          src={apiUrl(job.video_url!)}
          // A separately hosted API (NEXT_PUBLIC_ATTUNE_API) serves captions cross-origin, which needs CORS.
          crossOrigin={/^https?:/.test(apiUrl("")) ? "anonymous" : undefined}
          onTimeUpdate={(e) => setNow(e.currentTarget.currentTime)}
          aria-label={`Explainer video: ${job.title ?? "your paper"}`}
        >
          {job.captions_url && <track kind="captions" src={apiUrl(job.captions_url)} srcLang="en" label="English" default />}
        </video>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <a href={apiUrl(`${job.video_url}?download=true`)} download="paper-explained.mp4">
            <Download aria-hidden /> Download video
          </a>
        </Button>
        <Button variant="outline" size="sm" onClick={onAgain}>
          <RotateCcw aria-hidden /> Explain another paper
        </Button>
        <Button variant="ghost" size="sm" onClick={onDelete}>
          <Trash2 aria-hidden /> Delete now
        </Button>
      </div>
      {job.expires_in_s !== null && (
        <p className="mt-2 text-xs text-subtle">Deleted automatically in about {minutes(job.expires_in_s)}. Download it to keep it.</p>
      )}

      <Section title="Chapters" id="chapters" count={job.chapters.length} description="Jump to any part. Each one is a key idea from the paper.">
        <ol className="grid gap-2">
          {job.chapters.map((c) => (
            <li key={c.index}>
              <button
                type="button"
                onClick={() => seek(c.start)}
                aria-current={c.index === playing ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border border-white/7 bg-white/[0.025] p-3 text-left transition-colors hover:bg-white/6",
                  c.index === playing && "border-white/20 bg-white/6",
                )}
              >
                <span className="font-mono text-xs text-muted-foreground tabular-nums">{clock(c.start)}</span>
                <span className="font-medium">{c.heading}</span>
                <span className="sr-only">, play from here</span>
              </button>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Transcript" id="transcript" description="Everything the narrator says, for reading instead of watching.">
        <details className="glass rounded-2xl p-5">
          <summary className="cursor-pointer font-medium">Show the transcript</summary>
          <div className="prose-attune mt-4 space-y-4">
            {job.chapters.map((c) => (
              <div key={c.index}>
                <h3 className="text-base font-semibold">{c.heading}</h3>
                <p className="text-muted-foreground">{c.narration}</p>
              </div>
            ))}
          </div>
        </details>
      </Section>
    </>
  );
}

export function ExplainView() {
  const status = useExplainerStatus();
  const [jobId, setJobId] = useState<string | null>(null);
  const job = useExplainerJob(jobId);
  const lastStage = useRef<string | null>(null);

  useEffect(() => {
    // Read after mount: sessionStorage is not there during server rendering.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJobId(sessionStorage.getItem(JOB_KEY));
  }, []);

  const remember = (id: string | null) => {
    if (id) sessionStorage.setItem(JOB_KEY, id);
    else sessionStorage.removeItem(JOB_KEY);
    setJobId(id);
    lastStage.current = null;
  };

  // A job that no longer exists (deleted, expired, server restarted): start over quietly.
  const gone = job.error instanceof ApiError && job.error.status === 404;
  useEffect(() => {
    if (!gone) return;
    sessionStorage.removeItem(JOB_KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setJobId(null);
  }, [gone]);

  // Announce each new stage, and the end, without moving focus.
  const data = job.data;
  useEffect(() => {
    if (!data) return;
    const key = `${data.state}:${data.stage}`;
    if (key === lastStage.current) return;
    lastStage.current = key;
    if (data.state === "done") announce("Your video is ready.");
    else if (data.state === "failed") announce(`The video could not be made. ${data.error ?? ""}`);
    else if (data.state === "running") {
      const label = status.data?.stages.find((s) => s.id === data.stage)?.label;
      if (label) announce(label);
    }
  }, [data, status.data]);

  const discard = async () => {
    const id = jobId;
    remember(null);
    if (id) {
      try {
        await api.del(`/v1/explainer/${encodeURIComponent(id)}`);
        announce("Deleted.");
      } catch {
        /* it expires on its own */
      }
    }
  };

  const heading = data?.state === "done" && data.title ? data.title : "Explain a paper";

  return (
    <>
      <PageHeader
        title="Explain a paper"
        heading={heading}
        eyebrow={data?.state === "done" ? `A paper, explained · ${clock(data.duration ?? 0)}` : "Paper explainer"}
        lead={
          data?.state === "done"
            ? undefined
            : "Upload a research paper and get a short animated video that walks you through its most important ideas, narrated and captioned."
        }
      />
      {status.isPending && <Loading label="Checking the explainer" lines={1} />}
      {status.error && <ErrorState error={status.error} onRetry={() => void status.refetch()} />}
      {status.data && !status.data.enabled && (
        <Empty title="The paper explainer is not available here" icon={<Clapperboard />}>
          {status.data.reason ?? "It is switched off on this server."}
        </Empty>
      )}
      {status.data?.enabled && (
        <div className="max-w-3xl">
          {!jobId && <Upload status={status.data} onStarted={(j) => remember(j.id)} />}
          {jobId && !data && !job.error && <Loading label="Loading your video" lines={1} />}
          {jobId && job.error && !(job.error instanceof ApiError && job.error.status === 404) && (
            <ErrorState error={job.error} onRetry={() => void job.refetch()} />
          )}
          {data && (data.state === "queued" || data.state === "running") && <Working job={data} status={status.data} onCancel={() => void discard()} />}
          {data?.state === "failed" && (
            <Spotlight className="p-6 sm:p-8" role="alert">
              <h2 className="flex items-center gap-2 text-xl font-semibold">
                <TriangleAlert aria-hidden className="size-5 text-[color:var(--fg-danger)]" /> The video could not be made
              </h2>
              <p className="mt-2 text-muted-foreground">{data.error}</p>
              <Button className="mt-4" variant="outline" onClick={() => void discard()}>
                <RotateCcw aria-hidden /> Try another PDF
              </Button>
            </Spotlight>
          )}
          {data?.state === "done" && <Watch job={data} onDelete={() => void discard()} onAgain={() => remember(null)} />}
        </div>
      )}
    </>
  );
}
