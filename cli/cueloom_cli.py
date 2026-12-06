#!/usr/bin/env python3
"""
CueLoom Batch Pro CLI — Zero-Dependency Offline Subtitle Batch Processor
Supports recursive folder cleanup, Netflix/YouTube/TikTok/CJK QC reports,
bilingual SRT/ASS merging, 9:16 safe-zone ASS export, and FFmpeg batch scripts.
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import re
import sys
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path

PRESETS = {
    "netflix": {"max_chars": 42, "max_lines": 2, "max_cps": 20, "min_ms": 833, "max_ms": 7000, "gap_ms": 84, "cjk": False},
    "youtube": {"max_chars": 42, "max_lines": 2, "max_cps": 22, "min_ms": 700, "max_ms": 7000, "gap_ms": 50, "cjk": False},
    "tiktok": {"max_chars": 26, "max_lines": 2, "max_cps": 24, "min_ms": 500, "max_ms": 4000, "gap_ms": 40, "cjk": False},
    "cjk": {"max_chars": 18, "max_lines": 2, "max_cps": 14, "min_ms": 800, "max_ms": 6000, "gap_ms": 60, "cjk": True},
}

SAFE_MARGIN_V_PCT = {
    "tiktok": 28,
    "reels": 30,
    "shorts": 26,
    "douyin": 29,
}

CJK_RE = re.compile(r"[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF\uFF00-\uFFEF]")
TIME_RE = re.compile(r"^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$")
RANGE_RE = re.compile(
    r"((?:\d+:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)\s*-->\s*((?:\d+:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)"
)


@dataclass
class Cue:
    start_ms: int
    end_ms: int
    text: str


def is_cjk(ch: str) -> bool:
    return bool(CJK_RE.match(ch))


def visual_len(line: str, cjk_mode: bool = False) -> float:
    total = 0.0
    for ch in line:
        if cjk_mode:
            total += 1.0 if is_cjk(ch) else 0.55
        else:
            total += 1.85 if is_cjk(ch) else 1.0
    return round(total, 1)


def parse_ts(raw: str) -> int | None:
    m = TIME_RE.match(raw.strip())
    if not m:
        return None
    hh = int(m.group(1) or 0)
    mm = int(m.group(2))
    ss = int(m.group(3))
    ms = int((m.group(4) or "0").ljust(3, "0")[:3])
    return ((hh * 3600 + mm * 60 + ss) * 1000) + ms


def fmt_srt(ms: int) -> str:
    ms = max(0, int(round(ms)))
    hh, rem = divmod(ms, 3600000)
    mm, rem = divmod(rem, 60000)
    ss, rem = divmod(rem, 1000)
    return f"{hh:02d}:{mm:02d}:{ss:02d},{rem:03d}"


def fmt_vtt(ms: int) -> str:
    return fmt_srt(ms).replace(",", ".")


def fmt_ass(ms: int) -> str:
    ms = max(0, int(round(ms)))
    hh, rem = divmod(ms, 3600000)
    mm, rem = divmod(rem, 60000)
    ss, rem = divmod(rem, 1000)
    cs = rem // 10
    return f"{hh}:{mm:02d}:{ss:02d}.{cs:02d}"


def parse_subtitles(raw: str) -> list[Cue]:
    text = raw.lstrip("\ufeff").replace("\r\n", "\n").replace("\r", "\n").strip()
    if not text:
        return []
    if "[Script Info]" in text or "\nDialogue:" in text or text.startswith("Dialogue:"):
        cues: list[Cue] = []
        for line in text.split("\n"):
            if not line.startswith("Dialogue:"):
                continue
            parts = line[len("Dialogue:"):].strip().split(",", 9)
            if len(parts) < 10:
                continue
            s_ms, e_ms = parse_ts(parts[1]), parse_ts(parts[2])
            if s_ms is None or e_ms is None:
                continue
            dlg = re.sub(r"\{[^}]*\}", "", parts[9]).replace("\\N", "\n").replace("\\n", "\n").strip()
            cues.append(Cue(s_ms, e_ms, dlg))
        return cues

    lines = text.split("\n")
    cues = []
    i = 0
    while i < len(lines):
        ln = lines[i].strip()
        if not ln or ln.upper().startswith("WEBVTT") or ln.startswith(("NOTE", "STYLE")):
            if ln.startswith(("NOTE", "STYLE")):
                while i < len(lines) and lines[i].strip():
                    i += 1
            i += 1
            continue
        if "-->" not in ln:
            if i + 1 < len(lines) and "-->" in lines[i + 1]:
                i += 1
                ln = lines[i].strip()
            else:
                i += 1
                continue
        m = RANGE_RE.search(ln)
        if not m:
            i += 1
            continue
        s_ms, e_ms = parse_ts(m.group(1)), parse_ts(m.group(2))
        i += 1
        body = []
        while i < len(lines) and lines[i].strip() != "":
            body.append(lines[i])
            i += 1
        if s_ms is not None and e_ms is not None:
            cues.append(Cue(s_ms, e_ms, "\n".join(body).strip()))
    return cues


def clean_text(text: str, strip_html: bool = True, strip_sdh: bool = False, strip_fillers: bool = False) -> str:
    out = text
    if strip_html:
        out = re.sub(r"<[^>]+>", "", out)
        out = re.sub(r"\{\\?[^}]+\}", "", out)
    if strip_sdh:
        out = re.sub(r"\[[^\]]+\]", "", out)
        out = re.sub(r"\((?:music|applause|laughter|sighs|cheering|inaudible|sfx[^)]*)\)", "", out, flags=re.I)
        out = re.sub(r"[♪♫]+", "", out)
    if strip_fillers:
        out = re.sub(r"\b(?:um+|uh+|er+|hmm+)\b[,\s]*", "", out, flags=re.I)
    cleaned_lines = [re.sub(r"[ \t]{2,}", " ", ln).lstrip(", ").strip() for ln in out.split("\n")]
    return "\n".join(ln for ln in cleaned_lines if ln).strip()


def smart_wrap(text: str, max_width: int, cjk_mode: bool = False) -> str:
    flat = re.sub(r"[ \t]{2,}", " ", re.sub(r"\s*\n\s*", " ", text)).strip()
    if not flat or visual_len(flat, cjk_mode) <= max_width:
        return flat
    tokens: list[str] = []
    buf = ""
    for ch in flat:
        if is_cjk(ch):
            if buf:
                tokens.append(buf)
                buf = ""
            tokens.append(ch)
        elif ch.isspace():
            if buf:
                tokens.append(buf)
                buf = ""
            tokens.append(" ")
        else:
            buf += ch
    if buf:
        tokens.append(buf)

    lines: list[str] = []
    curr = ""
    for tok in tokens:
        if tok == " " and not curr:
            continue
        cand = curr + tok
        if visual_len(cand.rstrip(), cjk_mode) <= max_width or not curr:
            curr = cand
        else:
            lines.append(curr.strip())
            curr = "" if tok == " " else tok
    if curr.strip():
        lines.append(curr.strip())
    return "\n".join(lines)


def audit_cues(cues: list[Cue], preset_id: str) -> dict:
    p = PRESETS[preset_id]
    overlaps = 0
    long_lines = 0
    high_cps = 0
    for i, c in enumerate(cues):
        dur = max(1, c.end_ms - c.start_ms)
        if i > 0 and cues[i - 1].end_ms > c.start_ms:
            overlaps += 1
        if any(visual_len(ln, p["cjk"]) > p["max_chars"] for ln in c.text.split("\n")):
            long_lines += 1
        cps = visual_len(c.text.replace("\n", ""), p["cjk"]) / (dur / 1000.0)
        if cps > p["max_cps"]:
            high_cps += 1
    penalty = overlaps * 6 + high_cps * 3 + long_lines * 2
    score = 100 if not cues else max(0, round(100 - min(100, (penalty / len(cues)) * 18)))
    return {
        "cues": len(cues),
        "score": score,
        "overlaps": overlaps,
        "long_lines": long_lines,
        "high_cps": high_cps,
    }


def fix_cues(
    cues: list[Cue],
    preset_id: str = "netflix",
    strip_sdh: bool = False,
    strip_fillers: bool = False,
    wrap: bool = True,
) -> list[Cue]:
    p = PRESETS[preset_id]
    out: list[Cue] = []
    for c in cues:
        t = clean_text(c.text, strip_html=True, strip_sdh=strip_sdh, strip_fillers=strip_fillers)
        if t:
            out.append(Cue(c.start_ms, c.end_ms, t))
    out.sort(key=lambda x: (x.start_ms, x.end_ms))
    for i in range(len(out) - 1):
        curr, nxt = out[i], out[i + 1]
        if curr.end_ms > nxt.start_ms - p["gap_ms"]:
            curr.end_ms = min(nxt.start_ms, max(curr.start_ms + 250, nxt.start_ms - p["gap_ms"]))
    if wrap:
        split_out: list[Cue] = []
        for c in out:
            wrapped = smart_wrap(c.text, p["max_chars"], p["cjk"])
            lines = wrapped.split("\n")
            if len(lines) <= p["max_lines"]:
                split_out.append(Cue(c.start_ms, c.end_ms, wrapped))
            else:
                chunks = [
                    "\n".join(lines[i : i + p["max_lines"]])
                    for i in range(0, len(lines), p["max_lines"])
                ]
                weights = [max(1.0, visual_len(ch.replace("\n", ""), p["cjk"])) for ch in chunks]
                total_w = sum(weights)
                total_dur = max(len(chunks) * 300, c.end_ms - c.start_ms)
                cursor = c.start_ms
                for idx_ch, (ch, w) in enumerate(zip(chunks, weights)):
                    if idx_ch == len(chunks) - 1:
                        seg_end = max(cursor + 250, c.end_ms)
                    else:
                        seg_dur = max(250, round(total_dur * (w / total_w)))
                        seg_end = min(c.end_ms - p["gap_ms"], cursor + seg_dur)
                    split_out.append(Cue(cursor, seg_end, ch))
                    cursor = seg_end + p["gap_ms"]
        out = split_out
    return out


def merge_bilingual(primary: list[Cue], secondary: list[Cue], tolerance_ms: int = 450, order: str = "primary-top") -> list[Cue]:
    used: set[int] = set()
    merged: list[Cue] = []
    for p in primary:
        best_j = -1
        best_score = -1.0
        p_mid = (p.start_ms + p.end_ms) / 2.0
        for j, s in enumerate(secondary):
            if j in used:
                continue
            ov = min(p.end_ms, s.end_ms) - max(p.start_ms, s.start_ms)
            dist = abs(p_mid - (s.start_ms + s.end_ms) / 2.0)
            if ov > 0:
                score = 100000.0 + ov - dist * 0.1
            elif dist <= tolerance_ms:
                score = 10000.0 - dist
            else:
                continue
            if score > best_score:
                best_score = score
                best_j = j
        if best_j >= 0:
            used.add(best_j)
            s = secondary[best_j]
            pt = " ".join(p.text.splitlines()).strip()
            st = " ".join(s.text.splitlines()).strip()
            txt = f"{st}\n{pt}" if order == "secondary-top" else f"{pt}\n{st}"
            merged.append(Cue(p.start_ms, p.end_ms, txt))
        else:
            merged.append(Cue(p.start_ms, p.end_ms, p.text))
    for j, s in enumerate(secondary):
        if j not in used:
            merged.append(Cue(s.start_ms, s.end_ms, s.text))
    merged.sort(key=lambda x: x.start_ms)
    return merged


def serialize(cues: list[Cue], fmt: str, platform: str = "tiktok") -> str:
    if fmt == "vtt":
        body = "\n\n".join(f"{i}\n{fmt_vtt(c.start_ms)} --> {fmt_vtt(c.end_ms)}\n{c.text}" for i, c in enumerate(cues, 1))
        return f"WEBVTT\n\n{body}\n" if cues else "WEBVTT\n\n"
    if fmt == "ass":
        mv = round((SAFE_MARGIN_V_PCT.get(platform, 28) / 100.0) * 1920)
        header = [
            "[Script Info]",
            "Title: CueLoom Batch Pro Export",
            "ScriptType: v4.00+",
            "PlayResX: 1080",
            "PlayResY: 1920",
            "WrapStyle: 2",
            "ScaledBorderAndShadow: yes",
            "",
            "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
            f"Style: Default,Inter,56,&H00FFFFFF,&H000000FF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,4,1,2,86,86,{mv},1",
            "",
            "[Events]",
            "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
        ]
        ev = []
        for c in cues:
            lines = c.text.split("\n")
            if len(lines) >= 2:
                txt = f"{lines[0]}\\N{{\\c&H0066E5FF&\\fs48}}" + "\\N".join(lines[1:])
            else:
                txt = c.text.replace("\n", "\\N")
            ev.append(f"Dialogue: 0,{fmt_ass(c.start_ms)},{fmt_ass(c.end_ms)},Default,,0,0,0,,{txt}")
        return "\n".join(header + ev) + "\n"
    return "\n\n".join(f"{i}\n{fmt_srt(c.start_ms)} --> {fmt_srt(c.end_ms)}\n{c.text}" for i, c in enumerate(cues, 1)) + ("\n" if cues else "")


def render_html_report(reports: list[dict], preset: str, platform: str) -> str:
    total_files = len(reports)
    avg_before = round(sum(r["before"]["score"] for r in reports) / total_files) if total_files else 100
    avg_after = round(sum(r["after"]["score"] for r in reports) / total_files) if total_files else 100
    overlaps_fixed = sum(max(0, r["before"]["overlaps"] - r["after"]["overlaps"]) for r in reports)
    long_fixed = sum(max(0, r["before"]["long_lines"] - r["after"]["long_lines"]) for r in reports)
    generated = datetime.now().strftime("%Y-%m-%d %H:%M")

    rows = []
    for r in reports:
        b, a = r["before"], r["after"]
        delta = a["score"] - b["score"]
        badge_cls = "pass" if a["score"] >= 85 and a["overlaps"] == 0 else "warn"
        badge_txt = "PASS" if badge_cls == "pass" else "REVIEW"
        rows.append(
            "<tr>"
            f'<td class="mono">{html_lib.escape(r["file"])}</td>'
            f'<td>{b["cues"]} &rarr; {a["cues"]}</td>'
            f'<td><span class="score-before">{b["score"]}</span> &rarr; <strong class="score-after">{a["score"]}</strong> '
            f'<span class="delta">({"+" if delta >= 0 else ""}{delta})</span></td>'
            f'<td>{b["overlaps"]} &rarr; <strong>{a["overlaps"]}</strong></td>'
            f'<td>{b["long_lines"]} &rarr; <strong>{a["long_lines"]}</strong></td>'
            f'<td>{b["high_cps"]} &rarr; {a["high_cps"]}</td>'
            f'<td><span class="badge {badge_cls}">{badge_txt}</span></td>'
            "</tr>"
        )

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>CueLoom Batch Pro — Visual QC Report</title>
<style>
  :root {{ --bg:#09090b; --card:#141418; --border:rgba(255,255,255,0.1); --text:#f4f4f5; --muted:#a1a1aa; --green:#30d158; --blue:#0a84ff; --amber:#ff9f0a; }}
  * {{ box-sizing:border-box; }}
  body {{ margin:0; padding:32px 24px; background:var(--bg); color:var(--text); font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text","Segoe UI",sans-serif; -webkit-font-smoothing:antialiased; }}
  .wrap {{ max-width:1080px; margin:0 auto; }}
  .head {{ display:flex; justify-content:space-between; align-items:flex-end; flex-wrap:wrap; gap:12px; margin-bottom:24px; }}
  h1 {{ margin:0; font-size:1.6rem; letter-spacing:-0.025em; }}
  .meta {{ color:var(--muted); font-size:0.86rem; }}
  .kpis {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(180px,1fr)); gap:12px; margin-bottom:24px; }}
  .kpi {{ background:var(--card); border:1px solid var(--border); border-radius:16px; padding:16px 18px; }}
  .kpi-label {{ font-size:0.78rem; color:var(--muted); text-transform:uppercase; letter-spacing:0.04em; }}
  .kpi-val {{ font-size:1.75rem; font-weight:700; margin-top:6px; letter-spacing:-0.02em; }}
  .kpi-val.green {{ color:var(--green); }}
  .card {{ background:var(--card); border:1px solid var(--border); border-radius:18px; overflow:hidden; }}
  table {{ width:100%; border-collapse:collapse; font-size:0.9rem; }}
  th, td {{ padding:12px 14px; text-align:left; border-bottom:1px solid var(--border); }}
  th {{ color:var(--muted); font-size:0.78rem; text-transform:uppercase; letter-spacing:0.04em; background:rgba(255,255,255,0.02); }}
  tr:last-child td {{ border-bottom:none; }}
  .mono {{ font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:0.84rem; }}
  .score-before {{ color:var(--muted); }}
  .score-after {{ color:var(--green); }}
  .delta {{ color:var(--blue); font-size:0.8rem; }}
  .badge {{ display:inline-block; padding:3px 9px; border-radius:999px; font-size:0.74rem; font-weight:700; letter-spacing:0.03em; }}
  .badge.pass {{ background:rgba(48,209,88,0.16); color:var(--green); }}
  .badge.warn {{ background:rgba(255,159,10,0.16); color:var(--amber); }}
  .foot {{ margin-top:18px; color:var(--muted); font-size:0.82rem; display:flex; justify-content:space-between; }}
</style>
</head>
<body>
<div class="wrap">
  <div class="head">
    <div>
      <h1>CueLoom Batch Pro — Subtitle QC Report</h1>
      <div class="meta">Preset: <strong>{html_lib.escape(preset.upper())}</strong> &middot; Platform: <strong>{html_lib.escape(platform.upper())}</strong> &middot; Generated {generated}</div>
    </div>
    <div class="meta">100% Offline Local Engine</div>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Files Processed</div><div class="kpi-val">{total_files}</div></div>
    <div class="kpi"><div class="kpi-label">Avg Health Score</div><div class="kpi-val green">{avg_before} &rarr; {avg_after}</div></div>
    <div class="kpi"><div class="kpi-label">Overlaps Fixed</div><div class="kpi-val">{overlaps_fixed}</div></div>
    <div class="kpi"><div class="kpi-label">Long Lines Fixed</div><div class="kpi-val">{long_fixed}</div></div>
  </div>
  <div class="card">
    <table>
      <thead>
        <tr>
          <th>File</th><th>Cues</th><th>Health Score</th><th>Overlaps</th><th>Long Lines</th><th>High CPS</th><th>Status</th>
        </tr>
      </thead>
      <tbody>
        {"".join(rows)}
      </tbody>
    </table>
  </div>
  <div class="foot">
    <span>CueLoom Batch Pro v1.1</span>
    <span>Zero Upload &middot; Local Agency QC Deliverable</span>
  </div>
</div>
</body>
</html>
"""


