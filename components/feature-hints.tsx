"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { usePlayer } from "@/components/player-context";
import { useCoveredPage } from "@/lib/site-playback";

type HintStep = {
  target: string;
  title: string;
  detail: string;
};

const VIDEO_STEPS: HintStep[] = [
  {
    target: "only-song-mode",
    title: "Keep it to the music",
    detail: "Only song mode skips the applause and talking between mapped songs.",
  },
  {
    target: "song-list",
    title: "Jump straight to a song",
    detail: "Every title in this set is clickable. Pick one to move the player right to that song.",
  },
  {
    target: "playback-settings",
    title: "Make transitions yours",
    detail: "Adjust the silence and fades between songs whenever you want a smoother—or roomier—listen.",
  },
  {
    target: "timeline-editor",
    title: "Help tune the timeline",
    detail: "If a song starts or ends in the wrong place, open the editor to suggest a correction.",
  },
];

const TIMELINE_STEPS: HintStep[] = [
  {
    target: "timeline-song-picker",
    title: "Work one song at a time",
    detail: "Choose a song here. The player and timestamps below always follow that selection.",
  },
  {
    target: "timeline-playback",
    title: "Listen before changing it",
    detail: "Play the selected clip, then use the scrubber to check where the music really begins and ends.",
  },
  {
    target: "timeline-boundaries",
    title: "Adjust the boundaries",
    detail: "Edit the two timestamps directly or use the small ±5 second nudges. You can submit your correction when it feels right.",
  },
];

const ADVENTURE_SETUP_STEPS: HintStep[] = [
  {
    target: "adventure-options",
    title: "Choose your kind of discovery",
    detail: "Pick individual songs for quick surprises, or full videos for a whole performance at a time.",
  },
  {
    target: "adventure-start",
    title: "Start a fresh queue",
    detail: "This creates a new shuffled run. Nothing is permanent, so you can change it up whenever you want.",
  },
];

const ADVENTURE_PLAY_STEPS: HintStep[] = [
  {
    target: "adventure-play",
    title: "Your first pick is ready",
    detail: "Press play to start listening. The queue will keep the next pick ready for you.",
  },
  {
    target: "playback-settings",
    title: "Set the handoff between songs",
    detail: "Customize the gap and fades here whenever you want to tune the queue—or give each song a little breathing room.",
  },
];

/** The tallest tip, in pixels. */
const CARD_HEIGHT = 264;

function subscribe(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("tiny-office:feature-hints", onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("tiny-office:feature-hints", onStoreChange);
  };
}

function isComplete(storageKey: string) {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(storageKey) === "complete";
  } catch {
    return true;
  }
}

