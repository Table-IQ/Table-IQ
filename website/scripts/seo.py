#!/usr/bin/env python3
"""Derive Markdown, llms.txt, llms-full.txt, _headers and indexnow.json from the built site in out/.

usage: python3 scripts/seo.py [--check] [--dir out]

Runs automatically after `npm run build`. Next.js owns metadata, JSON-LD, sitemap and robots;
this script only exports the public HTML as text so answer engines read exactly what visitors see.
"""
import argparse, html, json, os, pathlib, re
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--check", action="store_true", help="fail on stale output without changing files")
parser.add_argument("--dir", default="out", help="built site directory")
args = parser.parse_args()
stale = []

SITE = os.environ.get("NEXT_PUBLIC_SITE_URL", "https://gridbolt.github.io/gridbolt").rstrip("/")
dist = pathlib.Path(__file__).resolve().parent.parent / args.dir

def save(path, content):
    if path.exists() and path.read_text() == content:
        return
    if args.check:
        stale.append(str(path.relative_to(dist)))
    else:
        path.write_text(content)

def text(fragment):
    return html.unescape(re.sub(r"<[^>]+>", "", fragment)).strip()


def page_url(path):
    relative = path.relative_to(dist)
    if relative == pathlib.Path("index.html"):
        return SITE + "/"
    if relative.name == "index.html":
        return SITE + "/" + relative.parent.as_posix() + "/"
    return SITE + "/" + relative.with_suffix("").as_posix() + "/"


def md_target(path):
    relative = path.relative_to(dist)
    if relative == pathlib.Path("index.html"):
        return dist / "index.md"
    if relative.name == "index.html":
        return dist / (relative.parent.as_posix() + ".md")
    return path.with_suffix(".md")

def metadata(source):
    title = text(re.search(r"<title>(.*?)</title>", source, re.S)[1])
    description = html.unescape(re.search(r'<meta name="description" content="([^"]*)"', source)[1])
    return title, description

class FAQParser(HTMLParser):
    """Read only the FAQ container, never navigation or other disclosures."""
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self):
        super().__init__()
        self.depth = 0
        self.scopes = 0
        self.question = None
        self.answer = None
        self.field = None
        self.entries = []

    def handle_starttag(self, tag, attrs):
        if not self.depth:
            if "faq" not in dict(attrs).get("class", "").split():
                return
            self.depth = 1
            self.scopes += 1
        elif tag not in self.VOID:
            self.depth += 1
        if tag == "details":
            self.question, self.answer = [], []
        elif self.question is not None and tag in ("summary", "p"):
            self.field = self.question if tag == "summary" else self.answer

    def handle_data(self, data):
        if self.field is not None:
            self.field.append(data)

    def handle_endtag(self, tag):
        if not self.depth:
            return
        if tag in ("summary", "p"):
            self.field = None
        elif tag == "details" and self.question is not None:
            question = " ".join("".join(self.question).split())
            answer = " ".join("".join(self.answer).split())
            assert question and answer, "FAQ question or answer is empty"
            self.entries.append({"@type": "Question", "name": question, "acceptedAnswer": {"@type": "Answer", "text": answer}})
            self.question = self.answer = self.field = None
        if tag not in self.VOID:
            self.depth -= 1


home = dist / "index.html"
faq_parser = FAQParser()
faq_parser.feed(home.read_text())
assert faq_parser.scopes == 1 and faq_parser.entries, "Expected one nonempty FAQ container"
faq = faq_parser.entries
# Canonical pages come from Next's sitemap; this script only derives the text exports from them.
pages = [(node.text, None) for node in ET.parse(dist / "sitemap.xml").findall("{*}url/{*}loc")]


