"use client";

import { useEffect, useRef, useState } from "react";

export type DemoStep = {
  title: string;
  body: string;
  /** Second in the demo video where this step starts. */
  start: number;
};

/**
 * The demo video with its steps in a row underneath, joined by arrows. The step the video is showing is
 * highlighted; choosing a step jumps the video to it. With reduced motion the video
 * does not autoplay and a step only seeks.
 */
export function HowItWorks({
  steps,
  src,
  poster,
  label,
}: {
  steps: readonly DemoStep[];
  src: string;
  poster: string;
  label: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);
  // Read once on mount; no render depends on it.
  const autoplay = useRef(false);

  useEffect(() => {
    autoplay.current = !window.matchMedia("(prefers-reduced-motion: reduce)")
      .matches;
    if (autoplay.current) void video.current?.play().catch(() => {});
  }, []);

  function onTimeUpdate() {
    const t = video.current?.currentTime ?? 0;
    let current = 0;
    steps.forEach((s, i) => {
      if (t >= s.start) current = i;
    });
    setActive(current);
  }

  function show(i: number) {
    const v = video.current;
    setActive(i);
    if (!v) return;
    v.currentTime = steps[i].start;
    if (autoplay.current) void v.play().catch(() => {});
  }

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex flex-col gap-2">
        <video
          ref={video}
          className="w-full rounded-lg border border-neutral-200 dark:border-neutral-800"
          src={src}
          poster={poster}
          muted
          loop
          playsInline
          preload="metadata"
          onTimeUpdate={onTimeUpdate}
          aria-label={label}
        />
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          A real run on a local model (qwen3:8b with Ollama), sped up. The
          posting and the CV are fictional.
        </p>
      </div>
      <ol className="flex flex-col items-stretch gap-1 sm:flex-row sm:items-stretch sm:gap-0">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className="flex flex-col items-stretch sm:flex-1 sm:flex-row"
          >
            {i > 0 && (
              <span
                aria-hidden
                className="flex items-center justify-center px-1 text-neutral-400 sm:px-2"
              >
                <span className="sm:hidden">↓</span>
                <span className="hidden sm:inline">→</span>
              </span>
            )}
            <button
              type="button"
              onClick={() => show(i)}
              aria-current={active === i ? "step" : undefined}
              className={`flex w-full flex-col gap-0.5 rounded-lg border px-3 py-2 text-left transition-colors ${
                active === i
                  ? "border-neutral-900 dark:border-neutral-100"
                  : "border-neutral-200 hover:border-neutral-400 dark:border-neutral-800 dark:hover:border-neutral-600"
              }`}
            >
              <span className="text-sm font-medium">
                <span className="mr-1.5 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                  {i + 1}
                </span>
                {step.title}
              </span>
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                {step.body}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
