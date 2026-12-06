# CueLoom — 100% Browser-Local Subtitle Fixer, 9:16 Safe-Zone Previewer & Bilingual Tool

[![Zero Dependencies](https://img.shields.io/badge/dependencies-zero-22c55e.svg)](#)
[![Local First](https://img.shields.io/badge/privacy-100%25%20local-38bdf8.svg)](#)
[![License: MIT](https://img.shields.io/badge/CLI-Open%20Core-f59e0b.svg)](#)

**Fix messy Whisper/CapCut captions, preview TikTok / Reels / Shorts / Douyin 9:16 safe zones, merge bilingual tracks, and generate YouTube chapters — 100% inside your browser with zero uploads and zero subscription paywalls.**

- **Live Workbench:** https://zhangdk123.github.io/cueloom/ *(zero signup, works offline once loaded)*
- **Interactive 9:16 Safe Zone Checker:** https://zhangdk123.github.io/cueloom/tiktok-subtitle-safe-zone/
- **Bilingual SRT/ASS Merger:** https://zhangdk123.github.io/cueloom/bilingual-srt-merger/

---

## Why CueLoom?

Most online subtitle tools force file uploads, hide basic fixes behind $19/mo subscriptions, or break bilingual and vertical short-form layouts. CueLoom runs entirely client-side:

1. **Subtitle QC & Auto-Fixer (Netflix / YouTube / TikTok / CJK Presets)**
   - Detects & repairs overlapping timestamps, HTML/ASS tags, `[Music]` SDH annotations, and `um/uh` fillers.
   - Smart-wraps long lines cleanly (42 chars EN / 18 chars CJK) and auto-splits cues exceeding 2 lines proportionally across timecodes.
2. **Interactive 9:16 Short-Form Safe-Zone Previewer**
   - Live overlay masks for **TikTok, Instagram Reels, YouTube Shorts, and Douyin/RedNote**.
   - Instant safe/overlap warning + 1-click export of `1080×1920` `.ass` files with exact pixel `MarginV`.
3. **Smart Bilingual Merger & Splitter**
   - Aligns two subtitle tracks by timestamp overlap tolerance (no fragile line-number matching) and exports bilingual `.srt` or color-coded `.ass`.
4. **Sync Precision: Shift, 2-Point Linear Stretch & FPS Conversion**
   - Fix progressive sync drift on long podcasts/movies using first & last anchor timestamps, or convert 23.976 / 24 / 25 / 29.97 / 30 fps.
5. **Repurpose & Convert**
   - Generate paste-ready `00:00` YouTube chapters, clean paragraph transcripts, Markdown notes, CSV, JSON, VTT, and LRC.

---

## Offline CLI Usage (Free Open Core)

Requires Python 3.10+ (zero third-party packages):

```bash
# Recursively clean an entire folder and output a QC JSON report
python cli/cueloom_cli.py fix ./raw_subs --out ./clean_subs --preset netflix --strip-sdh --strip-fillers --report ./qc_report.json

# Export TikTok 1080x1920 safe-zone .ass subtitles + FFmpeg burn-in helper script
python cli/cueloom_cli.py fix ./raw_subs --out ./ass_out --preset tiktok --format ass --platform tiktok --gen-ffmpeg-script ./burn_all.bat

# Merge English + Chinese tracks into dual-color .ass
python cli/cueloom_cli.py merge en.srt zh.srt --out bilingual.ass --tolerance 450
```

---

## Batch Pro License

Processing 50+ videos/week for an agency, YouTube automation channel, or localization team?

- **One-time purchase ($19 Global / ¥29 China) — No subscriptions.**
- Includes drag-and-drop Windows/macOS batch launchers, agency QC report templates, custom FFmpeg safe-zone burn-in presets, and commercial support.
- *(Contact / Purchase links updated via `config/site.json` once store checkout is active.)*

---

## Build & Verify Locally

```bash
# Build all 22 static pages + sitemap.xml + robots.txt + _headers into dist/
python build_site.py

# Run full engine + CLI + site integrity tests
node tests/test_engine.mjs
python tests/test_cli.py
```