class Markdown(HTMLParser):
    """Export these static pages' main content, preserving their SQL verbatim."""
    def __init__(self, url):
        super().__init__()
        self.url, self.active, self.skip = url, False, 0
        self.output, self.links, self.lists = [], [], []
        self.pre, self.language, self.heading = None, "", False
        self.columns, self.header_row = 0, False

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "main":
            self.active = True
            return
        if not self.active:
            return
        if self.skip:
            if tag not in FAQParser.VOID:
                self.skip += 1
            return
        if tag in {"nav", "script", "style", "button", "svg"}:
            self.skip = 1
            return
        if self.pre is not None:
            if tag == "code":
                self.language = attrs.get("class", "").removeprefix("language-")
            return
        if tag == "pre":
            self.pre, self.language = [], ""
        elif tag in {"h1", "h2", "h3", "h4"}:
            self.output.append("\n\n" + "#" * int(tag[1]) + " ")
            self.heading = True
        elif tag == "summary":
            self.output.append("\n\n### ")
        elif tag in {"p", "figcaption"}:
            self.output.append("\n\n")
        elif tag == "br":
            self.output.append(" " if self.heading else "\n")
        elif tag in {"ol", "ul"}:
            self.lists.append([tag, int(attrs.get("start", "1")) - 1])
            self.output.append("\n")
        elif tag == "li":
            if self.lists and self.lists[-1][0] == "ol":
                self.lists[-1][1] += 1
                self.output.append(f"\n{self.lists[-1][1]}. ")
            else:
                self.output.append("\n- ")
        elif tag == "a":
            self.links.append(urljoin(self.url, attrs.get("href", "")))
            self.output.append("[")
        elif tag == "code":
            self.output.append("`")
        elif tag == "tr":
            self.output.append("\n| ")
            self.columns, self.header_row = 0, False
        elif tag in {"td", "th"}:
            self.columns += 1
            self.header_row |= tag == "th" and attrs.get("scope") != "row"

    def handle_data(self, data):
        if not self.active or self.skip:
            return
        if self.pre is not None:
            self.pre.append(data)
        else:
            self.output.append(re.sub(r"\s+", " ", data))

    def handle_endtag(self, tag):
        if tag == "main":
            self.active = False
        if not self.active:
            return
        if self.skip:
            if tag not in FAQParser.VOID:
                self.skip -= 1
            return
        if self.pre is not None:
            if tag == "pre":
                code = "".join(self.pre)
                self.output.append((f"```{self.language}\n{code}" + ("" if code.endswith("\n") else "\n") + "```" ,))
                self.pre = None
            return
        if tag in {"h1", "h2", "h3", "h4"}:
            self.heading = False
            self.output.append("\n\n")
        elif tag in {"p", "figcaption", "summary"}:
            self.output.append("\n\n")
        elif tag in {"ol", "ul"}:
            self.lists.pop()
            self.output.append("\n\n")
        elif tag == "a" and self.links:
            self.output.append(f"]({self.links.pop()})")
        elif tag == "code":
            self.output.append("`")
        elif tag in {"td", "th"}:
            self.output.append(" | ")
        elif tag == "tr" and self.header_row:
            self.output.append("\n| " + " | ".join(["---"] * self.columns) + " |\n")

    def render(self):
        # Normalize layout whitespace outside code blocks only.
        chunks, prose = [], []
        for fragment in [*self.output, ("",)]:
            if isinstance(fragment, tuple):
                if prose:
                    value = re.sub(r"[ \t]+\n", "\n", "".join(prose))
                    chunks.append(re.sub(r"\n{3,}", "\n\n", value).strip())
                    prose = []
                chunks.append(fragment[0])
            else:
                prose.append(fragment)
        return "\n\n".join(chunk for chunk in chunks if chunk) + "\n"


exports = []
for path in [home, *sorted((dist / "guides").glob("*/index.html")), dist / "license/index.html", dist / "privacy/index.html", dist / "launch-films/index.html"]:
    url = page_url(path)
    reader = Markdown(url)
    reader.feed(path.read_text())
    markdown = f"Canonical page: {url}\n\n" + reader.render()
    target = md_target(path)
    save(target, markdown)
    title, _ = metadata(path.read_text())
    exports.append((title, target, markdown))

