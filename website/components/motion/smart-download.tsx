"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { detectArch, detectSync, type Arch, type Detected, type Os } from "@/lib/platform";
import { ASSETS, PREVIEW, pub, type AssetKey, type ReleaseAsset } from "@/lib/site";

const SERVER: Detected = { os: "unknown", arch: "unknown", distro: "unknown" };
const noop = () => () => {};
let cached: Detected | null = null;
const snap = () => (cached ??= detectSync());

type PickResult = {
  asset: ReleaseAsset | null;
  label: string;
  caption: string;
  href: string;
  ariaLabel: string;
  isMobile: boolean;
  os: Os;
};

function findAsset(key: AssetKey): ReleaseAsset {
  return ASSETS.find((a) => a.key === key) ?? ASSETS[0];
}

function choose(d: Detected): PickResult {
  const v = PREVIEW.version;
  if (d.os === "mac") {
    if (d.arch === "x86") {
      return {
        asset: null,
        label: "Intel Mac ships in v0.9.0",
        caption: "Preview is Apple Silicon only · Signed Universal macOS ships in v0.9.0.",
        href: PREVIEW.releaseUrl,
        ariaLabel: `Intel Mac builds ship in v0.9.0 — view Gridbolt ${v} releases`,
        isMobile: false,
        os: "mac",
      };
    }
    const asset = findAsset("macArm");
    return {
      asset,
      label: "Download for macOS",
      caption: `v${v} · Apple Silicon (${asset.size}) · Intel ships in v0.9.0`,
      href: asset.href,
      ariaLabel: `Download Gridbolt ${v} for macOS Apple Silicon (${asset.ext}, ${asset.size})`,
      isMobile: false,
      os: "mac",
    };
  }
  if (d.os === "windows") {
    const asset = findAsset("winExe");
    return {
      asset,
      label: "Download for Windows",
      caption: `v${v} · Windows x64 ${asset.ext} (${asset.size}) · MIT, no account`,
      href: asset.href,
      ariaLabel: `Download Gridbolt ${v} for Windows x64 (${asset.ext}, ${asset.size})`,
      isMobile: false,
      os: "windows",
    };
  }
  if (d.os === "linux") {
    if (d.arch === "arm") {
      return {
        asset: null,
        label: "Linux builds are x86_64",
        caption: "Linux preview builds are x86_64 today (.deb, .rpm, .AppImage).",
        href: pub("/#download"),
        ariaLabel: `Linux preview builds are x86_64 today — view all Gridbolt ${v} downloads`,
        isMobile: false,
        os: "linux",
      };
    }
    const asset = d.distro === "rpm" ? findAsset("linuxRpm") : findAsset("linuxDeb");
    const altNote = d.distro === "rpm" ? ".deb & AppImage also available" : ".rpm & AppImage also available";
    return {
      asset,
      label: `Download for Linux (${asset.ext})`,
      caption: `v${v} · ${asset.ext} (${asset.size}) · ${altNote}`,
      href: asset.href,
      ariaLabel: `Download Gridbolt ${v} for Linux x86_64 (${asset.ext}, ${asset.size})`,
      isMobile: false,
      os: "linux",
    };
  }
  if (d.os === "ios" || d.os === "android") {
    return {
      asset: null,
      label: "Get Gridbolt for desktop",
      caption: "Desktop app for macOS, Windows & Linux · MIT, no account",
      href: pub("/#download"),
      ariaLabel: "Get Gridbolt for desktop — jump to macOS, Windows and Linux downloads",
      isMobile: true,
      os: d.os,
    };
  }
  return {
    asset: null,
    label: "Download Gridbolt",
    caption: `v${v} · macOS, Windows & Linux · MIT, no account`,
    href: pub("/#download"),
    ariaLabel: `Download Gridbolt ${v} for macOS, Windows or Linux`,
    isMobile: false,
    os: "unknown",
  };
}