def cmd_fix(args: argparse.Namespace) -> int:
    src = Path(args.input).resolve()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    files = [src] if src.is_file() else sorted(
        p for p in src.rglob("*") if p.is_file() and p.suffix.lower() in {".srt", ".vtt", ".ass", ".ssa"}
    )
    if not files:
        print("No subtitle files found.", file=sys.stderr)
        return 1

    reports = []
    ffmpeg_lines = ["@echo off", "REM Generated by CueLoom Batch Pro — Safe-Zone Burn-In Helper"]
    for f in files:
        raw = f.read_text(encoding="utf-8", errors="replace")
        cues = parse_subtitles(raw)
        before = audit_cues(cues, args.preset)
        fixed = fix_cues(cues, preset_id=args.preset, strip_sdh=args.strip_sdh, strip_fillers=args.strip_fillers)
        after = audit_cues(fixed, args.preset)
        rel = f.name if src.is_file() else str(f.relative_to(src))
        out_path = (out_dir / rel).with_suffix(f".{args.format}")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(serialize(fixed, args.format, args.platform), encoding="utf-8")
        reports.append({"file": rel, "before": before, "after": after, "output": str(out_path)})
        if args.format == "ass":
            stem = out_path.stem
            ffmpeg_lines.append(
                f'REM ffmpeg -i "{stem}.mp4" -vf "ass={out_path.name}" -c:a copy "{stem}_captioned.mp4"'
            )

    if args.report:
        rep_path = Path(args.report).resolve()
        rep_path.parent.mkdir(parents=True, exist_ok=True)
        rep_path.write_text(json.dumps({"preset": args.preset, "processed": len(reports), "files": reports}, ensure_ascii=False, indent=2), encoding="utf-8")

    if args.html_report:
        html_path = Path(args.html_report).resolve()
        html_path.parent.mkdir(parents=True, exist_ok=True)
        html_path.write_text(render_html_report(reports, args.preset, args.platform), encoding="utf-8")

    if args.gen_ffmpeg_script:
        Path(args.gen_ffmpeg_script).write_text("\n".join(ffmpeg_lines) + "\n", encoding="utf-8")

    print(f"Processed {len(reports)} file(s) -> {out_dir}")
    return 0