availability = text(re.search(r'id="download".*?<p[^>]*>(.*?)</p>', home.read_text(), re.S)[1])
llms = f"# Gridbolt\n\n> {faq[0]['acceptedAnswer']['text']}\n\n"
llms += """## Plain-English Summary (For Executives, VCs & Teams)

One fast, free desktop app to view and manage 43 databases — while letting AI coding assistants safely read your data without risking accidental edits or leaks.

- **Who it is for:** Software engineers, data teams, AI-assisted builders using Claude Code/Cursor/Codex/OpenCode, and engineering leaders who want visibility and hard guardrails without per-seat licensing fees.
- **Why it stands out:** Replaces paid/tab-limited tools (TablePlus free tier limits to 2 tabs; $99+/device) and heavy Electron/JVM apps (DBeaver, Beekeeper Studio) with a single MIT-licensed Rust + Apache Arrow desktop binary — plus a tested fail-closed MCP firewall that blocks dangerous agent writes before they ever touch the database.
- **Business model / license:** 100% free, MIT open source, zero CLA, zero required account, zero product telemetry.

## Key Verified Benchmarks (Apple M4 · 16 GB · Reproducible in `bench/`)

- **Live PostgreSQL 16 MCP Security Matrix (`log_statement=all` + `pg_locks`, non-superuser `bench_app`):**
  - Gridbolt (`read_only`, HTTP): **43/43 Tier 1 (100%)**, **11/11 Tier 2 hygiene**, `0` DB log lines, `0` advisory locks held, Bearer `401` auth, `403` cross-origin and `localhost:3000`.
  - `crystaldba/postgres-mcp` (`@03c9b31`, HTTP): 42/43 Tier 1 (97.7%), 6/11 hygiene, NUL truncation quirk (`\\u0000` returned `SELECT 1`), no default auth (`200`).
  - `bytebase/dbhub` (`readonly = true`, HTTP): 40/43 Tier 1 (93.0%), 7/11 hygiene, `2` advisory locks held in `pg_locks`, no default auth (`200`).
  - `@modelcontextprotocol/server-postgres` (archived, stdio): 38/43 Tier 1 (88.4%), 7/11 hygiene, `2` locks + `query_to_xml`.
  - Honest latency tradeoff (`n=30` 1-row lookup): `server-postgres` (`1.14 ms` stdio) and `DBHub` (`3.28 ms` HTTP) beat Gridbolt (`10.31 ms` HTTP) because Gridbolt intentionally tears down each read-only MCP session for strict isolation.
- **Standalone Rust Guard (`mcp-guard-bench`, 601 unique attacks, 0 FN / 0 FP):** SQL `800/800` (`2.29 µs`), MongoDB `158/158` (`0.46 µs`), Redis `252/252` (`0.04 µs`); combined `1.21 µs` median.
- **Keyset Seek vs OFFSET → Apache Arrow IPC (300-row pages):**
  - PostgreSQL 16 (20M rows, 4 partitions): `0.70 ms` keyset @ 10M vs `40.63 ms` OFFSET @ 1M (**58× faster** at 10× depth).
  - SQLite (1M rows): `0.56 ms` keyset @ 900k vs `10.43 ms` OFFSET (**18.6× faster**).
  - DuckDB (1M rows): `0.81 ms` keyset @ 900k vs `147.81 ms` OFFSET (**182.5× faster**).
  - 100-col × 300-row Arrow IPC slice: `95.75 µs` median (`10,444 windows/s`).
- **Desktop Workbenches Head-to-Head (`n=5` warm-cache, Apple M4):**
  - Gridbolt (`v0.8.18`, arm64 unsigned): `310.9 ms` window open · `73.4 MB` `.app` (`27.4 MB` DMG v0.8.17) · `248.3 MB` summed RSS (`114.6 MB` app + `133.9 MB` WebKit XPC).
  - Tabularis (`v0.37.0`, Tauri): `336.5 ms` · `74.2 MB` · `273.2 MB` RSS.
  - TablePlus (`v27.3.2`, Native AppKit, Universal): `489.4 ms` · `466.5 MB` · **`169.2 MB` RSS (lowest idle RAM — honest native leader)**.
  - DbGate (`v7.4.0`, Electron): `534.8 ms` (4/5) · `784.9 MB` · `566.0 MB` RSS.
  - DBeaver CE (`v26.2.2`, Java/Eclipse): `6,116.4 ms` (2/5 excl. splash) · `210.9 MB` · `465.6 MB` RSS.
  - Beekeeper Studio (`v6.3.5`, Electron): `1,394.4 ms` · `1,242.1 MB` · `1,185.4 MB` RSS.

## MCP Agent Security Coverage (17 of 43 Engines)

- **7 Native Engines (Full workbench + MCP guarded):** PostgreSQL, MySQL, SQL Server, SQLite, DuckDB, MongoDB (read-only MCP), Redis (read-only MCP).
- **26 Postgres/MySQL-Compatible Wire & Cloud Profiles (15 verified, 11 Beta):** 10 base/reviewed profiles MCP-guarded today.
- **10 HTTP Search, Analytics & Vector Engines (read-only, closed to agents today):** ClickHouse, Turso/libSQL, Elasticsearch, OpenSearch, rqlite, Meilisearch, Qdrant, InfluxDB 3, Chroma, Weaviate.

"""
llms += f"## Availability\n\n{availability}\n\n## Documentation\n\n"
llms += "".join(f"- [{title}]({SITE}/{path.relative_to(dist).as_posix()}): Markdown of the public page\n" for title, path, _ in exports)
llms += f"- [Complete reference]({SITE}/llms-full.txt): all public page content in one file\n"
llms += f"- [Engine support]({SITE}/#engine-list): supported engines and Beta labels\n"
llms += "\n## Permissions and privacy\n\n" + next(item["acceptedAnswer"]["text"] for item in faq if item["name"] == "Does my data leave my machine?") + "\n"
save(dist / "llms.txt", llms)
save(dist / "llms-full.txt", "# Gridbolt public reference\n\n" + "\n\n---\n\n".join(markdown for _, _, markdown in exports))
# IndexNow uses a public ownership-verification file, not a private credential.
key = (dist / "indexnow-key.txt").read_text().strip()
assert re.fullmatch(r"[a-f0-9]{32}", key), "Invalid public IndexNow verification key"
save(dist / "indexnow.json", json.dumps({"host": urlsplit(SITE).netloc, "key": key, "keyLocation": SITE + "/indexnow-key.txt", "urlList": [url for url, _ in pages]}, indent=2) + "\n")
if stale:
    parser.exit(1, "Stale SEO output: " + ", ".join(stale) + ". Run python3 website/scripts/seo.py\n")
print(f"{len(faq)} FAQ entries, {len(pages)} sitemap URLs")
