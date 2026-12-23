"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

export type DemoClip = {
  id: string;
  num: string;
  shortLabel: string;
  title: string;
  caption: string;
  poster: string;
  mp4: string;
};

export function DemoCinema({ clips }: { clips: DemoClip[] }) {
  const [activeId, setActiveId] = useState(clips[0]?.id ?? "");
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(false);
  const [nearView, setNearView] = useState(false);
  const [docVisible, setDocVisible] = useState(true);

  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const activeIndex = Math.max(
    0,
    clips.findIndex((c) => c.id === activeId),
  );
  const active = clips[activeIndex] ?? clips[0];

  // Default to paused when the visitor prefers reduced motion.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) setPaused(true);

    const onMotionChange = () => {
      if (mq.matches) setPaused(true);
    };
    const onVisibility = () => {
      setDocVisible(!document.hidden);
    };

    mq.addEventListener("change", onMotionChange);
    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();

    return () => {
      mq.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // Pre-warm posters and lightweight MP4s just before #demo scrolls into view.
  useEffect(() => {
    const el = stageRef.current;
    if (!el || nearView) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNearView(true);
        observer.disconnect();
      },
      { rootMargin: "450px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [nearView]);

  // Only advance playback while the stage is on screen.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.1 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Keep the active <video> playback strictly synced to user pause, visibility, and active clip.
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !nearView) return;
    if (!paused && inView && docVisible) {
      video.play().catch(() => {
        /* Browser autoplay policy blocked playback; user can press Play clip. */
      });
    } else {
      video.pause();
    }
  }, [active.id, paused, inView, nearView, docVisible]);

  function selectClip(id: string) {
    setNearView(true);
    setActiveId(id);
  }

  function togglePlayback() {
    const video = videoRef.current;
    if (paused) {
      setNearView(true);
      setPaused(false);
      video?.play().catch(() => {});
    } else {
      setPaused(true);
      video?.pause();
    }
  }

  function onTabKey(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const last = clips.length - 1;
    const next = {
      ArrowDown: i === last ? 0 : i + 1,
      ArrowRight: i === last ? 0 : i + 1,
      ArrowUp: i === 0 ? last : i - 1,
      ArrowLeft: i === 0 ? last : i - 1,
      Home: 0,
      End: last,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    tabRefs.current[next]?.focus();
    selectClip(clips[next].id);
  }

  return (
    <div ref={stageRef} className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
      <div
        role="tablist"
        aria-label="Demo chapters"
        className="flex flex-nowrap gap-2 overflow-x-auto pb-1 lg:col-span-4 lg:flex-col lg:overflow-visible lg:pb-0"
      >
        {clips.map((clip, i) => {
          const selected = clip.id === active.id;
          return (
            <button
              key={clip.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              id={`demo-tab-${clip.id}`}
              role="tab"
              type="button"
              aria-selected={selected}
              aria-controls={`demo-panel-${clip.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectClip(clip.id)}
              onKeyDown={(e) => onTabKey(e, i)}
              className={`group flex shrink-0 flex-col justify-center rounded-card border px-4 py-3 text-left transition-colors lg:flex-1 lg:p-4 ${
                selected
                  ? "border-signal bg-paper text-ink"
                  : "border-rule bg-paper/60 text-ink-2 hover:border-ink-2/50 hover:bg-paper hover:text-ink"
              }`}
            >
              <span className="flex items-center justify-between gap-2 whitespace-nowrap lg:whitespace-normal">
                <span className="flex items-center gap-2 lg:gap-2.5">
                  <span
                    className={`font-mono text-xs tabular-nums ${
                      selected ? "text-signal" : "text-muted"
                    }`}
                  >
                    {clip.num}
                  </span>
                  <span className="text-sm font-medium">{clip.shortLabel}</span>
                </span>
                {selected ? (
                  <span
                    aria-hidden="true"
                    className="size-1.5 shrink-0 rounded-full bg-signal"
                  />
                ) : null}
              </span>
              <span className="mt-1.5 hidden pl-6 text-xs leading-relaxed text-muted lg:line-clamp-2">
                {clip.caption}
              </span>
            </button>
          );
        })}
      </div>

      <div
        id={`demo-panel-${active.id}`}
        role="tabpanel"
        aria-labelledby={`demo-tab-${active.id}`}
        className="flex flex-col overflow-hidden rounded-card border border-rule bg-paper lg:col-span-8"
      >
        <div className="flex items-center justify-between gap-3 border-b border-rule bg-paper-2 px-4 py-2.5">
          <div className="min-w-0 truncate">
            <span className="font-mono text-xs text-signal tabular-nums">
              {active.num} / 0{clips.length}
            </span>
            <span className="mx-2 text-rule" aria-hidden="true">
              ·
            </span>
            <span className="text-xs font-medium text-ink">{active.title}</span>
          </div>
          <button
            type="button"
            onClick={togglePlayback}
            className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-pill border border-rule bg-paper px-2.5 font-mono text-xs font-medium text-ink-2 transition-colors hover:border-ink-2 hover:text-ink"
          >
            {paused ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="size-2.5"
                fill="currentColor"
              >
                <path d="M2.5 1.8 10 6l-7.5 4.2V1.8Z" />
              </svg>
            ) : (
              <svg
                aria-hidden="true"
                viewBox="0 0 12 12"
                className="size-2.5"
                fill="currentColor"
              >
                <rect x="2" y="1.8" width="2.75" height="8.4" rx="0.5" />
                <rect x="7.25" y="1.8" width="2.75" height="8.4" rx="0.5" />
              </svg>
            )}
            <span>{paused ? "Play clip" : "Pause clip"}</span>
          </button>
        </div>

        <div className="relative bg-paper-3">
          <video
            key={`${active.id}-${nearView ? "1" : "0"}`}
            ref={videoRef}
            width={1280}
            height={760}
            loop
            muted
            playsInline
            poster={nearView ? active.poster : undefined}
            preload={nearView ? "metadata" : "none"}
            {...({ loading: "lazy" } as Record<string, string>)}
            className="aspect-[16/9.5] w-full bg-paper-3 object-cover"
            aria-label={active.title}
          >
            {nearView ? <source src={active.mp4} type="video/mp4" /> : null}
          </video>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule px-4 py-3 lg:justify-end">
          <p className="text-xs text-ink-2 lg:hidden">{active.caption}</p>
          <div aria-hidden="true" className="flex items-center gap-1.5">
            {clips.map((c) => (
              <span
                key={c.id}
                className={`h-1 rounded-full transition-all ${
                  c.id === active.id ? "w-6 bg-signal" : "w-2 bg-rule"
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
