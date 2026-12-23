// Canonical source for brand, availability, metadata and FAQ data across pages and JSON-LD.
// Default targets free GitHub Pages; set NEXT_PUBLIC_SITE_URL=https://gridbolt.dev when attaching a custom domain.
export const SITE = (process.env.NEXT_PUBLIC_SITE_URL || "https://gridbolt.github.io/gridbolt").replace(/\/$/, "");
export const BASE_PATH = (() => {
  try {
    const p = new URL(SITE).pathname.replace(/\/$/, "");
    return p === "/" ? "" : p;
  } catch {
    return "";
  }
})();
/** Prefix a root-relative public asset/URL path with `BASE_PATH` for raw HTML tags (`<img>`, `<source>`, `<video>`, `<link>`, raw `<a>`). Do NOT use on Next.js `<Link>`, which applies `basePath` automatically. */
export function pub(path: string): string {
  if (!BASE_PATH || !path.startsWith("/") || path.startsWith("//")) return path;
  if (path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
  return `${BASE_PATH}${path}`;
}
const GITHUB_REPO = (process.env.NEXT_PUBLIC_GITHUB_REPO || "gridbolt/gridbolt").replace(/^\/|\/$/g, "");
export const GITHUB = `https://github.com/${GITHUB_REPO}`;
export const CREATOR_URL = "https://github.com/RudreshNarwal";
export const CREATOR_NAME = "Rudresh Narwal";
export const NAME = "Gridbolt";

const SIZES: Record<string, number> = (() => {
  try {
    const parsed = JSON.parse(process.env.NEXT_PUBLIC_RELEASE_ASSETS || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
})();
const mb = (file: string, fallback: number) => {
  const raw = SIZES[file];
  const bytes = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : fallback;
  return `${(bytes / 1048576).toFixed(1)} MB`;
};

export type AssetKey = "macArm" | "winExe" | "winMsi" | "linuxDeb" | "linuxRpm" | "linuxAppImage";
export type ReleaseAsset = {
  key: AssetKey;
  os: "mac" | "windows" | "linux";
  label: string;
  ext: string;
  file: string;
  size: string;
  href: string;
};

// Production deploys pass NEXT_PUBLIC_PREVIEW_VERSION; literal is the fallback for local/PR builds.
const PREVIEW_VERSION = process.env.NEXT_PUBLIC_PREVIEW_VERSION || "0.8.19";
const dl = (file: string) => `${GITHUB}/releases/download/preview-v${PREVIEW_VERSION}/${file}`;
export const PREVIEW = {
  version: PREVIEW_VERSION,
  tag: `preview-v${PREVIEW_VERSION}`,
  releaseUrl: `${GITHUB}/releases/tag/preview-v${PREVIEW_VERSION}`,
  platform: "Apple Silicon macOS, Windows x64 & Linux x86_64",
};
export const ASSETS: ReleaseAsset[] = ([
  { key: "macArm", os: "mac", label: "macOS · Apple Silicon", ext: ".dmg", file: `Gridbolt_${PREVIEW_VERSION}_aarch64.dmg`, size: mb(`Gridbolt_${PREVIEW_VERSION}_aarch64.dmg`, 28112006) },
  { key: "winExe", os: "windows", label: "Windows x64 · Installer", ext: ".exe", file: `Gridbolt_${PREVIEW_VERSION}_x64-setup.exe`, size: mb(`Gridbolt_${PREVIEW_VERSION}_x64-setup.exe`, 20575972) },
  { key: "winMsi", os: "windows", label: "Windows x64 · MSI for managed IT", ext: ".msi", file: `Gridbolt_${PREVIEW_VERSION}_x64_en-US.msi`, size: mb(`Gridbolt_${PREVIEW_VERSION}_x64_en-US.msi`, 30003200) },
  { key: "linuxDeb", os: "linux", label: "Linux x86_64 · Debian, Ubuntu", ext: ".deb", file: `Gridbolt_${PREVIEW_VERSION}_amd64.deb`, size: mb(`Gridbolt_${PREVIEW_VERSION}_amd64.deb`, 33323284) },
  { key: "linuxRpm", os: "linux", label: "Linux x86_64 · Fedora, RHEL, openSUSE", ext: ".rpm", file: `Gridbolt-${PREVIEW_VERSION}-1.x86_64.rpm`, size: mb(`Gridbolt-${PREVIEW_VERSION}-1.x86_64.rpm`, 33326295) },
  { key: "linuxAppImage", os: "linux", label: "Linux x86_64 · Any distro", ext: ".AppImage", file: `Gridbolt_${PREVIEW_VERSION}_amd64.AppImage`, size: mb(`Gridbolt_${PREVIEW_VERSION}_amd64.AppImage`, 107887096) },
] as const).map((asset) => ({ ...asset, href: dl(asset.file) }));
export const MAC_DMG_SIZE = ASSETS[0].size;
export const DOWNLOAD_URL = PREVIEW.releaseUrl;
export const PLATFORM_STATUS = "Apple Silicon macOS, Windows x64 & Linux x86_64 preview live · Signed Universal macOS in v0.9.0.";
export const OPTIN = {
  provider: (process.env.NEXT_PUBLIC_OPTIN_PROVIDER || "") as "buttondown" | "formspree" | "supabase" | "cloudflare" | "",
  endpoint: process.env.NEXT_PUBLIC_OPTIN_ENDPOINT || "",
};

export const DEMOS = [
  { id: "argo", title: "Narrated MCP walkthrough", maker: "Argo", src: pub("/video/tableiq-argo-mcp-56s.mp4"), poster: pub("/video/tableiq-argo-poster.webp"), captions: pub("/video/tableiq-argo.vtt"), duration: 56, description: "Connect an agent via MCP, inspect every SQL call in Activity, and verify the returned rows manually." },
];

export const TITLE = "Gridbolt | Multi-Database Workbench & AI-Agent Firewall";
export const DESCRIPTION =
  "MIT open-source Rust + Arrow workbench: PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB & Redis natively, 26 compatible products and 10 read-only HTTP engines. Fail-closed MCP guard on 17 engines.";
export const APP_LINE =
  "Gridbolt is a fast, MIT open-source Rust and Apache Arrow database workbench covering PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB, Redis, 26 compatible wire/cloud profiles and 10 read-only search/analytics/vector engines, with a fail-closed local MCP firewall for coding agents.";
export const OG_ALT = "Gridbolt: Fast Rust + Arrow Database Workbench & AI-Agent Firewall across PostgreSQL, MySQL, SQLite, DuckDB, SQL Server, MongoDB, Redis, ClickHouse and 35 more.";

export const NAV = [
  { href: "/#firewall", label: "Firewall" },
  { href: "/#architecture", label: "Architecture" },
  { href: "/#demo", label: "Demo" },
  { href: "/#compare", label: "Compare" },
  { href: "/#engines", label: "Engines" },
];

export type Faq = { q: string; a: string; link?: { text: string; href: string } };

// Exactly 7 questions used by both visible FAQ and FAQPage JSON-LD.
export const FAQ: Faq[] = [
  { q: "What is Gridbolt?", a: "Gridbolt is a fast, MIT open-source Rust and Apache Arrow database workbench. It supports PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB and Redis natively, plus 26 Postgres/MySQL-compatible products and 10 read-only HTTP analytics, search and vector engines. Its local MCP server lets coding agents query only shared connections through a fail-closed Rust guard." },
  { q: "Is Gridbolt really free and MIT licensed?", a: "Yes. Gridbolt application code is MIT licensed with no CLA required, no tab limits, no engine paywalls and no device-count caps. Third-party fonts, icons and dependencies keep their upstream notices.", link: { text: "third-party notices", href: "/license#third-party" } },
  { q: "How does the AI-agent firewall protect my database?", a: "The loopback MCP server (127.0.0.1) verifies bearer tokens in constant time, rejects browser Origin headers against DNS rebinding, enforces explicit per-connection allowlists, and runs queries through fail-closed SQL, MongoDB and Redis guards paired with engine-native read-only transactions and DuckDB configuration locks. Agent access covers 17 of 43 engines today." },
  { q: "Which platforms are supported?", a: `Gridbolt v${PREVIEW.version} preview builds for Apple Silicon macOS (.dmg), Windows x64 (.exe, .msi), and Linux x86_64 (.deb, .rpm, .AppImage) are live on GitHub Releases. Signed Universal macOS releases ship in v0.9.0 via Access Labs Private Limited Developer ID.` },
  { q: "Does my data leave my machine?", a: "Gridbolt connects straight to your databases or through your SSH bastion, with zero required accounts or product telemetry and credentials stored in the OS keychain. When you invoke BYOK AI or an external coding agent via MCP, the context returned to that tool follows its configured model provider's policy. An optional, opt-out check queries api.github.com for new release versions with zero installation identity." },
  { q: "Which AI providers and coding agents work?", a: "Use built-in BYOK AI with Anthropic, OpenAI, Gemini, OpenRouter or local Ollama, and connect Claude Code, Cursor, Codex, OpenCode or Claude Desktop through the built-in loopback MCP server. No Gridbolt account or AI credit resale required." },
  { q: "Can I use it alongside TablePlus or DBeaver?", a: "Yes. Gridbolt keeps unlimited SQL/table tabs and all supported engines free. Check docs/ENGINES.md for exact per-engine capabilities, cancellation support, session semantics, Beta statuses and MCP reach before migrating production workflows.", link: { text: "Engine matrix", href: `${GITHUB}/blob/main/docs/ENGINES.md` } },
];

export const ORG = {
  "@type": "Person",
  "@id": `${CREATOR_URL}#person`,
  name: CREATOR_NAME,
  url: CREATOR_URL,
};
export const APP_ID = `${SITE}/#app`;

export function graph(...nodes: object[]) {
  return { "@context": "https://schema.org", "@graph": [ORG, ...nodes] };
}

export type Story = { name: string; from: string; quote: string };

export function breadcrumbs(items: [string, string][]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })),
  };
}
