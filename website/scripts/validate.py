#!/usr/bin/env python3
"""Check the built site in out/: HTML, JSON-LD, canonicals, sitemap and local asset/link references."""
import json
import os
import sys
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET

SITE = os.environ.get("NEXT_PUBLIC_SITE_URL", "https://gridbolt.github.io/gridbolt").rstrip("/")
BASE_PATH = urlsplit(SITE).path.rstrip("/")
DIST = Path(__file__).resolve().parent.parent / (sys.argv[1] if len(sys.argv) > 1 else "out")
ERROR_PAGES = {"404.html", "_not-found.html"}


def md_target(path):
    relative = path.relative_to(DIST)
    if relative == Path("index.html"):
        return DIST / "index.md"
    if relative.name == "index.html":
        return DIST / (relative.parent.as_posix() + ".md")
    return path.with_suffix(".md")


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.ids = set()
        self.references = []
        self.meta = {}
        self.canonical = []
        self.markdown = []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "meta":
            self.meta[attrs.get("name", attrs.get("property"))] = attrs.get("content", "")
        if tag == "link" and attrs.get("rel") == "canonical":
            self.canonical.append(attrs.get("href", ""))
        if tag == "link" and attrs.get("rel") == "alternate" and attrs.get("type") == "text/markdown":
            self.markdown.append(attrs.get("href", ""))
        if attrs.get("id"):
            if attrs["id"] in self.ids:
                raise ValueError(f"duplicate id: {attrs['id']}")
            self.ids.add(attrs["id"])
        for attr in ("href", "src", "poster"):
            if attrs.get(attr):
                self.references.append(attrs[attr])
        if attrs.get("srcset"):
            self.references.extend(item.strip().split()[0] for item in attrs["srcset"].split(","))


def main():
    pages = {}
    for path in sorted(DIST.rglob("*.html")):
        rel = path.relative_to(DIST)
        if any(part.startswith(".") for part in rel.parts) or path.name in ERROR_PAGES or rel.parts[0] in ("_not-found", "404"):
            continue
        source = path.read_text()
        pages[path] = Page(source)
        blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', source, re.S)
        if not blocks:
            raise ValueError(f"{rel}: missing JSON-LD")
        for block in blocks:
            graph = json.loads(block)
            if graph.get("@context") != "https://schema.org" or not graph.get("@graph"):
                raise ValueError(f"{rel}: invalid JSON-LD graph")

    def check_reference(owner, reference):
        owner_url = f"{SITE}/{owner.relative_to(DIST).as_posix()}"
        url = urlsplit(urljoin(owner_url, reference))
        if url.scheme not in ("http", "https") or url.netloc != urlsplit(SITE).netloc:
            return
        req_path = unquote(url.path)
        if BASE_PATH:
            if req_path == BASE_PATH:
                req_path = "/"
            elif req_path.startswith(BASE_PATH + "/"):
                req_path = req_path[len(BASE_PATH):]
            else:
                raise ValueError(f"{owner.relative_to(DIST)}: missing basePath '{BASE_PATH}': {reference}")
        target = (DIST / req_path.lstrip("/")).resolve()
        if not target.is_relative_to(DIST.resolve()):
            raise ValueError(f"{owner.relative_to(DIST)}: path outside site: {reference}")
        if not target.suffix and target.with_suffix(".html").is_file():
            target = target.with_suffix(".html")
        elif target.is_dir():
            target /= "index.html"
        if not target.is_file():
            raise ValueError(f"{owner.relative_to(DIST)}: missing local file: {reference}")
        if url.fragment and target in pages and unquote(url.fragment) not in pages[target].ids:
            raise ValueError(f"{owner.relative_to(DIST)}: missing anchor: {reference}")
        return target

    for path, page in pages.items():
        if len(page.canonical) != 1 or check_reference(path, page.canonical[0]) != path:
            raise ValueError(f"{path.relative_to(DIST)}: canonical must identify this page")
        if page.canonical[0].endswith(".html") or page.meta.get("og:url") != page.canonical[0]:
            raise ValueError(f"{path.relative_to(DIST)}: use the direct canonical URL in metadata")
        if "noindex" in page.meta.get("robots", ""):
            raise ValueError(f"{path.relative_to(DIST)}: public HTML must be indexable")
        if len(page.markdown) != 1 or check_reference(path, page.markdown[0]) != md_target(path):
            raise ValueError(f"{path.relative_to(DIST)}: missing Markdown alternate")
        for reference in page.references:
            check_reference(path, reference)
    for path in DIST.rglob("*.css"):
        for reference in re.findall(r'url\([\s\'"]*([^\)\'"\s]+)[\s\'"]*\)', path.read_text()):
            check_reference(path, reference)

    sitemap = DIST / "sitemap.xml"
    urls = [node.text for node in ET.parse(sitemap).findall("{*}url/{*}loc")]
    expected = {page.canonical[0] for page in pages.values()}
    if len(urls) != len(set(urls)) or set(urls) != expected:
        raise ValueError("sitemap URLs must match published HTML pages exactly")
    for url in urls:
        check_reference(sitemap, url)
    print(f"Validated {len(pages)} HTML pages, JSON-LD, sitemap, and local links/assets")


if __name__ == "__main__":
    main()
