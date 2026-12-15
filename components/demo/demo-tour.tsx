"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Layers3, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const TOUR_STORAGE_KEY = "lookthrough-demo-tour";
export const TOUR_START_EVENT = "lookthrough:start-tour";
const STEP_KEY = "lookthrough-demo-tour-step";

type Step = { path: string; target?: string; title: string; body: string };

const finalStep: Step = {
  path: "/app", title: "That is the tour",
  body: "Explore freely. This sample is shared, so saving is switched off, but every page works. Restart the tour any time from the Tour button at the top.",
};

const firmSteps: Step[] = [
  {
    path: "/app", title: "Welcome to Lookthrough",
    body: "This is a sample PMS with 25 fictional clients. Lookthrough reads filings, regulator updates, macro data and global news every day, and shows which clients each event touches and how much money that is. The tour takes about a minute.",
  },
  {
    path: "/app", target: "today-summary", title: "The morning answer",
    body: "The headline sums up today: how many events matter for this book and how many clients they reach. No spreadsheets, no manual mapping.",
  },
  {
    path: "/app", target: "impact-card", title: "One card per event",
    body: "Each impact card is a single event matched to your holdings: what happened, why it touches this book, and the sources it came from. Facts only, never a call on what to do.",
  },
  {
    path: "/app", target: "card-exposure", title: "Money at stake, by client",
    body: "The total exposure in rupees, how many clients cross your materiality threshold, and who is most exposed. Funds, PMS and AIF holdings are looked through to the companies inside them.",
  },
  {
    path: "/app", target: "card-note", title: "Client notes in one click",
    body: "Draft a neutral update for every affected client. You edit it, then copy it or export a PDF with your firm name and the disclaimer.",
  },
  {
    path: "/app/events", target: "page-heading", title: "Every event, in one feed",
    body: "Company filings, RBI and SEBI updates, macro releases and global news, classified by type and severity. Filter by factor, date or scope.",
  },
  {
    path: "/app/exposure", target: "page-heading", title: "Look through the whole book",
    body: "See the companies, sectors and factors behind every holding, for the firm or for one client. Oil sensitive, rate sensitive, USD revenue and more.",
  },
  {
    path: "/app/private-markets", target: "private-markets", title: "Private markets, tracked",
    body: "See indicative dealer quotes, credit ratings, IPO filings and news for the unlisted holdings in this workspace.",
  },
  {
    path: "/app/clients", target: "page-heading", title: "Clients at a glance",
    body: "Every client with their exposure to recent events. Open one to see their holdings, their look-through and the events that reach them.",
  },
  {
    path: "/app/briefing", target: "page-heading", title: "A daily briefing",
    body: "A one page summary of the day for the investment team, ready to share as a PDF.",
  },
  finalStep,
];

const investorSteps: Step[] = [
  {
    path: "/app", title: "Welcome to Lookthrough",
    body: "This is a sample investor with one consolidated portfolio. Lookthrough shows which of your holdings each day's events touch and how much money that is. The tour takes under a minute.",
  },
  firmSteps[1], firmSteps[2],
  {
    path: "/app", target: "card-exposure", title: "Money at stake",
    body: "How much of the portfolio the event reaches, including the stocks held inside your mutual funds, PMS and AIFs.",
  },
  {
    path: "/app/portfolio", target: "page-heading", title: "Your whole portfolio",
    body: "Stocks, funds, PMS, AIFs and unlisted shares in one place, with valuation and asset allocation.",
  },
  firmSteps[6],
  { ...finalStep, body: "Explore freely. This sample is shared, so saving is switched off. Restart the tour any time from the Tour button at the top." },
];

const PAD = 8;
const GAP = 12;
/** Room the card needs above or below its anchor before it sits elsewhere. */
const ROOM = 300;

