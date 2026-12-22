import type { Metadata } from "next";
import { APP_ID, NAME, OG_ALT, ORG, SITE, breadcrumbs, graph } from "@/lib/site";

// Next replaces (does not merge) openGraph/twitter per page, so every page gets the full set here.
export function pageMeta(route: string, title: string, description: string): Metadata {
  const normalized = route === "/" ? "/" : `${route.replace(/\/$/, "")}/`;
  const url = `${SITE}${normalized}`;
  const mdUrl = `${SITE}${route === "/" ? "/index" : route.replace(/\/$/, "")}.md`;
  const image = { url: `${SITE}/img/og.png`, width: 1200, height: 630, alt: OG_ALT };
  return {
    title, description,
    applicationName: NAME,
    category: "Developer Tools",
    authors: [{ name: ORG.name, url: ORG.url }],
    creator: ORG.name,
    keywords: [
      "database client", "SQL client", "PostgreSQL GUI", "MySQL GUI", "DuckDB viewer",
      "SQLite browser", "MongoDB client", "Redis GUI", "MCP server firewall",
      "Claude Code MCP", "Cursor MCP", "TablePlus alternative", "DBeaver alternative",
      "open source database workbench", "Apache Arrow",
    ],
    alternates: { canonical: url, types: { "text/markdown": mdUrl } },
    openGraph: { type: "website", siteName: NAME, url, title, description, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export function guideSchema(route: string, headline: string, description: string) {
  const normalized = `${route.replace(/\/$/, "")}/`;
  const url = `${SITE}${normalized}`;
  return graph(
    { "@type": "TechArticle", headline, url, description, about: { "@id": APP_ID }, author: { "@id": ORG["@id"] }, publisher: { "@id": ORG["@id"] } },
    breadcrumbs([["Gridbolt", `${SITE}/`], ["Guides", `${SITE}/#guides`], [headline, url]]),
  );
}
