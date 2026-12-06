/**
 * CueLoom Core Engine — 100% Client-Side Subtitle, Safe-Zone & Repurpose Engine
 * Zero external dependencies. Runs identically in browsers and Node.js (for unit tests).
 */

export const PRESETS = {
  netflix: {
    id: 'netflix',
    label: 'Netflix / Broadcast',
    maxCharsPerLine: 42,
    maxLines: 2,
    maxCps: 20,
    minDurationMs: 833,
    maxDurationMs: 7000,
    minGapMs: 84,
    cjkMode: false,
  },
  youtube: {
    id: 'youtube',
    label: 'YouTube Standard',
    maxCharsPerLine: 42,
    maxLines: 2,
    maxCps: 22,
    minDurationMs: 700,
    maxDurationMs: 7000,
    minGapMs: 50,
    cjkMode: false,
  },
  tiktok: {
    id: 'tiktok',
    label: 'TikTok / Reels / Shorts',
    maxCharsPerLine: 26,
    maxLines: 2,
    maxCps: 24,
    minDurationMs: 500,
    maxDurationMs: 4000,
    minGapMs: 40,
    cjkMode: false,
  },
  cjk: {
    id: 'cjk',
    label: 'CJK / Bilingual (中文/双语)',
    maxCharsPerLine: 18,
    maxLines: 2,
    maxCps: 14,
    minDurationMs: 800,
    maxDurationMs: 6000,
    minGapMs: 60,
    cjkMode: true,
  },
};

export const SAFE_ZONES = {
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    topPct: 11,
    bottomPct: 24,
    rightPct: 17,
    rightTopPct: 40,
    leftPct: 5,
    recommendedMarginVPct: 28,
  },
  reels: {
    id: 'reels',
    name: 'Instagram Reels',
    topPct: 12,
    bottomPct: 26,
    rightPct: 16,
    rightTopPct: 46,
    leftPct: 5,
    recommendedMarginVPct: 30,
  },
  shorts: {
    id: 'shorts',
    name: 'YouTube Shorts',
    topPct: 11,
    bottomPct: 22,
    rightPct: 16,
    rightTopPct: 44,
    leftPct: 5,
    recommendedMarginVPct: 26,
  },
  douyin: {
    id: 'douyin',
    name: 'Douyin / RedNote (抖音/小红书)',
    topPct: 12,
    bottomPct: 25,
    rightPct: 18,
    rightTopPct: 40,
    leftPct: 5,
    recommendedMarginVPct: 29,
  },
};

const CJK_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF\uFF00-\uFFEF]/;

export function isCjkChar(ch) {
  return CJK_RE.test(ch);
}

export function visualLineLength(line, cjkMode = false) {
  let total = 0;
  for (const ch of line) {
    if (cjkMode) {
      total += isCjkChar(ch) ? 1.0 : 0.55;
    } else {
      total += isCjkChar(ch) ? 1.85 : 1.0;
    }
  }
  return Math.round(total * 10) / 10;
}

export function parseTimestampToMs(raw) {
  const s = String(raw || '').trim().replace(',', '.');
  const m = s.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/);
  if (!m) return null;
  const hh = m[1] ? parseInt(m[1], 10) : 0;
  const mm = parseInt(m[2], 10);
  const ss = parseInt(m[3], 10);
  const frac = (m[4] || '0').padEnd(3, '0').slice(0, 3);
  const ms = parseInt(frac, 10);
  return ((hh * 3600 + mm * 60 + ss) * 1000) + ms;
}

export function formatMsToSrt(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const hh = Math.floor(clamped / 3600000);
  const mm = Math.floor((clamped % 3600000) / 60000);
  const ss = Math.floor((clamped % 60000) / 1000);
  const rem = clamped % 1000;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(rem).padStart(3, '0')}`;
}

export function formatMsToVtt(ms) {
  return formatMsToSrt(ms).replace(',', '.');
}

export function formatMsToAss(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const hh = Math.floor(clamped / 3600000);
  const mm = Math.floor((clamped % 3600000) / 60000);
  const ss = Math.floor((clamped % 60000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function formatMsToChapter(ms) {
  const clamped = Math.max(0, Math.floor(ms / 1000));
  const hh = Math.floor(clamped / 3600);
  const mm = Math.floor((clamped % 3600) / 60);
  const ss = clamped % 60;
  if (hh > 0) {
    return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function formatMsToLrc(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const mm = Math.floor(clamped / 60000);
  const ss = Math.floor((clamped % 60000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `[${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
}

export function detectFormat(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return 'srt';
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      JSON.parse(text);
      return 'json';
    } catch (_) {
      // fall through
    }
  }
  if (/^WEBVTT/i.test(text)) return 'vtt';
  if (/^\[Script Info\]/im.test(text) || /^Dialogue:/im.test(text)) return 'ass';
  if (/^\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/m.test(text) && !/-->/.test(text)) return 'lrc';
  return 'srt';
}