function GuidedHints({
  storageKey,
  steps,
  beforeStepChange,
}: {
  storageKey: string;
  steps: HintStep[];
  beforeStepChange?: (nextStep: number) => void;
}) {
  const complete = useSyncExternalStore(
    subscribe,
    () => isComplete(storageKey),
    () => true,
  );
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const step = steps[stepIndex];
  useCoveredPage(!complete && Boolean(step));

  useEffect(() => {
    if (complete || !step) {
      const resetFrame = window.requestAnimationFrame(() => setTargetRect(null));
      return () => window.cancelAnimationFrame(resetFrame);
    }
    const target = document.querySelector<HTMLElement>(`[data-feature-hint="${step.target}"]`);
    if (!target) return;

    let frameId: number | null = null;
    const updateTargetRect = () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      frameId = window.requestAnimationFrame(() => setTargetRect(target.getBoundingClientRect()));
    };

    target.classList.add(
      "relative",
      "z-[60]",
      "rounded-lg",
      "ring-4",
      "ring-primary",
      "ring-offset-4",
      "ring-offset-background",
    );
    target.scrollIntoView({ behavior: "smooth", block: "center", inline: "nearest" });
    updateTargetRect();
    window.addEventListener("resize", updateTargetRect);
    window.addEventListener("scroll", updateTargetRect, true);

    return () => {
      if (frameId !== null) window.cancelAnimationFrame(frameId);
      window.removeEventListener("resize", updateTargetRect);
      window.removeEventListener("scroll", updateTargetRect, true);
      target.classList.remove(
        "relative",
        "z-[60]",
        "rounded-lg",
        "ring-4",
        "ring-primary",
        "ring-offset-4",
        "ring-offset-background",
      );
    };
  }, [complete, step]);

  // Nothing is shown before the place it points to is known, so the tip never jumps.
  if (complete || !step || !targetRect) return null;

  function finish() {
    try {
      window.localStorage.setItem(storageKey, "complete");
      window.dispatchEvent(new Event("tiny-office:feature-hints"));
    } catch {
      // The guide is a convenience; it should quietly disappear if storage is unavailable.
    }
  }

  function next() {
    const nextStep = stepIndex + 1;
    if (nextStep >= steps.length) {
      finish();
      return;
    }
    beforeStepChange?.(nextStep);
    setStepIndex(nextStep);
  }

  const cardWidth = Math.min(360, window.innerWidth - 32);
  // The player bar stays on top of everything, so the tip keeps clear of it.
  const roomBottom = window.innerHeight - parseFloat(getComputedStyle(document.body).paddingBottom || "0");
  const roomRight = window.innerWidth - parseFloat(getComputedStyle(document.body).paddingRight || "0");
  const isBelow = targetRect.bottom + CARD_HEIGHT + 34 <= roomBottom;
  const isBeside = !isBelow && targetRect.top < CARD_HEIGHT + 34 && (targetRect.right + cardWidth + 34 <= roomRight || targetRect.left >= cardWidth + 34);
  const cardLeft = !isBeside
    ? Math.min(Math.max(16, targetRect.left), roomRight - cardWidth - 16)
    : targetRect.right + cardWidth + 34 <= roomRight ? targetRect.right + 18 : targetRect.left - cardWidth - 18;
  const cardTop = isBeside
    ? `${Math.round(Math.max(16, Math.min(targetRect.top, roomBottom - CARD_HEIGHT - 16)))}px`
    : isBelow
      ? `${Math.round(targetRect.bottom + 18)}px`
      : `max(16px, calc(${Math.round(targetRect.top - 18)}px - 100%))`;

  return (
    <>
      <div className="fixed inset-0 z-50 bg-black/70" aria-hidden="true" />
      <aside
        className="fixed top-0 left-0 z-[70] w-[calc(100%-2rem)] rounded-xl bg-popover p-5 shadow-2xl"
        style={{ width: cardWidth, transform: `translate(${Math.round(cardLeft)}px, ${cardTop})` }}
        aria-live="polite"
        aria-label={`Feature hint ${stepIndex + 1} of ${steps.length}`}
      >
        {!isBeside && <span aria-hidden="true" className={`absolute left-7 h-3 w-3 rotate-45 bg-popover ${isBelow ? "-top-1.5" : "-bottom-1.5"}`} />}
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[14px] font-semibold text-primary">
          Tip {stepIndex + 1} of {steps.length}
        </span>
        <button type="button" onClick={finish} className="min-h-11 px-2 text-[16px] font-semibold text-muted-foreground hover:text-foreground">
          Skip tips
        </button>
      </div>
      <h2 className="text-[25px] leading-tight font-extrabold mt-2">{step.title}</h2>
      <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{step.detail}</p>
      <div className="mt-4 flex justify-end">
        <button type="button" onClick={next} className="inline-flex min-h-11 items-center justify-center rounded-lg bg-primary px-4.5 text-[17px] font-bold text-primary-foreground transition-[transform,opacity] active:scale-[0.97]">
          {stepIndex === steps.length - 1 ? "Done" : "Next tip"}
        </button>
      </div>
      </aside>
    </>
  );
}

export function VideoFeatureHints() {
  const { setOnlySongMode } = usePlayer();

  return (
    <GuidedHints
      storageKey="tiny-office:feature-hints:video-spotlight-v2"
      steps={VIDEO_STEPS}
      beforeStepChange={(nextStep) => {
        // Playback settings live behind only-song mode, so reveal them as the
        // visitor explicitly advances to that note instead of leaving a dead target.
        if (nextStep === 2) setOnlySongMode(true);
      }}
    />
  );
}

export function TimelineFeatureHints() {
  return <GuidedHints storageKey="tiny-office:feature-hints:timeline" steps={TIMELINE_STEPS} />;
}

export function AdventureSetupFeatureHints() {
  return <GuidedHints storageKey="tiny-office:feature-hints:adventure-setup" steps={ADVENTURE_SETUP_STEPS} />;
}

export function AdventurePlayFeatureHints() {
  return <GuidedHints storageKey="tiny-office:feature-hints:adventure-play-spotlight-v2" steps={ADVENTURE_PLAY_STEPS} />;
}