def cmd_merge_dir(args: argparse.Namespace) -> int:
    src = Path(args.input).resolve()
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    p_suf = args.primary_suffix.lower()
    s_suf = args.secondary_suffix.lower()

    all_subs = sorted(p for p in src.rglob("*") if p.is_file() and p.suffix.lower() in {".srt", ".vtt", ".ass", ".ssa"})
    by_dir_stem: dict[tuple[Path, str], Path] = {}
    for p in all_subs:
        by_dir_stem[(p.parent, p.stem.lower())] = p

    merged_count = 0
    for p in all_subs:
        low_stem = p.stem.lower()
        if not low_stem.endswith(p_suf):
            continue
        base_stem = p.stem[: len(p.stem) - len(p_suf)]
        partner = by_dir_stem.get((p.parent, base_stem.lower() + s_suf))
        if not partner:
            continue
        p_cues = parse_subtitles(p.read_text(encoding="utf-8", errors="replace"))
        s_cues = parse_subtitles(partner.read_text(encoding="utf-8", errors="replace"))
        merged = merge_bilingual(p_cues, s_cues, tolerance_ms=args.tolerance, order=args.order)
        rel_parent = p.parent.relative_to(src)
        out_path = out_dir / rel_parent / f"{base_stem}_bilingual.{args.format}"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(serialize(merged, args.format, args.platform), encoding="utf-8")
        merged_count += 1

    if merged_count == 0:
        print(f"No matching *{args.primary_suffix} + *{args.secondary_suffix} pairs found in {src}.", file=sys.stderr)
        return 1
    print(f"Merged {merged_count} bilingual pair(s) -> {out_dir}")
    return 0