export function parseSubtitles(rawText, formatHint = 'auto') {
  const cleaned = String(rawText || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
  if (!cleaned) return { format: 'srt', cues: [] };
  const format = formatHint === 'auto' ? detectFormat(cleaned) : formatHint;

  if (format === 'json') {
    const parsed = JSON.parse(cleaned);
    const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.cues) ? parsed.cues : []);
    const cues = arr
      .map((item, idx) => ({
        index: idx + 1,
        startMs: Number(item.startMs ?? parseTimestampToMs(item.start) ?? 0),
        endMs: Number(item.endMs ?? parseTimestampToMs(item.end) ?? 0),
        text: String(item.text ?? '').trim(),
      }))
      .filter((c) => !Number.isNaN(c.startMs) && !Number.isNaN(c.endMs));
    return { format: 'json', cues };
  }

  if (format === 'ass') {
    const cues = [];
    const lines = cleaned.split('\n');
    let idx = 1;
    for (const line of lines) {
      if (!line.startsWith('Dialogue:')) continue;
      const body = line.slice('Dialogue:'.length).trim();
      const parts = body.split(',');
      if (parts.length < 10) continue;
      const startMs = parseTimestampToMs(parts[1]);
      const endMs = parseTimestampToMs(parts[2]);
      if (startMs === null || endMs === null) continue;
      const rawDialogue = parts.slice(9).join(',');
      const text = rawDialogue
        .replace(/\\N/g, '\n')
        .replace(/\\n/g, '\n')
        .replace(/\{[^}]*\}/g, '')
        .trim();
      cues.push({ index: idx++, startMs, endMs, text });
    }
    return { format: 'ass', cues };
  }

  if (format === 'lrc') {
    const entries = [];
    for (const line of cleaned.split('\n')) {
      const tagMatches = [...line.matchAll(/\[(\d{1,2}:\d{2}(?:\.\d{1,3})?)\]/g)];
      if (!tagMatches.length) continue;
      const text = line.replace(/\[(\d{1,2}:\d{2}(?:\.\d{1,3})?)\]/g, '').trim();
      for (const m of tagMatches) {
        const startMs = parseTimestampToMs(m[1]);
        if (startMs !== null) entries.push({ startMs, text });
      }
    }
    entries.sort((a, b) => a.startMs - b.startMs);
    const cues = entries.map((e, idx) => {
      const next = entries[idx + 1];
      const endMs = next ? Math.max(e.startMs + 500, next.startMs - 50) : e.startMs + 3500;
      return { index: idx + 1, startMs: e.startMs, endMs, text: e.text };
    });
    return { format: 'lrc', cues };
  }

  // SRT & VTT unified robust block parser
  const lines = cleaned.split('\n');
  const cues = [];
  let i = 0;
  let cueIdx = 1;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line || /^WEBVTT/i.test(line) || /^NOTE\b/i.test(line) || /^STYLE\b/i.test(line)) {
      if (/^(NOTE|STYLE)\b/i.test(line)) {
        while (i < lines.length && lines[i].trim() !== '') i++;
      }
      i++;
      continue;
    }

    let timeLine = line;
    if (!timeLine.includes('-->')) {
      // Possibly cue number or identifier line
      if (i + 1 < lines.length && lines[i + 1].includes('-->')) {
        i++;
        timeLine = lines[i].trim();
      } else {
        i++;
        continue;
      }
    }

    const timeMatch = timeLine.match(
      /((?:\d+:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)\s*-->\s*((?:\d+:)?\d{1,2}:\d{1,2}(?:[.,]\d{1,3})?)/
    );
    if (!timeMatch) {
      i++;
      continue;
    }

    const startMs = parseTimestampToMs(timeMatch[1]);
    const endMs = parseTimestampToMs(timeMatch[2]);
    i++;
    const textLines = [];
    while (i < lines.length && lines[i].trim() !== '') {
      textLines.push(lines[i]);
      i++;
    }
    if (startMs !== null && endMs !== null) {
      cues.push({
        index: cueIdx++,
        startMs,
        endMs,
        text: textLines.join('\n').trim(),
      });
    }
  }
  return { format, cues };
}

