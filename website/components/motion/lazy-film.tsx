"use client";

import { useEffect, useRef, useState } from "react";

export type LazyFilmProps = {
  title: string;
  src: string;
  poster: string;
  captions: string;
};

// Defers poster and metadata until near the viewport, with an IntersectionObserver fallback
// for browsers that do not yet implement native <video loading="lazy"> (Safari / Firefox).
export function LazyFilm({ title, src, poster, captions }: LazyFilmProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [posterUrl, setPosterUrl] = useState<string | undefined>(undefined);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (Object.hasOwn(HTMLMediaElement.prototype, "loading")) {
      setPosterUrl(poster);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setPosterUrl(poster);
        observer.disconnect();
      },
      { rootMargin: "300px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [poster]);

  return (
    <video
      ref={ref}
      controls
      playsInline
      width={1280}
      height={720}
      preload="none"
      poster={posterUrl}
      {...({ loading: "lazy" } as Record<string, string>)}
      className="aspect-video w-full rounded-card border border-rule bg-paper-3"
      aria-label={title}
    >
      <source src={src} type="video/mp4" />
      <track kind="captions" src={captions} srcLang="en" label="English" default />
      <p>
        Your browser cannot play this recording. <a href={src}>Download the demo video</a>.
      </p>
    </video>
  );
}

// Mounts the full walkthrough <video> only once the user opens <details>, so zero poster
// or media bytes are requested while the disclosure stays closed on homepage load.
export function WalkthroughDisclosure({ film }: { film: LazyFilmProps }) {
  const [opened, setOpened] = useState(false);

  return (
    <details
      className="group mt-8 overflow-hidden rounded-card border border-rule bg-paper"
      onToggle={(e) => {
        if (e.currentTarget.open) setOpened(true);
      }}
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 bg-paper-2 px-4 py-3 text-sm font-medium text-ink marker:content-none [&::-webkit-details-marker]:hidden">
        <span>
          Watch full narrated walkthrough{" "}
          <span className="ml-1 font-mono text-xs font-normal text-muted">(captions enabled)</span>
        </span>
        <span aria-hidden="true" className="text-xl text-muted transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="border-t border-rule p-3 md:p-4">
        {opened ? (
          <LazyFilm {...film} />
        ) : (
          <noscript>
            <a href={film.src} className="underline underline-offset-4">
              Download the walkthrough video
            </a>
          </noscript>
        )}
      </div>
    </details>
  );
}