function useDetected(): Detected {
  const d0 = useSyncExternalStore(noop, snap, () => SERVER);
  const [arch, setArch] = useState<Arch>(d0.arch);
  useEffect(() => {
    if (d0.os === "mac" || d0.os === "windows" || d0.os === "linux") {
      let active = true;
      detectArch().then((a) => {
        if (active && a !== "unknown") setArch(a);
      });
      return () => {
        active = false;
      };
    }
  }, [d0.os]);
  return arch === d0.arch ? d0 : { ...d0, arch };
}

function OsGlyph({ os }: { os: Os }) {
  if (os === "mac") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0" fill="currentColor">
        <path d="M11.6 8.5c0-1.6 1.3-2.4 1.4-2.5-.8-1.1-2-1.3-2.4-1.3-1-.1-2 .6-2.5.6-.5 0-1.3-.6-2.2-.6-1.1 0-2.1.6-2.7 1.6-1.2 2-.3 5 .8 6.6.5.8 1.2 1.7 2 1.6.8 0 1.1-.5 2.1-.5s1.2.5 2.1.5c.9 0 1.4-.8 2-1.6.6-.9.9-1.8.9-1.8 0-.1-1.5-.6-1.5-2.6ZM10 3.7c.4-.5.8-1.3.7-2-.6 0-1.5.4-1.9 1-.4.5-.8 1.2-.7 2 .7.1 1.5-.4 1.9-1Z" />
      </svg>
    );
  }
  if (os === "windows") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-3.5 shrink-0" fill="currentColor">
        <path d="M1.5 2.8 7 2v5.3H1.5V2.8Zm6.3-.9 6.7-1v6.4H7.8V1.9ZM1.5 8.1H7v5.3l-5.5-.8V8.1Zm6.3 0h6.7v6.4l-6.7-1V8.1Z" />
      </svg>
    );
  }
  if (os === "linux") {
    return (
      <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="3.5 5 6.5 8 3.5 11" />
        <line x1="8" y1="11" x2="12.5" y2="11" />
      </svg>
    );
  }
  return null;
}

const GROUPS: { os: "mac" | "windows" | "linux"; heading: string }[] = [
  { os: "mac", heading: "macOS" },
  { os: "windows", heading: "Windows" },
  { os: "linux", heading: "Linux" },
];

const btnPrimary =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-md bg-ink text-base font-semibold text-paper transition-[background-color,color,border-color,transform] duration-200 hover:bg-accent hover:text-accent-ink active:scale-[.98] max-sm:min-h-12";

