#!/usr/bin/env python3
"""Automated verification for CueLoom static site build and offline Batch Pro CLI."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
CLI = ROOT / "cli" / "cueloom_cli.py"

SAMPLE_EN = """1
00:00:00,200 --> 00:00:03,800
[Music] Um, welcome back to the channel! Today we are fixing messy AI captions that break every single safe zone rule.

2
00:00:03,400 --> 00:00:06,200
<i>Overlapping caption</i> with tags.
"""

SAMPLE_ZH = """1
00:00:00,250 --> 00:00:03,750
欢迎回到频道！今天我们一键修复脏字幕。

2
00:00:03,500 --> 00:00:06,100
带标签的重叠字幕。
"""


def test_site_build() -> None:
    res = subprocess.run([sys.executable, str(ROOT / "build_site.py")], capture_output=True, text=True, check=True)
    assert "Built CueLoom static site: 22 pages" in res.stdout, res.stdout
    assert (DIST / "index.html").is_file()
    assert (DIST / "sitemap.xml").is_file()
    assert (DIST / "robots.txt").is_file()
    assert (DIST / "_headers").is_file()
    assert (DIST / ".nojekyll").is_file()
    assert (DIST / "assets" / "engine.js").is_file()
    assert (DIST / "assets" / "app.js").is_file()
    assert (DIST / "assets" / "style.css").is_file()
    assert (DIST / "assets" / "og-cover.png").is_file()

    pages = json.loads((ROOT / "config" / "pages.json").read_text(encoding="utf-8"))
    assert len(pages) == 22

    for p in pages:
        slug = p["slug"]
        html_path = DIST / "index.html" if not slug else DIST / slug / "index.html"
        assert html_path.is_file(), f"Missing {html_path}"
        content = html_path.read_text(encoding="utf-8")
        assert "{{" not in content, f"Unreplaced placeholder in {html_path}"
        m = re.search(r'<script type="application/ld\+json">(.*?)</script>', content, flags=re.S)
        assert m, f"Missing JSON-LD in {html_path}"
        parsed_ld = json.loads(m.group(1))
        assert isinstance(parsed_ld, list) and len(parsed_ld) >= 1

    sitemap = (DIST / "sitemap.xml").read_text(encoding="utf-8")
    assert sitemap.count("<url>") == 22


def test_cli_batch_and_merge() -> None:
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        in_dir = tmp / "in"
        (in_dir / "ep1").mkdir(parents=True)
        en_file = in_dir / "ep1" / "video_en.srt"
        zh_file = tmp / "video_zh.srt"
        en_file.write_text(SAMPLE_EN, encoding="utf-8")
        zh_file.write_text(SAMPLE_ZH, encoding="utf-8")

        out_dir = tmp / "out"
        report_path = tmp / "qc.json"
        html_report_path = tmp / "qc_report.html"
        ff_script = tmp / "burn.bat"

        subprocess.run(
            [
                sys.executable,
                str(CLI),
                "fix",
                str(in_dir),
                "--out",
                str(out_dir),
                "--preset",
                "netflix",
                "--format",
                "ass",
                "--platform",
                "tiktok",
                "--strip-sdh",
                "--strip-fillers",
                "--report",
                str(report_path),
                "--html-report",
                str(html_report_path),
                "--gen-ffmpeg-script",
                str(ff_script),
            ],
            check=True,
        )

        out_ass = out_dir / "ep1" / "video_en.ass"
        assert out_ass.is_file()
        ass_text = out_ass.read_text(encoding="utf-8")
        assert "PlayResY: 1920" in ass_text
        assert "[Music]" not in ass_text
        assert "<i>" not in ass_text

        rep = json.loads(report_path.read_text(encoding="utf-8"))
        assert rep["processed"] == 1
        assert rep["files"][0]["before"]["overlaps"] == 1
        assert rep["files"][0]["after"]["overlaps"] == 0
        assert html_report_path.is_file()
        html_txt = html_report_path.read_text(encoding="utf-8")
        assert "CueLoom Batch Pro" in html_txt
        assert "video_en.srt" in html_txt
        assert ff_script.is_file()

        merged_out = tmp / "bilingual.ass"
        subprocess.run(
            [sys.executable, str(CLI), "merge", str(en_file), str(zh_file), "--out", str(merged_out)],
            check=True,
        )
        merged_txt = merged_out.read_text(encoding="utf-8")
        assert "欢迎回到频道" in merged_txt
        assert "\\N{\\c&H0066E5FF&" in merged_txt

        # Test batch bilingual folder merge-dir
        pair_dir = tmp / "pairs"
        pair_dir.mkdir()
        (pair_dir / "ep01_en.srt").write_text(SAMPLE_EN, encoding="utf-8")
        (pair_dir / "ep01_zh.srt").write_text(SAMPLE_ZH, encoding="utf-8")
        pair_out = tmp / "pairs_out"
        subprocess.run(
            [sys.executable, str(CLI), "merge-dir", str(pair_dir), "--out", str(pair_out), "--platform", "douyin"],
            check=True,
        )
        assert (pair_out / "ep01_bilingual.ass").is_file()


if __name__ == "__main__":
    test_site_build()
    test_cli_batch_and_merge()
    print("ALL SITE BUILD & CLI TESTS PASSED!")