function visible(el: Element) {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function DemoTour({ firm }: { firm: boolean }) {
  const steps = firm ? firmSteps : investorSteps;
  const router = useRouter();
  const path = usePathname();
  const [index, setIndex] = useState<number | null>(null);
  // The anchor found for a step. A null rect means the step resolved without one and shows centred.
  const [anchor, setAnchor] = useState<{ index: number; rect: DOMRect | null } | null>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  const close = useCallback(() => {
    localStorage.setItem(TOUR_STORAGE_KEY, "done");
    sessionStorage.removeItem(STEP_KEY);
    setIndex(null);
  }, []);

  // Start on the first visit, resume after a reload, and restart on request.
  useEffect(() => {
    const start = () => { sessionStorage.setItem(STEP_KEY, "0"); setIndex(0); };
    // A short pause lets the page paint before the welcome appears.
    const timer = window.setTimeout(() => {
      const saved = sessionStorage.getItem(STEP_KEY);
      if (saved !== null && !Number.isNaN(Number(saved))) setIndex(Math.min(Number(saved), steps.length - 1));
      else if (!localStorage.getItem(TOUR_STORAGE_KEY)) start();
    }, 400);
    window.addEventListener(TOUR_START_EVENT, start);
    return () => { window.clearTimeout(timer); window.removeEventListener(TOUR_START_EVENT, start); };
  }, [steps.length]);

  const step = index === null ? null : steps[index];

  useEffect(() => {
    if (index !== null) sessionStorage.setItem(STEP_KEY, String(index));
  }, [index]);

  // Go to the step's page, then wait for its anchor. A missing anchor (small screens, empty data) shows the step centred.
  useEffect(() => {
    if (!step || index === null) return;
    if (path !== step.path) { router.push(step.path); return; }
    if (!step.target) return;
    const selector = `[data-tour="${step.target}"]`;
    let timer = 0;
    let tries = 0;
    let stopped = false;
    const find = () => {
      if (stopped) return;
      const el = document.querySelector(selector);
      if (el && visible(el)) {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        timer = window.setTimeout(() => { if (!stopped) setAnchor({ index, rect: el.getBoundingClientRect() }); }, 350);
      } else if (++tries < 60) timer = window.setTimeout(find, 100);
      else setAnchor({ index, rect: null });
    };
    timer = window.setTimeout(find, 0);
    // Keep the spotlight on its anchor while the page scrolls or resizes.
    const follow = () => {
      const el = document.querySelector(selector);
      if (el && visible(el)) setAnchor({ index, rect: el.getBoundingClientRect() });
    };
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
    };
  }, [step, index, path, router]);

  useEffect(() => { nextRef.current?.focus({ preventScroll: true }); }, [index]);

  const go = useCallback((delta: number) => {
    if (index === null) return;
    const next = index + delta;
    if (next >= steps.length) close();
    else setIndex(Math.max(0, next));
  }, [index, steps.length, close]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      else if (event.key === "ArrowRight") go(1);
      else if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, go, close]);

  if (!step || index === null || typeof document === "undefined") return null;
  const resolved = anchor?.index === index;
  const rect = step.target && resolved ? anchor.rect : null;
  const waiting = path !== step.path || Boolean(step.target && !resolved);
  const anchored = Boolean(rect);
  const last = index === steps.length - 1;

  let style: React.CSSProperties = { left: "50%", top: "50%", transform: "translate(-50%, -50%)" };
  if (rect) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(380, vw - 24);
    const left = Math.min(Math.max(12, rect.left + rect.width / 2 - width / 2), vw - width - 12);
    if (vh - rect.bottom - PAD - GAP >= ROOM) style = { left, top: rect.bottom + PAD + GAP };
    else if (rect.top - PAD - GAP >= ROOM) style = { left, bottom: vh - rect.top + PAD + GAP };
    else style = { left, bottom: 12 };
  }

  return createPortal(
    <div className="fixed inset-0 z-[60]" aria-live="polite">
      {anchored && rect ? (
        <div aria-hidden className="pointer-events-none fixed rounded-lg ring-2 ring-brand transition-all duration-300"
          style={{
            left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2,
            boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.55)",
          }} />
      ) : <div aria-hidden className="fixed inset-0 bg-black/55" />}
      <div role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body"
        className={cn("fixed w-[min(380px,calc(100vw-24px))] rounded-lg border bg-card p-5 shadow-2xl transition-opacity duration-200",
          waiting ? "opacity-0" : "opacity-100", !anchored && index === 0 && "w-[min(460px,calc(100vw-24px))] p-6 sm:p-7")}
        style={style}>
        <div className="flex items-start justify-between gap-3">
          <p className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
            {index === 0 && <Layers3 className="size-4 text-brand" aria-hidden />}
            {index === 0 ? "Guided tour" : `Step ${index} of ${steps.length - 1}`}
          </p>
          <Button variant="ghost" size="icon-sm" onClick={close} aria-label="Close the tour"><X aria-hidden /></Button>
        </div>
        <h2 id="tour-title" className={cn("mt-2 font-serif leading-snug tracking-tight", index === 0 ? "text-3xl" : "text-xl")}>{step.title}</h2>
        <p id="tour-body" className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
        <div className="mt-4 flex items-center gap-1" aria-hidden>
          {steps.map((_, i) => <span key={i} className={cn("h-1 rounded-full transition-all", i === index ? "w-5 bg-brand" : "w-1.5 bg-border")} />)}
        </div>
        <div className="mt-5 flex items-center justify-between gap-2">
          <Button variant="ghost" size="sm" onClick={close} className="text-muted-foreground">{last ? "Close" : "Skip tour"}</Button>
          <div className="flex items-center gap-2">
            {index > 0 && !last && <Button variant="outline" size="sm" onClick={() => go(-1)}><ArrowLeft aria-hidden /> Back</Button>}
            <Button ref={nextRef} size="sm" onClick={() => go(1)}>
              {index === 0 ? "Start the tour" : last ? "Start exploring" : "Next"} {!last && <ArrowRight aria-hidden />}
            </Button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Restarts the tour from anywhere in the app. */
export function startDemoTour() {
  window.dispatchEvent(new Event(TOUR_START_EVENT));
}
