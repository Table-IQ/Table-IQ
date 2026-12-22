"""Regression checks for the deployment gate, using disposable copies of the built site (run `npm run build` first)."""
from pathlib import Path
import json
import html
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from urllib.parse import urlsplit


class WebsiteChecks(unittest.TestCase):
    def setUp(self):
        if not (Path(__file__).resolve().parent.parent / "out/index.html").is_file():
            self.skipTest("run `npm run build` first")
        self.site_url = os.environ.get("NEXT_PUBLIC_SITE_URL", "https://gridbolt.github.io/gridbolt").rstrip("/")
        self.base_path = urlsplit(self.site_url).path.rstrip("/")
        self.scratch = tempfile.TemporaryDirectory()
        self.addCleanup(self.scratch.cleanup)
        self.site = Path(self.scratch.name) / "website"
        shutil.copytree(Path(__file__).resolve().parent.parent, self.site, ignore=shutil.ignore_patterns(".hallmark", ".wrangler", "node_modules", ".next", "__pycache__"))

    def run_script(self, name, *args):
        return subprocess.run(
            [sys.executable, str(self.site / "scripts" / name), *args],
            capture_output=True, text=True,
        )

    def change(self, name, before, after):
        path = self.site / "out" / name
        content = path.read_text()
        self.assertIn(before, content)
        path.write_text(content.replace(before, after, 1))

    def test_built_site_passes_without_writes(self):
        before = {p: p.read_bytes() for p in (self.site / "out").rglob("*") if p.is_file()}
        for name, args in (("seo.py", ["--check"]), ("validate.py", [])):
            result = self.run_script(name, *args)
            self.assertEqual(result.returncode, 0, result.stderr)
        self.assertTrue(all(p.read_bytes() == content for p, content in before.items()))

    def test_stale_faq_fails_without_rewriting_then_regenerates(self):
        self.change("index.html", ">What is Gridbolt?<svg", ">What does Gridbolt do?<svg")
        home = self.site / "out/index.html"
        before = home.read_bytes()
        result = self.run_script("seo.py", "--check")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Stale SEO output: index.md", result.stderr)
        self.assertEqual(home.read_bytes(), before)
        result = self.run_script("seo.py")
        self.assertEqual(result.returncode, 0, result.stderr)
        result = self.run_script("seo.py", "--check")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_missing_asset_fails(self):
        (self.site / "out/img/hero-light.jpg").unlink()
        result = self.run_script("validate.py")
        self.assertNotEqual(result.returncode, 0)
        expected = f"missing local file: {self.base_path}/img/hero-light.jpg"
        self.assertIn(expected, result.stderr)

    def test_broken_anchor_fails(self):
        demo_href = f'href="{self.base_path}/#demo"'
        missing_href = f'href="{self.base_path}/#missing-feature"'
        self.change("index.html", demo_href, missing_href)
        result = self.run_script("validate.py")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn(f"missing anchor: {self.base_path}/#missing-feature", result.stderr)

    def test_wrong_sitemap_fails(self):
        self.change("sitemap.xml", "/license/</loc>", "/missing/</loc>")
        result = self.run_script("validate.py")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("sitemap URLs must match", result.stderr)

    def test_indexable_pages_have_direct_canonicals_and_markdown_alternates(self):
        for path in (self.site / "out").rglob("*.html"):
            rel = path.relative_to(self.site / "out")
            if path.name in ("404.html", "_not-found.html") or rel.parts[0] in ("_not-found", "404"):
                continue
            source = path.read_text()
            self.assertNotIn("noindex", source)
            canonical = re.search(r'<link rel="canonical" href="([^"]+)"', source)[1]
            self.assertFalse(canonical.endswith(".html"), canonical)
            self.assertRegex(source, rf'<meta property="og:url" content="{re.escape(canonical)}"/?>')
            self.assertIn('rel="alternate" type="text/markdown"', source)
            self.assertIn('rel="describedby"', source)

    def test_generated_markdown_preserves_sql_and_faq_answers(self):
        result = self.run_script("seo.py")
        self.assertEqual(result.returncode, 0, result.stderr)
        guide = self.site / "out/guides/postgres-investigation/index.html"
        markdown = (self.site / "out/guides/postgres-investigation.md").read_text()
        for code in re.findall(r'<pre><code[^>]*>(.*?)</code></pre>', guide.read_text(), re.S):
            self.assertIn(html.unescape(code), markdown)
        self.change("index.html", ">What is Gridbolt?<svg", ">What does Gridbolt do?<svg")
        result = self.run_script("seo.py")
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("What does Gridbolt do?", (self.site / "out/index.md").read_text())
        self.assertIn("What does Gridbolt do?", (self.site / "out/llms-full.txt").read_text())

    def test_check_rejects_missing_markdown_without_creating_it(self):
        path = self.site / "out/index.md"
        path.unlink(missing_ok=True)
        result = self.run_script("seo.py", "--check")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("index.md", result.stderr)
        self.assertFalse(path.exists())

    def test_navigation_and_other_disclosures_never_enter_faq_schema(self):
        self.change("index.html", "<main id=\"main\">", '<details><summary>Unrelated menu</summary><div>Not a FAQ</div></details><main id="main">')
        result = self.run_script("seo.py")
        self.assertEqual(result.returncode, 0, result.stderr)
        content = (self.site / "out/index.html").read_text()
        graph = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', content, re.S)[1])["@graph"]
        faq = next(item for item in graph if item["@type"] == "FAQPage")["mainEntity"]
        self.assertEqual(len(faq), 7)
        self.assertEqual(faq[0]["name"], "What is Gridbolt?")
        self.assertTrue(all(len(item["name"]) < 100 for item in faq))
        self.assertNotIn("Unrelated menu", json.dumps(faq))


if __name__ == "__main__":
    unittest.main()
