"use client";

import { useEffect, useRef, useState } from "react";

type Word = { text: string; accent: boolean };

const SEGMENTS: { text: string; accent?: boolean }[] = [
  { text: "Every team database in one fast app. Every AI coding agent kept " },
  { text: "strictly read-only until a human approves.", accent: true },
  { text: " Free, open source, and " },
  { text: "zero data leaving your machine.", accent: true },
];

const WORDS: Word[] = SEGMENTS.flatMap((seg) =>
  seg.text
    .trim()
    .split(/\s+/)
    .map((word) => ({ text: word, accent: Boolean(seg.accent) })),
);

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function TaglineReveal() {
  const sectionRef = useRef<HTMLElement>(null);
  // Default to 1 so SSR, no-JS, and prefers-reduced-motion render every word at full opacity.
  const [progress, setProgress] = useState(1);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reduced.matches) {
      setProgress(1);
      return;
    }

    let inView = false;
    let rafId = 0;

    const measure = () => {
      rafId = 0;
      if (reduced.matches) {
        setProgress(1);
        return;
      }
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const start = vh * 0.88;
      const end = vh * 0.30;
      const next = clamp((start - rect.top) / Math.max(1, start - end), 0, 1);
      setProgress((prev) => (Math.abs(next - prev) > 0.005 ? next : prev));
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(measure);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = Boolean(entry?.isIntersecting);
        if (inView) schedule();
      },
      { rootMargin: "15% 0px 15% 0px", threshold: 0 },
    );

    const onScroll = () => {
      if (inView) schedule();
    };

    const onReducedChange = () => {
      if (reduced.matches) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
        setProgress(1);
      } else {
        schedule();
      }
    };

    observer.observe(el);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    reduced.addEventListener("change", onReducedChange);
    measure();

    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", schedule);
      reduced.removeEventListener("change", onReducedChange);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  const total = WORDS.length;

  return (
    <section
      ref={sectionRef}
      aria-label="Gridbolt overview"
      className="border-t border-rule bg-paper py-12 md:py-24"
    >
      <div className="mx-auto max-w-site px-gutter">
        <div className="max-w-4xl">
          <div className="mb-6 h-px w-10 bg-signal" aria-hidden="true" />
          <p className="text-[clamp(1.65rem,2.6vw+0.8rem,3rem)] font-medium leading-[1.18] tracking-[-0.025em] text-balance text-ink">
            {WORDS.map((word, index) => {
              const startAt = (index / total) * 0.72;
              const local = clamp((progress - startAt) / 0.28, 0, 1);
              const opacity = Number((0.24 + local * 0.76).toFixed(3));
              return (
                <span key={`${word.text}-${index}`}>
                  <span
                    className={`transition-opacity duration-150 motion-reduce:transition-none ${word.accent ? "text-signal" : "text-ink"}`}
                    style={{ opacity }}
                  >
                    {word.text}
                  </span>
                  {index < total - 1 ? " " : null}
                </span>
              );
            })}
          </p>
        </div>
      </div>
    </section>
  );
}