export function toSRT(cues) {
  return cues
    .map((c, idx) => `${idx + 1}\n${formatMsToSrt(c.startMs)} --> ${formatMsToSrt(c.endMs)}\n${c.text}`)
    .join('\n\n') + (cues.length ? '\n' : '');
}

export function toVTT(cues) {
  const body = cues
    .map((c, idx) => `${idx + 1}\n${formatMsToVtt(c.startMs)} --> ${formatMsToVtt(c.endMs)}\n${c.text}`)
    .join('\n\n');
  return `WEBVTT\n\n${body}${cues.length ? '\n' : ''}`;
}

export function toLRC(cues) {
  return cues
    .map((c) => `${formatMsToLrc(c.startMs)}${c.text.replace(/\n+/g, ' / ')}`)
    .join('\n') + (cues.length ? '\n' : '');
}

export function toCSV(cues) {
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [['index', 'start', 'end', 'duration_sec', 'text'].join(',')];
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const dur = ((c.endMs - c.startMs) / 1000).toFixed(3);
    rows.push([
      i + 1,
      esc(formatMsToSrt(c.startMs)),
      esc(formatMsToSrt(c.endMs)),
      dur,
      esc(c.text),
    ].join(','));
  }
  return rows.join('\n') + '\n';
}

export function toJSON(cues) {
  return JSON.stringify(
    cues.map((c, idx) => ({
      index: idx + 1,
      startMs: c.startMs,
      endMs: c.endMs,
      start: formatMsToSrt(c.startMs),
      end: formatMsToSrt(c.endMs),
      text: c.text,
    })),
    null,
    2
  ) + '\n';
}

