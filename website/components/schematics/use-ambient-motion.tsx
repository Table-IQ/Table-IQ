"use client";

import { useEffect, type RefObject } from "react";

/**
 * Calm continuous ambient motion controller for inline SVG schematics.
 * Sets `data-ambient="running"` only while the element is in the viewport,
 * the document tab is visible, the user has not clicked Pause, and
 * `prefers-reduced-motion: reduce` is not enabled.
 */
export function useAmbientMotion(root: RefObject<HTMLElement | null>, paused: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!el) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;

    const sync = () => {
      const active = inView && !paused && !document.hidden && !reduced.matches;
      el.dataset.ambient = active ? "running" : "paused";
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = Boolean(entry?.isIntersecting);
        sync();
      },
      { threshold: 0.05 },
    );

    observer.observe(el);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
    sync();

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      reduced.removeEventListener("change", sync);
    };
  }, [root, paused]);
}

/**
 * WCAG 2.2.2 Pause/Play control for continuous ambient SVG schematics.
 * Label toggles between Pause and Play without setting `aria-pressed`.
 */
export function AmbientPauseButton({
  paused,
  onToggle,
  label = "schematic",
}: {
  paused: boolean;
  onToggle: () => void;
  label?: string;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={paused ? `Play ${label} animation` : `Pause ${label} animation`}
      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-pill border border-rule bg-paper-2 px-2.5 font-mono text-[11px] font-medium text-ink-2 transition-colors hover:border-ink-2 hover:text-ink"
    >
      {paused ? (
        <svg aria-hidden="true" viewBox="0 0 12 12" className="size-2.5" fill="currentColor">
          <path d="M2.5 1.8 10 6l-7.5 4.2V1.8Z" />
        </svg>
      ) : (
        <svg aria-hidden="true" viewBox="0 0 12 12" className="size-2.5" fill="currentColor">
          <rect x="2" y="1.8" width="2.75" height="8.4" rx="0.5" />
          <rect x="7.25" y="1.8" width="2.75" height="8.4" rx="0.5" />
        </svg>
      )}
      <span>{paused ? "Play" : "Pause"}</span>
    </button>
  );
}
