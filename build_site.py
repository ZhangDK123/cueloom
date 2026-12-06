#!/usr/bin/env python3
"""
CueLoom Zero-Dependency Programmatic SEO Static Site Builder.
Generates dist/ containing home workbench + 21 targeted long-tail tool pages,
sitemap.xml, robots.txt, and Cloudflare Pages _headers.
"""

from __future__ import annotations

import html
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CONFIG_DIR = ROOT / "config"
SRC_DIR = ROOT / "src"
DIST_DIR = ROOT / "dist"


def build_schema(page: dict, site: dict, canonical: str) -> str:
    app_schema = {
        "@context": "https://schema.org",
        "@type": "SoftwareApplication",
        "name": page["short_title"],
        "applicationCategory": "MultimediaApplication",
        "operatingSystem": "Any (Web Browser)",
        "url": canonical,
        "description": page["description"],
        "offers": {
            "@type": "Offer",
            "price": "0",
            "priceCurrency": "USD",
        },
    }
    faq_entities = [
        {
            "@type": "Question",
            "name": q,
            "acceptedAnswer": {"@type": "Answer", "text": a},
        }
        for q, a in page.get("faqs", [])
    ]
    graph = [app_schema]
    if faq_entities:
        graph.append(
            {
                "@context": "https://schema.org",
                "@type": "FAQPage",
                "mainEntity": faq_entities,
            }
        )
    return json.dumps(graph, ensure_ascii=False).replace("</", "<\\/")


def render_faqs(faqs: list[list[str]]) -> str:
    blocks = []
    for idx, (q, a) in enumerate(faqs):
        open_attr = " open" if idx == 0 else ""
        blocks.append(
            f'<details class="faq-item"{open_attr}>'
            f"<summary>{html.escape(q)}</summary>"
            f"<p>{html.escape(a)}</p>"
            f"</details>"
        )
    return "\n        ".join(blocks)


def render_tools_grid(pages: list[dict], asset_prefix: str) -> str:
    cards = []
    for p in pages:
        slug = p["slug"]
        href = f"{asset_prefix}" if not slug else f"{asset_prefix}{slug}/"
        cards.append(
            f'<a class="tool-link-card" href="{href}">'
            f'<div class="tool-link-title">{html.escape(p["short_title"])}</div>'
            f'<div class="tool-link-desc">{html.escape(p["short_desc"])}</div>'
            f"</a>"
        )
    return "\n        ".join(cards)


def build() -> int:
    site = json.loads((CONFIG_DIR / "site.json").read_text(encoding="utf-8"))
    pages = json.loads((CONFIG_DIR / "pages.json").read_text(encoding="utf-8"))
    template = (SRC_DIR / "templates" / "layout.html").read_text(encoding="utf-8")

    if DIST_DIR.exists():
        shutil.rmtree(DIST_DIR)
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copytree(SRC_DIR / "assets", DIST_DIR / "assets")

    base_url = site["base_url"].rstrip("/")
    sitemap_urls: list[str] = []

    for page in pages:
        slug = page["slug"].strip("/")
        is_home = slug == ""
        asset_prefix = "./" if is_home else "../"
        home_href = "./" if is_home else "../"
        canonical = f"{base_url}/" if is_home else f"{base_url}/{slug}/"
        sitemap_urls.append(canonical)

        guide_html = (
            '<section class="section-block" aria-label="How It Works">'
            f'<h2>Why Use {html.escape(page["short_title"])}?</h2>'
            f'<p style="color:var(--text-muted);max-width:860px;margin:0;">{html.escape(page["guide"])}</p>'
            "</section>"
        )

        replacements = {
            "{{TITLE}}": html.escape(page["title"]),
            "{{DESCRIPTION}}": html.escape(page["description"]),
            "{{CANONICAL}}": html.escape(canonical),
            "{{OG_IMAGE_URL}}": html.escape(f"{base_url}/assets/og-cover.png"),
            "{{ASSET_PREFIX}}": asset_prefix,
            "{{HOME_HREF}}": home_href,
            "{{H1}}": html.escape(page["h1"]),
            "{{SUBTITLE}}": html.escape(page["subtitle"]),
            "{{DEFAULT_TAB}}": html.escape(page["default_tab"]),
            "{{DEFAULT_FORMAT}}": html.escape(page["default_format"]),
            "{{DEFAULT_PLATFORM}}": html.escape(page["default_platform"]),
            "{{DEFAULT_PRESET}}": html.escape(page["default_preset"]),
            "{{DEFAULT_REPURPOSE}}": html.escape(page["default_repurpose"]),
            "{{SCHEMA_JSON}}": build_schema(page, site, canonical),
            "{{GUIDE_HTML}}": guide_html,
            "{{FAQ_HTML}}": render_faqs(page.get("faqs", [])),
            "{{TOOLS_GRID_HTML}}": render_tools_grid(pages, asset_prefix),
            "{{GITHUB_URL}}": html.escape(site["github_url"]),
            "{{PRO_GLOBAL_URL}}": html.escape(site["pro_global_url"]),
            "{{PRO_CN_URL}}": html.escape(site["pro_cn_url"]),
        }

        rendered = template
        for k, v in replacements.items():
            rendered = rendered.replace(k, v)

        out_dir = DIST_DIR if is_home else DIST_DIR / slug
        out_dir.mkdir(parents=True, exist_ok=True)
        (out_dir / "index.html").write_text(rendered, encoding="utf-8")

    # sitemap.xml
    lastmod = site.get("updated_date", "2026-12-06")
    url_nodes = []
    for idx, url in enumerate(sitemap_urls):
        prio = "1.0" if idx == 0 else "0.8"
        url_nodes.append(
            f"  <url>\n    <loc>{html.escape(url)}</loc>\n    <lastmod>{lastmod}</lastmod>\n    <priority>{prio}</priority>\n  </url>"
        )
    sitemap_xml = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + "\n".join(url_nodes)
        + "\n</urlset>\n"
    )
    (DIST_DIR / "sitemap.xml").write_text(sitemap_xml, encoding="utf-8")

    # robots.txt
    robots_txt = f"User-agent: *\nAllow: /\n\nSitemap: {base_url}/sitemap.xml\n"
    (DIST_DIR / "robots.txt").write_text(robots_txt, encoding="utf-8")

    # Cloudflare Pages security headers
    headers_txt = (
        "/*\n"
        "  X-Content-Type-Options: nosniff\n"
        "  X-Frame-Options: DENY\n"
        "  Referrer-Policy: strict-origin-when-cross-origin\n"
        "  Permissions-Policy: camera=(), microphone=(), geolocation=()\n"
        "  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'\n"
    )
    (DIST_DIR / "_headers").write_text(headers_txt, encoding="utf-8")

    # GitHub Pages .nojekyll marker
    (DIST_DIR / ".nojekyll").write_text("", encoding="utf-8")

    print(f"Built CueLoom static site: {len(pages)} pages -> {DIST_DIR}")
    return len(pages)


if __name__ == "__main__":
    build()