export function toASS(cues, opts = {}) {
  const playResX = opts.playResX ?? 1080;
  const playResY = opts.playResY ?? 1920;
  const fontName = opts.fontName ?? 'Inter';
  const fontSize = opts.fontSize ?? 64;
  const marginV = opts.marginV ?? Math.round(playResY * 0.28);
  const marginH = opts.marginH ?? Math.round(playResX * 0.08);
  const outline = opts.outline ?? 4;
  const primaryColor = opts.primaryColor ?? '&H00FFFFFF';
  const secondaryLineColor = opts.secondaryLineColor ?? '&H0066E5FF';
  const bilingualHighlight = Boolean(opts.bilingualHighlight);

  const header = [
    '[Script Info]',
    'Title: CueLoom Export',
    'ScriptType: v4.00+',
    `PlayResX: ${playResX}`,
    `PlayResY: ${playResY}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,${fontName},${fontSize},${primaryColor},&H000000FF,&H00101010,&H80000000,-1,0,0,0,100,100,0,0,1,${outline},1,2,${marginH},${marginH},${marginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const events = cues.map((c) => {
    const lines = c.text.split('\n');
    let formattedText;
    if (bilingualHighlight && lines.length >= 2) {
      const top = lines[0];
      const rest = lines.slice(1).join('\\N');
      formattedText = `${top}\\N{\\c${secondaryLineColor}\\fs${Math.round(fontSize * 0.86)}}${rest}`;
    } else {
      formattedText = lines.join('\\N');
    }
    return `Dialogue: 0,${formatMsToAss(c.startMs)},${formatMsToAss(c.endMs)},Default,,0,0,0,,${formattedText}`;
  });

  return header.concat(events).join('\n') + '\n';
}

export function cleanText(text, opts = {}) {
  let out = String(text || '');
  if (opts.stripHtml) {
    out = out.replace(/<[^>]+>/g, '').replace(/\{\\?[^}]+\}/g, '');
  }
  if (opts.stripSdh) {
    out = out
      .replace(/\[[^\]]+\]/g, '')
      .replace(/\((?:music|applause|laughter|sighs|cheering|groans|inaudible|sfx|sound[^)]*)\)/gi, '')
      .replace(/[♪♫]+/g, '');
  }
  if (opts.stripFillers) {
    out = out.replace(/\b(?:um+|uh+|er+|hmm+)\b[,\s]*/gi, '');
  }
  out = out
    .split('\n')
    .map((line) => line.replace(/[ \t]{2,}/g, ' ').replace(/^\s*,\s*/, '').trim())
    .filter((line) => line.length > 0)
    .join('\n');
  return out.trim();
}

export function smartWrapText(text, maxWidth = 42, maxLines = 2, cjkMode = false) {
  const flat = String(text || '').replace(/\s*\n\s*/g, ' ').replace(/[ \t]{2,}/g, ' ').trim();
  if (!flat) return '';
  if (visualLineLength(flat, cjkMode) <= maxWidth) return flat;

  // Tokenize keeping CJK characters splitable and Latin words intact
  const tokens = [];
  let buf = '';
  for (const ch of flat) {
    if (isCjkChar(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      tokens.push(ch);
    } else if (/\s/.test(ch)) {
      if (buf) {
        tokens.push(buf);
        buf = '';
      }
      tokens.push(' ');
    } else {
      buf += ch;
    }
  }
  if (buf) tokens.push(buf);

  const lines = [];
  let current = '';
  for (const tok of tokens) {
    if (tok === ' ' && !current) continue;
    const candidate = current + tok;
    if (visualLineLength(candidate.trimEnd(), cjkMode) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current.trim());
      current = tok === ' ' ? '' : tok;
    }
  }
  if (current.trim()) lines.push(current.trim());

  // Balance 2-line wraps slightly if there are exactly 2 lines and the second is tiny
  if (lines.length === 2 && maxLines === 2) {
    const l1 = visualLineLength(lines[0], cjkMode);
    const l2 = visualLineLength(lines[1], cjkMode);
    if (l2 < maxWidth * 0.25 && l1 > maxWidth * 0.75) {
      // Keep natural break unless severely unbalanced; attempt punctuation split
      const punctSplit = flat.match(/^(.+?[,，。!?;；:：])\s+(.+)$/);
      if (
        punctSplit &&
        visualLineLength(punctSplit[1], cjkMode) <= maxWidth &&
        visualLineLength(punctSplit[2], cjkMode) <= maxWidth
      ) {
        return `${punctSplit[1].trim()}\n${punctSplit[2].trim()}`;
      }
    }
  }

  return lines.join('\n');
}

export function auditCues(cues, presetId = 'netflix') {
  const preset = PRESETS[presetId] || PRESETS.netflix;
  const issues = [];
  const counts = {
    overlap: 0,
    long_line: 0,
    too_many_lines: 0,
    high_cps: 0,
    too_short: 0,
    too_long: 0,
    empty_text: 0,
    has_sdh: 0,
    has_html: 0,
  };

  let totalDurationMs = 0;
  let totalCps = 0;
  let validCpsCount = 0;

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const durMs = Math.max(0, c.endMs - c.startMs);
    totalDurationMs = Math.max(totalDurationMs, c.endMs);

    if (!c.text || !c.text.trim()) {
      counts.empty_text++;
      issues.push({ index: i + 1, type: 'empty_text', severity: 'error', detail: 'Empty cue text' });
      continue;
    }

    if (/<[^>]+>|\{\\?[^}]+\}/.test(c.text)) {
      counts.has_html++;
      issues.push({ index: i + 1, type: 'has_html', severity: 'warn', detail: 'Contains HTML/ASS tags' });
    }

    if (/\[[^\]]+\]|[♪♫]/.test(c.text)) {
      counts.has_sdh++;
      issues.push({ index: i + 1, type: 'has_sdh', severity: 'info', detail: 'Contains SDH/music cue' });
    }

    const lines = c.text.split('\n');
    if (lines.length > preset.maxLines) {
      counts.too_many_lines++;
      issues.push({
        index: i + 1,
        type: 'too_many_lines',
        severity: 'warn',
        detail: `${lines.length} lines (max ${preset.maxLines})`,
      });
    }

    for (const ln of lines) {
      const w = visualLineLength(ln, preset.cjkMode);
      if (w > preset.maxCharsPerLine) {
        counts.long_line++;
        issues.push({
          index: i + 1,
          type: 'long_line',
          severity: 'warn',
          detail: `Line width ${w} > ${preset.maxCharsPerLine}`,
        });
        break;
      }
    }

    if (durMs < preset.minDurationMs) {
      counts.too_short++;
      issues.push({
        index: i + 1,
        type: 'too_short',
        severity: 'warn',
        detail: `${(durMs / 1000).toFixed(2)}s < ${(preset.minDurationMs / 1000).toFixed(2)}s`,
      });
    } else if (durMs > preset.maxDurationMs) {
      counts.too_long++;
      issues.push({
        index: i + 1,
        type: 'too_long',
        severity: 'info',
        detail: `${(durMs / 1000).toFixed(2)}s > ${(preset.maxDurationMs / 1000).toFixed(2)}s`,
      });
    }

    const plainLen = visualLineLength(c.text.replace(/\n/g, ''), preset.cjkMode);
    if (durMs > 0) {
      const cps = plainLen / (durMs / 1000);
      totalCps += cps;
      validCpsCount++;
      if (cps > preset.maxCps) {
        counts.high_cps++;
        issues.push({
          index: i + 1,
          type: 'high_cps',
          severity: 'error',
          detail: `${cps.toFixed(1)} CPS > ${preset.maxCps}`,
        });
      }
    }

    if (i > 0 && cues[i - 1].endMs > c.startMs) {
      counts.overlap++;
      issues.push({
        index: i + 1,
        type: 'overlap',
        severity: 'error',
        detail: `Overlaps previous cue by ${cues[i - 1].endMs - c.startMs}ms`,
      });
    }
  }

  const penalty =
    counts.overlap * 6 +
    counts.empty_text * 5 +
    counts.high_cps * 3 +
    counts.long_line * 2 +
    counts.too_many_lines * 2 +
    counts.too_short * 1.5 +
    counts.has_html * 1.5;

  const score = cues.length === 0 ? 100 : Math.max(0, Math.round(100 - Math.min(100, (penalty / Math.max(1, cues.length)) * 18)));

  return {
    preset: preset.id,
    cueCount: cues.length,
    totalDurationMs,
    avgCps: validCpsCount ? Math.round((totalCps / validCpsCount) * 10) / 10 : 0,
    score,
    counts,
    issues,
  };
}

export function fixCues(cues, opts = {}) {
  const preset = PRESETS[opts.preset || 'netflix'] || PRESETS.netflix;
  const minGapMs = opts.minGapMs ?? preset.minGapMs;
  const maxWidth = opts.maxCharsPerLine ?? preset.maxCharsPerLine;
  const maxLines = opts.maxLines ?? preset.maxLines;

  let result = cues.map((c) => ({ ...c }));

  // 1. Clean text
  result = result.map((c) => ({
    ...c,
    text: cleanText(c.text, {
      stripHtml: opts.stripHtml !== false,
      stripSdh: Boolean(opts.stripSdh),
      stripFillers: Boolean(opts.stripFillers),
    }),
  }));

  // 2. Remove empty
  if (opts.removeEmpty !== false) {
    result = result.filter((c) => c.text.length > 0);
  }

  // 3. Sort chronologically
  result.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  // 4. Fix overlaps & enforce minimum gap
  if (opts.fixOverlaps !== false) {
    for (let i = 0; i < result.length - 1; i++) {
      const curr = result[i];
      const next = result[i + 1];
      if (curr.endMs > next.startMs - minGapMs) {
        curr.endMs = Math.max(curr.startMs + 250, next.startMs - minGapMs);
        if (curr.endMs > next.startMs) {
          curr.endMs = next.startMs;
        }
      }
    }
  }

  // 5. Clamp durations safely without re-introducing overlaps
  if (opts.clampDuration) {
    for (let i = 0; i < result.length; i++) {
      const curr = result[i];
      const next = result[i + 1];
      const dur = curr.endMs - curr.startMs;
      if (dur < preset.minDurationMs) {
        const maxAllowed = next ? Math.max(curr.endMs, next.startMs - minGapMs) : curr.startMs + preset.minDurationMs;
        curr.endMs = Math.min(curr.startMs + preset.minDurationMs, maxAllowed);
      } else if (dur > preset.maxDurationMs) {
        curr.endMs = curr.startMs + preset.maxDurationMs;
      }
    }
  }

  // 6. Smart wrap lines & auto-split cues exceeding maxLines
  if (opts.smartWrap !== false) {
    const wrappedResult = [];
    for (const c of result) {
      const wrapped = smartWrapText(c.text, maxWidth, maxLines, preset.cjkMode);
      const lines = wrapped.split('\n');
      if (lines.length > maxLines && opts.autoSplitLong !== false) {
        const chunks = [];
        for (let k = 0; k < lines.length; k += maxLines) {
          chunks.push(lines.slice(k, k + maxLines).join('\n'));
        }
        const totalChars = chunks.reduce((acc, s) => acc + Math.max(1, s.length), 0);
        const totalDur = Math.max(chunks.length * 400, c.endMs - c.startMs);
        let cursor = c.startMs;
        for (let idx = 0; idx < chunks.length; idx++) {
          const share = idx === chunks.length - 1
            ? c.endMs - cursor
            : Math.max(400, Math.round((chunks[idx].length / totalChars) * totalDur) - minGapMs);
          const endMs = idx === chunks.length - 1 ? Math.max(cursor + 350, c.endMs) : Math.min(c.endMs - 300, cursor + share);
          wrappedResult.push({ ...c, startMs: cursor, endMs, text: chunks[idx] });
          cursor = endMs + minGapMs;
        }
      } else {
        wrappedResult.push({ ...c, text: wrapped });
      }
    }
    result = wrappedResult;
  }

  // 7. Renumber
  return result.map((c, idx) => ({ ...c, index: idx + 1 }));
}

export function shiftCues(cues, offsetMs) {
  const delta = Math.round(Number(offsetMs) || 0);
  return cues.map((c, idx) => {
    const startMs = Math.max(0, c.startMs + delta);
    const dur = Math.max(100, c.endMs - c.startMs);
    const endMs = Math.max(startMs + 100, c.endMs + delta);
    return { ...c, index: idx + 1, startMs, endMs: endMs > startMs ? endMs : startMs + dur };
  });
}

export function stretchCues(cues, from1Ms, to1Ms, from2Ms, to2Ms) {
  if (from2Ms === from1Ms) return cues.map((c, idx) => ({ ...c, index: idx + 1 }));
  const scale = (to2Ms - to1Ms) / (from2Ms - from1Ms);
  const mapTime = (t) => Math.max(0, Math.round(to1Ms + (t - from1Ms) * scale));
  return cues.map((c, idx) => {
    const startMs = mapTime(c.startMs);
    const endMs = Math.max(startMs + 100, mapTime(c.endMs));
    return { ...c, index: idx + 1, startMs, endMs };
  });
}

export function convertFps(cues, fromFps, toFps) {
  const f1 = Number(fromFps);
  const f2 = Number(toFps);
  if (!f1 || !f2 || f1 <= 0 || f2 <= 0) return cues;
  const ratio = f1 / f2;
  return cues.map((c, idx) => {
    const startMs = Math.max(0, Math.round(c.startMs * ratio));
    const endMs = Math.max(startMs + 100, Math.round(c.endMs * ratio));
    return { ...c, index: idx + 1, startMs, endMs };
  });
}

export function mergeBilingual(primaryCues, secondaryCues, opts = {}) {
  const toleranceMs = Number(opts.toleranceMs ?? 450);
  const order = opts.order || 'primary-top';
  const unmatchedMode = opts.unmatchedMode || 'keep';

  const usedSec = new Set();
  const merged = [];

  for (const p of primaryCues) {
    let bestIdx = -1;
    let bestScore = -1;
    const pMid = (p.startMs + p.endMs) / 2;

    for (let j = 0; j < secondaryCues.length; j++) {
      if (usedSec.has(j)) continue;
      const s = secondaryCues[j];
      const overlap = Math.min(p.endMs, s.endMs) - Math.max(p.startMs, s.startMs);
      const sMid = (s.startMs + s.endMs) / 2;
      const dist = Math.abs(pMid - sMid);

      if (overlap > 0) {
        const score = 100000 + overlap - dist * 0.1;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = j;
        }
      } else if (dist <= toleranceMs) {
        const score = 10000 - dist;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = j;
        }
      }
    }

    if (bestIdx !== -1) {
      usedSec.add(bestIdx);
      const s = secondaryCues[bestIdx];
      const pTxt = p.text.replace(/\n+/g, ' ').trim();
      const sTxt = s.text.replace(/\n+/g, ' ').trim();
      const text = order === 'secondary-top' ? `${sTxt}\n${pTxt}` : `${pTxt}\n${sTxt}`;
      merged.push({
        startMs: p.startMs,
        endMs: Math.max(p.endMs, p.startMs + 200),
        text,
      });
    } else if (unmatchedMode === 'keep') {
      merged.push({ startMs: p.startMs, endMs: p.endMs, text: p.text });
    }
  }

  if (unmatchedMode === 'keep') {
    for (let j = 0; j < secondaryCues.length; j++) {
      if (!usedSec.has(j)) {
        const s = secondaryCues[j];
        merged.push({ startMs: s.startMs, endMs: s.endMs, text: s.text });
      }
    }
  }

  merged.sort((a, b) => a.startMs - b.startMs);
  return merged.map((c, idx) => ({ ...c, index: idx + 1 }));
}

export function splitBilingual(cues) {
  const primary = [];
  const secondary = [];
  for (const c of cues) {
    const lines = c.text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2) {
      primary.push({ index: primary.length + 1, startMs: c.startMs, endMs: c.endMs, text: lines[0] });
      secondary.push({ index: secondary.length + 1, startMs: c.startMs, endMs: c.endMs, text: lines.slice(1).join('\n') });
    } else if (lines.length === 1) {
      primary.push({ index: primary.length + 1, startMs: c.startMs, endMs: c.endMs, text: lines[0] });
    }
  }
  return { primary, secondary };
}

export function toYouTubeChapters(cues, opts = {}) {
  if (!cues.length) return '';
  const minGapMs = (Number(opts.minGapSec) || 4) * 1000;
  const minChapterMs = (Number(opts.minChapterSec) || 30) * 1000;
  const maxChapters = Number(opts.maxChapters) || 15;

  const chapters = [];
  let lastStart = -minChapterMs;

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const prev = i > 0 ? cues[i - 1] : null;
    const gap = prev ? c.startMs - prev.endMs : minGapMs + 1;
    const isFirst = i === 0;
    const enoughElapsed = c.startMs - lastStart >= minChapterMs;

    if (isFirst || (gap >= minGapMs && enoughElapsed)) {
      const cleanTitle = c.text
        .replace(/\n+/g, ' ')
        .replace(/[^\p{L}\p{N}\s,'’\-—:]/gu, '')
        .trim()
        .slice(0, 56);
      chapters.push({
        timeMs: isFirst ? 0 : c.startMs,
        title: cleanTitle || `Section ${chapters.length + 1}`,
      });
      lastStart = isFirst ? 0 : c.startMs;
      if (chapters.length >= maxChapters) break;
    }
  }

  // Fallback: if audio has no large silence gaps, split evenly into 4-6 chapters for long videos
  const totalMs = cues[cues.length - 1].endMs;
  if (chapters.length < 3 && totalMs >= minChapterMs * 3) {
    const targetCount = Math.min(maxChapters, Math.max(3, Math.floor(totalMs / Math.max(minChapterMs, 45000))));
    const step = totalMs / targetCount;
    const evenChapters = [];
    for (let k = 0; k < targetCount; k++) {
      const t = k === 0 ? 0 : Math.round(k * step);
      const nearest = cues.find((c) => c.startMs >= t) || cues[cues.length - 1];
      const title = nearest.text.replace(/\n+/g, ' ').trim().slice(0, 56) || `Part ${k + 1}`;
      evenChapters.push({ timeMs: k === 0 ? 0 : nearest.startMs, title });
    }
    return evenChapters.map((ch) => `${formatMsToChapter(ch.timeMs)} ${ch.title}`).join('\n');
  }

  return chapters.map((ch) => `${formatMsToChapter(ch.timeMs)} ${ch.title}`).join('\n');
}

export function toCleanTranscript(cues, opts = {}) {
  const paragraphGapMs = (Number(opts.paragraphGapSec) || 2.5) * 1000;
  const includeTimestamps = Boolean(opts.includeTimestamps);
  const paragraphs = [];
  let current = [];
  let paraStart = cues[0]?.startMs ?? 0;

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    const prev = i > 0 ? cues[i - 1] : null;
    const text = c.text.replace(/\n+/g, ' ').trim();
    if (!text) continue;

    if (prev && c.startMs - prev.endMs >= paragraphGapMs && current.length > 0) {
      const prefix = includeTimestamps ? `[${formatMsToChapter(paraStart)}] ` : '';
      paragraphs.push(prefix + current.join(' '));
      current = [];
      paraStart = c.startMs;
    }
    current.push(text);
  }
  if (current.length > 0) {
    const prefix = includeTimestamps ? `[${formatMsToChapter(paraStart)}] ` : '';
    paragraphs.push(prefix + current.join(' '));
  }
  return paragraphs.join('\n\n');
}

export function toMarkdownNotes(cues, opts = {}) {
  const transcript = toCleanTranscript(cues, {
    paragraphGapSec: opts.paragraphGapSec ?? 3.0,
    includeTimestamps: true,
  });
  const chapters = toYouTubeChapters(cues, opts);
  return [
    '# Transcript & Chapter Notes',
    '',
    '## Key Chapters',
    '',
    ...chapters.split('\n').filter(Boolean).map((line) => `- ${line}`),
    '',
    '## Full Transcript',
    '',
    transcript,
    '',
  ].join('\n');
}

export function evaluateSafeZone(platformId, marginVPct, fontSizePx = 56, lines = 2, maxWidthPct = 80) {
  const zone = SAFE_ZONES[platformId] || SAFE_ZONES.tiktok;
  const mV = Number(marginVPct);
  // Estimate subtitle box vertical height as % of 1920px frame
  const boxHeightPct = Math.round(((fontSizePx * 1.35 * lines + 24) / 1920) * 1000) / 10;
  const boxBottomPct = mV;
  const boxTopFromTopPct = 100 - (boxBottomPct + boxHeightPct);
  const boxRightEdgeFromRightPct = (100 - maxWidthPct) / 2;

  const warnings = [];
  let status = 'safe';

  if (boxBottomPct < zone.bottomPct) {
    status = 'danger';
    warnings.push(`Bottom caption edge (${boxBottomPct}%) enters ${zone.name} bottom UI zone (< ${zone.bottomPct}%).`);
  }
  if (boxTopFromTopPct < zone.topPct) {
    status = 'danger';
    warnings.push(`Top caption edge (${boxTopFromTopPct.toFixed(1)}%) hits ${zone.name} top header (< ${zone.topPct}%).`);
  }
  const overlapsRightBandVertically = (100 - boxBottomPct) > zone.rightTopPct && boxBottomPct < (100 - zone.rightTopPct);
  if (overlapsRightBandVertically && boxRightEdgeFromRightPct < zone.rightPct) {
    if (status !== 'danger') status = 'warn';
    warnings.push(`Wide lines (${maxWidthPct}% width) may clip the right action rail (${zone.rightPct}% margin). Keep text under ${Math.round(100 - zone.rightPct * 2)}% width or shorten lines.`);
  }

  return {
    platform: zone.id,
    status,
    boxHeightPct,
    marginVPx1920: Math.round((mV / 100) * 1920),
    recommendedMarginVPct: zone.recommendedMarginVPct,
    warnings,
  };
}

export const SAMPLE_SRT = `1
00:00:00,200 --> 00:00:04,800
[Music] Um, welcome back to the channel! Today we are fixing messy AI captions that break YouTube and TikTok safe zones.

2
00:00:04,300 --> 00:00:07,900
<i>Notice how this cue overlaps the first one by 500ms</i> and contains HTML tags.

3
00:00:08,100 --> 00:00:08,650
Too short!

4
00:00:13,200 --> 00:00:17,800
Uh, in section two, we test bilingual merging and linear timestamp stretching for podcasts.

5
00:00:18,000 --> 00:00:22,600
(Applause) Everything runs 100% locally in your browser with zero uploads and zero paywalls.
`;

export const SAMPLE_SRT_ZH = `1
00:00:00,250 --> 00:00:04,750
欢迎回到频道！今天我们一键修复破坏 YouTube 和 TikTok 安全区的脏字幕。

2
00:00:04,400 --> 00:00:07,850
注意这条字幕与上一条重叠了 500 毫秒，还夹杂着 HTML 标签。

3
00:00:08,150 --> 00:00:08,700
太短了！

4
00:00:13,250 --> 00:00:17,750
第二部分我们测试双语字幕自动对齐，以及长播客的时间轴线性拉伸。

5
00:00:18,050 --> 00:00:22,550
所有处理 100% 在浏览器本地完成，不上传文件，也没有订阅付费墙。
`;