def cmd_merge(args: argparse.Namespace) -> int:
    p_cues = parse_subtitles(Path(args.primary).read_text(encoding="utf-8", errors="replace"))
    s_cues = parse_subtitles(Path(args.secondary).read_text(encoding="utf-8", errors="replace"))
    merged = merge_bilingual(p_cues, s_cues, tolerance_ms=args.tolerance, order=args.order)
    out_path = Path(args.out).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    fmt = out_path.suffix.lstrip(".").lower()
    if fmt not in {"srt", "vtt", "ass"}:
        fmt = "srt"
    out_path.write_text(serialize(merged, fmt, args.platform), encoding="utf-8")
    print(f"Merged {len(merged)} bilingual cues -> {out_path}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(prog="cueloom", description="CueLoom Offline Subtitle Batch CLI")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_fix = sub.add_parser("fix", help="Batch fix a subtitle file or entire folder recursively")
    p_fix.add_argument("input", help="Input file or folder")
    p_fix.add_argument("--out", required=True, help="Output folder")
    p_fix.add_argument("--preset", choices=list(PRESETS.keys()), default="netflix")
    p_fix.add_argument("--format", choices=["srt", "vtt", "ass"], default="srt")
    p_fix.add_argument("--platform", choices=list(SAFE_MARGIN_V_PCT.keys()), default="tiktok")
    p_fix.add_argument("--strip-sdh", action="store_true")
    p_fix.add_argument("--strip-fillers", action="store_true")
    p_fix.add_argument("--report", help="Optional QC JSON report path")
    p_fix.add_argument("--html-report", help="Optional standalone visual HTML QC report path")
    p_fix.add_argument("--gen-ffmpeg-script", help="Optional .bat burn-in helper output path")
    p_fix.set_defaults(func=cmd_fix)

    p_merge = sub.add_parser("merge", help="Merge primary + secondary tracks into bilingual SRT/ASS")
    p_merge.add_argument("primary")
    p_merge.add_argument("secondary")
    p_merge.add_argument("--out", required=True)
    p_merge.add_argument("--tolerance", type=int, default=450)
    p_merge.add_argument("--order", choices=["primary-top", "secondary-top"], default="primary-top")
    p_merge.add_argument("--platform", choices=list(SAFE_MARGIN_V_PCT.keys()), default="tiktok")
    p_merge.set_defaults(func=cmd_merge)

    p_mdir = sub.add_parser("merge-dir", help="Batch-pair and merge bilingual subtitles across a folder")
    p_mdir.add_argument("input", help="Folder containing paired subtitle files")
    p_mdir.add_argument("--out", required=True, help="Output folder")
    p_mdir.add_argument("--primary-suffix", default="_en", help="Filename suffix for Track A (default: _en)")
    p_mdir.add_argument("--secondary-suffix", default="_zh", help="Filename suffix for Track B (default: _zh)")
    p_mdir.add_argument("--format", choices=["srt", "vtt", "ass"], default="ass")
    p_mdir.add_argument("--tolerance", type=int, default=450)
    p_mdir.add_argument("--order", choices=["primary-top", "secondary-top"], default="primary-top")
    p_mdir.add_argument("--platform", choices=list(SAFE_MARGIN_V_PCT.keys()), default="tiktok")
    p_mdir.set_defaults(func=cmd_merge_dir)

    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
