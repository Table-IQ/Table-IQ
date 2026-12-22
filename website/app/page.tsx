import { AgentIntegrations } from "@/components/sections/agent-integrations";
import { Comparison } from "@/components/sections/comparison";
import { Demo } from "@/components/sections/demo";
import { Engines } from "@/components/sections/engines";
import { FaqSection } from "@/components/sections/faq";
import { FinalCta } from "@/components/sections/final-cta";
import { Hero } from "@/components/sections/hero";
import { TaglineReveal } from "@/components/sections/tagline-reveal";
import { HowItWorks } from "@/components/sections/how-it-works";
import { Problem } from "@/components/sections/problem";
import { Toolkit } from "@/components/sections/toolkit";
import { WhatYouGet } from "@/components/sections/what-you-get";
import { WhyUs } from "@/components/sections/why-us";
import { JsonLd } from "@/components/blocks/json-ld";
import { pageMeta } from "@/lib/meta";
import { APP_ID, APP_LINE, CREATOR_NAME, DESCRIPTION, DOWNLOAD_URL, FAQ, GITHUB, ORG, PREVIEW, SITE, TITLE, graph } from "@/lib/site";

export const metadata = pageMeta("/", TITLE, DESCRIPTION);

const KEYWORDS = [
  "database client",
  "SQL client",
  "PostgreSQL GUI",
  "MySQL GUI",
  "DuckDB viewer",
  "SQLite browser",
  "MongoDB client",
  "Redis GUI",
  "MCP server firewall",
  "Claude Code MCP",
  "Cursor MCP",
  "TablePlus alternative",
  "DBeaver alternative",
  "open source database workbench",
  "Apache Arrow",
];

const schema = graph(
  {
    "@type": "SoftwareApplication",
    "@id": APP_ID,
    name: "Gridbolt",
    alternateName: ["Gridbolt Workbench", "Gridbolt DB"],
    url: `${SITE}/`,
    applicationCategory: "DeveloperApplication",
    applicationSubCategory: "Database Client & AI-Agent MCP Firewall",
    operatingSystem: "macOS, Windows, Linux",
    softwareVersion: PREVIEW.version,
    isAccessibleForFree: true,
    description: APP_LINE,
    keywords: KEYWORDS.join(", "),
    downloadUrl: DOWNLOAD_URL,
    installUrl: PREVIEW.releaseUrl,
    releaseNotes: PREVIEW.releaseUrl,
    codeRepository: GITHUB,
    sameAs: [GITHUB, "https://github.com/gridbolt"],
    featureList: [
      "One desktop workbench for 43 databases, cloud profiles, and HTTP search/analytics/vector engines",
      "7 native engines (PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB, Redis) with browsing, querying, and staged edits",
      "Fail-closed Rust MCP firewall for Claude Code, Cursor, Codex, OpenCode, and Claude Desktop",
      "43/43 Tier 1 bypasses blocked on live PostgreSQL 16 (log_statement=all) with 0 DB log lines and Bearer 401/Origin 403 auth",
      "Staged agent write approval queue with non-executing EXPLAIN preview and PII column glob masking (redact.rs)",
      "Zero-JSON Apache Arrow IPC streaming with 0.70 ms keyset seek at row 10M on 20M-row PostgreSQL",
      "Persistent per-tab SQL transactions (In Tx) and Rich Cell Drawer for JSON, UUIDs, and timestamps",
      "Built-in BYOK AI (Anthropic, OpenAI, Gemini, OpenRouter) and offline local Ollama with schema-only egress preview",
      "Unlimited tabs and connections under the MIT License with zero accounts, zero CLA, and zero telemetry",
      "Native Apple Silicon macOS (27.4 MB DMG), Windows x64 (.exe), and Linux x86_64 (.deb, .rpm, .AppImage) builds",
    ],
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    license: "https://opensource.org/licenses/MIT",
    image: `${SITE}/img/og.png`,
    author: { "@id": ORG["@id"] },
    maintainer: { "@type": "Person", name: CREATOR_NAME, url: ORG.url },
  },
  {
    "@type": "HowTo",
    name: "Connect, query, and guard AI coding agents with Gridbolt",
    description: "Set up Gridbolt to browse 43 databases and give AI coding assistants safe, read-only or human-approved access over loopback MCP.",
    step: [
      {
        "@type": "HowToStep",
        position: 1,
        name: "Connect in seconds",
        text: "Paste a connection URL, import from TablePlus or DBeaver, launch a 1-click Playground DB, open a local SQLite or DuckDB file, or tunnel over SSH.",
      },
      {
        "@type": "HowToStep",
        position: 2,
        name: "Browse and write SQL",
        text: "Open unlimited tabs with keyset paging over Apache Arrow IPC, pin transactions in dedicated In Tx tabs, and inspect JSON or timestamps in the Rich Cell Drawer.",
      },
      {
        "@type": "HowToStep",
        position: 3,
        name: "Review edits and agent calls",
        text: "Stage edits into an explicit BEGIN ... COMMIT preview (Cmd+S), and share selected connections over loopback MCP with read-only defaults, PII masking, and live Activity logs.",
      },
    ],
  },
  { "@type": "WebSite", "@id": `${SITE}/#site`, url: `${SITE}/`, name: "Gridbolt", publisher: { "@id": ORG["@id"] } },
  { "@type": "FAQPage", mainEntity: FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
);

export default function Home() {
  return (
    <>
      <JsonLd data={schema} />
      <Hero />
      <TaglineReveal />
      <AgentIntegrations />
      <WhyUs />
      <Demo />
      <WhatYouGet />
      <Comparison />
      <HowItWorks />
      <Problem />
      <Toolkit />
      <Engines />
      <FaqSection />
      <FinalCta />
    </>
  );
}
