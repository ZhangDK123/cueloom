import assert from 'node:assert/strict';
import {
  SAMPLE_SRT,
  SAMPLE_SRT_ZH,
  parseSubtitles,
  auditCues,
  fixCues,
  shiftCues,
  stretchCues,
  convertFps,
  mergeBilingual,
  splitBilingual,
  toSRT,
  toVTT,
  toASS,
  toCSV,
  toJSON,
  toLRC,
  toYouTubeChapters,
  toCleanTranscript,
  evaluateSafeZone,
} from '../src/assets/engine.js';

// 1. Parse & Audit messy SRT
const parsed = parseSubtitles(SAMPLE_SRT);
assert.equal(parsed.format, 'srt');
assert.equal(parsed.cues.length, 5);
const before = auditCues(parsed.cues, 'netflix');
assert.ok(before.counts.overlap >= 1, 'Expected at least 1 overlap in sample');
assert.ok(before.counts.has_html >= 1, 'Expected HTML tag detection');
assert.ok(before.counts.has_sdh >= 1, 'Expected SDH detection');

// 2. Auto-Fix removes overlaps, HTML, SDH, fillers & wraps lines
const fixed = fixCues(parsed.cues, {
  preset: 'netflix',
  stripHtml: true,
  stripSdh: true,
  stripFillers: true,
  fixOverlaps: true,
  clampDuration: true,
  smartWrap: true,
});
const after = auditCues(fixed, 'netflix');
assert.equal(after.counts.overlap, 0, 'Fixed cues must have 0 overlaps');
assert.equal(after.counts.has_html, 0, 'Fixed cues must have 0 HTML tags');
assert.equal(after.counts.has_sdh, 0, 'Fixed cues must have 0 SDH tags');
assert.ok(after.score > before.score, `Expected score improvement: ${before.score} -> ${after.score}`);

// 3. Round-trip VTT, ASS, LRC, JSON, CSV
const vtt = toVTT(fixed);
assert.ok(vtt.startsWith('WEBVTT'));
assert.equal(parseSubtitles(vtt).cues.length, fixed.length);

const ass = toASS(fixed, { playResX: 1080, playResY: 1920, marginV: 538, bilingualHighlight: true });
assert.ok(ass.includes('PlayResY: 1920'));
assert.equal(parseSubtitles(ass).cues.length, fixed.length);

const lrc = toLRC(fixed);
assert.equal(parseSubtitles(lrc).cues.length, fixed.length);

const jsonStr = toJSON(fixed);
assert.equal(parseSubtitles(jsonStr).cues.length, fixed.length);

const csv = toCSV(fixed);
assert.ok(csv.startsWith('index,start,end,duration_sec,text'));

// 4. Bilingual merge & split
const zhCues = parseSubtitles(SAMPLE_SRT_ZH).cues;
const merged = mergeBilingual(parsed.cues, zhCues, { toleranceMs: 500 });
assert.equal(merged.length, parsed.cues.length);
assert.ok(merged[0].text.includes('\n'), 'Merged cue should have 2 lines');

const split = splitBilingual(merged);
assert.equal(split.primary.length, merged.length);
assert.equal(split.secondary.length, merged.length);

// 5. Shift, 2-point stretch, FPS conversion
const shifted = shiftCues(fixed, 1000);
assert.equal(shifted[0].startMs, fixed[0].startMs + 1000);
const clampedShift = shiftCues(fixed, -999999);
assert.equal(clampedShift[0].startMs, 0);

const stretched = stretchCues(fixed, 0, 0, 10000, 12000);
assert.equal(stretched[0].startMs, Math.round(fixed[0].startMs * 1.2));

const fpsConv = convertFps(fixed, 25, 23.976);
assert.ok(fpsConv[fixed.length - 1].endMs > fixed[fixed.length - 1].endMs);

// 6. Repurpose: YouTube chapters & clean transcript
const chapters = toYouTubeChapters(fixed, { minGapSec: 3, minChapterSec: 5 });
assert.ok(chapters.startsWith('00:00 '), 'YouTube chapters must start at 00:00');
const transcript = toCleanTranscript(fixed, { paragraphGapSec: 3, includeTimestamps: true });
assert.ok(transcript.includes('[00:00]'));

// 7. Safe zone evaluation
const unsafe = evaluateSafeZone('tiktok', 12, 56, 2, 76);
assert.equal(unsafe.status, 'danger');
const safe = evaluateSafeZone('tiktok', 28, 54, 2, 62);
assert.equal(safe.status, 'safe');

console.log('ALL ENGINE TESTS PASSED:', {
  beforeScore: before.score,
  afterScore: after.score,
  cues: fixed.length,
});
