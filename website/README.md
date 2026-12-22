# Gridbolt website

Marketing and documentation site for **Gridbolt**, maintained in this repository under `website/` and deployed to **free GitHub Pages** via `.github/workflows/deploy-website.yml`.

- Live URL (before org rename): `https://table-iq.github.io/gridbolt/`
- Target URL (after org rename to `gridbolt`): `https://gridbolt.github.io/gridbolt/`
- Optional custom domain later: attach `gridbolt.dev` in **Settings → Pages** and set `NEXT_PUBLIC_SITE_URL=https://gridbolt.dev` (zero code changes needed; `basePath` drops out automatically).

## Stack

Next.js 16 App Router with `output: "export"`, `trailingSlash: true`, dynamic `basePath` derived from `NEXT_PUBLIC_SITE_URL`, TypeScript, Tailwind 4, and `motion` 14. `public/.nojekyll` ensures GitHub Pages serves `_next/` assets verbatim.

```
app/                         routes, metadata, sitemap.ts, robots.ts
components/ui/               primitives: Button, Badge, Accordion, LinkCard
components/blocks/           SectionShell, SectionHeading, ProductShot, BrandLogo, EngineMark ...
components/sections/         one file per page section
components/motion/           client wrappers: MotionProvider, Reveal, FirewallSimulator, CopyCommand, ThemeToggle
content/*.html               guide and license bodies
lib/site.ts                  canonical SITE, BASE_PATH, pub() helper, release links, FAQ
lib/engines.ts               engine list built from ../src/lib/profiles.json at build time
public/                      .nojekyll, fonts, captures, demo recordings, brand marks, licenses
scripts/                     seo.py, validate.py, test_website.py
```

## Develop and verify

```sh
cd website
npm ci
npm run dev                  # http://127.0.0.1:4175
npm run typecheck
npm run build                # next build, then scripts/seo.py writes Markdown, llms.txt, llms-full.txt, indexnow.json
npm run check                # seo.py --check, validate.py, and scripts/test_website.py
```

Verify root custom-domain mode:

```sh
NEXT_PUBLIC_SITE_URL=https://gridbolt.dev npm run build
NEXT_PUBLIC_SITE_URL=https://gridbolt.dev npm run check
```

## Deployment: GitHub Pages

`.github/workflows/deploy-website.yml` runs on `website/**`, `src/lib/profiles.json`, workflow changes, `main` pushes, and when invoked by `.github/workflows/developer-preview.yml` after publishing a release:

- Pull requests install, typecheck, build, and run `npm run check`.
- Pushes to `main` configure GitHub Pages (`actions/configure-pages@v5`), read the exact `origin + base_path` into `NEXT_PUBLIC_SITE_URL`, build & verify `out/`, upload the artifact, and deploy with `actions/deploy-pages@v4`.

Enable GitHub Pages once in **Repository Settings → Pages → Build and deployment → Source: GitHub Actions**.

## Asset path convention (`basePath`)

- Next.js `<Link href="/...">` prepends `basePath` automatically — do **not** wrap it with `pub()`.
- Raw HTML tags and metadata (`<img>`, `<source>`, `<video>`, `<track>`, `<link>`, raw `<a>`, `metadata.icons`) must wrap root-relative paths with `pub("/...")` from `@/lib/site`. `scripts/validate.py` fails loudly on any missing `basePath` prefix.