export function SmartDownload({
  variant,
  showCaption = true,
  onNavigate,
}: {
  variant: "compact" | "hero" | "block";
  showCaption?: boolean;
  onNavigate?: () => void;
}) {
  const detected = useDetected();
  const pick = choose(detected);

  if (variant === "compact") {
    return (
      <a
        href={pick.href}
        aria-label={pick.ariaLabel}
        title={pick.ariaLabel}
        className="header-download inline-flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-ink px-4 text-sm font-semibold text-paper transition-colors hover:bg-accent hover:text-accent-ink active:scale-[.98]"
      >
        <OsGlyph os={pick.os} />
        <span>Download</span>
      </a>
    );
  }

  if (variant === "hero") {
    if (pick.isMobile) {
      return (
        <a href={pick.href} aria-label={pick.ariaLabel} className={`${btnPrimary} px-5`}>
          {pick.label}
        </a>
      );
    }

    return (
      <div className="dl-anchor inline-flex shrink-0">
        <a
          href={pick.href}
          aria-label={pick.ariaLabel}
          className={`${btnPrimary} min-w-56 whitespace-nowrap rounded-r-none px-5`}
        >
          <OsGlyph os={pick.os} />
          <span>{pick.label}</span>
        </a>
        <button
          type="button"
          data-needs-js
          popoverTarget="dl-menu"
          aria-label="Other platforms and formats"
          className={`${btnPrimary} w-11 shrink-0 rounded-l-none border-l border-paper/20 px-0 max-sm:w-12`}
        >
          <svg aria-hidden="true" viewBox="0 0 16 16" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4 6 4 4 4-4" />
          </svg>
        </button>
        <div id="dl-menu" popover="auto" aria-label="All Gridbolt installers">
          {GROUPS.map((group, idx) => (
            <div key={group.os} className={idx > 0 ? "mt-2 border-t border-rule pt-2" : ""}>
              <p className="px-3 pb-1 text-xs font-medium text-muted">{group.heading}</p>
              {ASSETS.filter((a) => a.os === group.os).map((asset) => {
                const recommended = pick.asset?.key === asset.key;
                return (
                  <a key={asset.key} href={asset.href} data-recommended={recommended ? "true" : undefined}>
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{asset.label}</span>
                      {recommended ? (
                        <span className="block text-xs font-medium text-signal">Recommended</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted tabular-nums">
                      {asset.ext} · {asset.size}
                    </span>
                  </a>
                );
              })}
            </div>
          ))}
          <div className="mt-2 border-t border-rule pt-2">
            <a href={PREVIEW.releaseUrl} className="text-xs font-medium text-ink-2">
              <span>All releases &amp; SHA256SUMS.txt</span>
              <span aria-hidden="true" className="text-muted">↗</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full sm:w-auto">
      <a
        href={pick.href}
        aria-label={pick.ariaLabel}
        onClick={onNavigate}
        className={`${btnPrimary} w-full px-5 sm:w-auto`}
      >
        <OsGlyph os={pick.os} />
        <span>{pick.label}</span>
      </a>
      {showCaption ? <p className="mt-2.5 text-xs text-muted">{pick.caption}</p> : null}
    </div>
  );
}

export function SmartDownloadCaption() {
  const detected = useDetected();
  const pick = choose(detected);
  return <p className="mt-2.5 text-xs text-muted">{pick.caption}</p>;
}

export function PlatformTable() {
  const detected = useDetected();
  const pick = choose(detected);

  return (
    <div className="mt-6">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Gridbolt {PREVIEW.version} installers for macOS, Windows, and Linux</caption>
        <tbody>
          {GROUPS.map((group) => (
            <FragmentGroup key={group.os} heading={group.heading} assets={ASSETS.filter((a) => a.os === group.os)} recommendedKey={pick.asset?.key ?? null} />
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-xs text-muted">
        Unsigned preview builds. Verify checksums with <code>SHA256SUMS.txt</code> on the{" "}
        <a href={PREVIEW.releaseUrl} className="underline decoration-rule underline-offset-4 hover:text-ink">
          release page
        </a>.
      </p>
    </div>
  );
}

function FragmentGroup({
  heading,
  assets,
  recommendedKey,
}: {
  heading: string;
  assets: ReleaseAsset[];
  recommendedKey: AssetKey | null;
}) {
  return (
    <>
      <tr>
        <th colSpan={3} scope="colgroup" className="pt-4 pb-1.5 text-left text-xs font-medium text-muted">
          {heading}
        </th>
      </tr>
      {assets.map((asset) => {
        const rec = recommendedKey === asset.key;
        return (
          <tr
            key={asset.key}
            data-recommended={rec ? "true" : undefined}
            className={`border-t border-rule ${rec ? "bg-paper-3" : ""}`}
          >
            <th scope="row" className="py-2.5 pr-3 pl-2 text-left font-medium text-ink">
              <span className="block">{asset.label}</span>
              <span className="mt-0.5 block font-mono text-xs font-normal text-muted tabular-nums sm:hidden">
                {asset.ext} · {asset.size}
              </span>
              {rec ? <span className="mt-0.5 block text-xs font-medium text-signal">Recommended</span> : null}
            </th>
            <td className="hidden py-2.5 pr-2 font-mono text-xs whitespace-nowrap text-muted tabular-nums sm:table-cell">
              {asset.ext} · {asset.size}
            </td>
            <td className="py-2.5 pr-2 text-right align-middle whitespace-nowrap">
              <a
                href={asset.href}
                className="font-medium text-ink underline decoration-rule underline-offset-4 hover:decoration-signal"
              >
                Download
              </a>
            </td>
          </tr>
        );
      })}
    </>
  );
}
