import {
  PRESETS,
  SAFE_ZONES,
  SAMPLE_SRT,
  SAMPLE_SRT_ZH,
  parseSubtitles,
  parseTimestampToMs,
  formatMsToSrt,
  toSRT,
  toVTT,
  toASS,
  toLRC,
  toCSV,
  toJSON,
  auditCues,
  fixCues,
  shiftCues,
  stretchCues,
  convertFps,
  mergeBilingual,
  splitBilingual,
  toYouTubeChapters,
  toCleanTranscript,
  toMarkdownNotes,
  evaluateSafeZone,
} from './engine.js';

/**
 * Apple Fluid Spring Solver (WWDC 2018 — Designing Fluid Interfaces)
 * Parameterized by Apple's designer-friendly (dampingRatio, response),
 * supports live interruption from presentation value + velocity handoff.
 */
class FluidSpring {
  constructor(initial = 0, { damping = 1.0, response = 0.34, onUpdate } = {}) {
    this.value = initial;
    this.target = initial;
    this.velocity = 0;
    this.damping = damping;
    this.response = response;
    this.onUpdate = onUpdate || (() => {});
    this._raf = null;
    this._lastTs = 0;
  }

  setImmediate(val) {
    this.stop();
    this.value = val;
    this.target = val;
    this.velocity = 0;
    this.onUpdate(this.value);
  }

  animateTo(target, { velocity, damping, response } = {}) {
    if (typeof velocity === 'number' && !Number.isNaN(velocity)) {
      this.velocity = velocity;
    }
    if (typeof damping === 'number') this.damping = damping;
    if (typeof response === 'number') this.response = response;
    this.target = target;

    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      this.setImmediate(target);
      return;
    }
    if (!this._raf) {
      this._lastTs = performance.now();
      this._raf = requestAnimationFrame((ts) => this._step(ts));
    }
  }

  stop() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = null;
    }
  }

  _step(ts) {
    const dt = Math.min(0.032, Math.max(0.001, (ts - this._lastTs) / 1000));
    this._lastTs = ts;

    // Apple spring physics: stiffness = (2π / response)^2, damping = 4π * dampingRatio / response
    const omega = (2 * Math.PI) / Math.max(0.08, this.response);
    const stiffness = omega * omega;
    const dampCoeff = 2 * this.damping * omega;

    const displacement = this.value - this.target;
    const accel = -stiffness * displacement - dampCoeff * this.velocity;
    this.velocity += accel * dt;
    this.value += this.velocity * dt;

    this.onUpdate(this.value);

    if (Math.abs(this.value - this.target) < 0.05 && Math.abs(this.velocity) < 0.05) {
      this.value = this.target;
      this.velocity = 0;
      this.onUpdate(this.value);
      this._raf = null;
      return;
    }
    this._raf = requestAnimationFrame((nextTs) => this._step(nextTs));
  }
}

// Apple exact rubber-banding & momentum projection helpers (§6 & §9)
function rubberband(overshoot, dimension, constant = 0.55) {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

function projectMomentum(initialVelocity, decelerationRate = 0.992) {
  return (initialVelocity / 1000) * decelerationRate / (1 - decelerationRate);
}

const I18N = {
  en: {
    badge: '100% Local · Zero Upload',
    tabQc: 'QC & Auto-Fix',
    tabSafe: '9:16 Safe Zone',
    tabBilingual: 'Bilingual Merge / Split',
    tabSync: 'Shift / Stretch / FPS',
    tabRepurpose: 'Chapters & Transcript',
    tabConvert: 'Convert Formats',
    loadFile: 'Upload SRT / VTT / ASS / LRC',
    loadSample: 'Load Messy Demo',
    clear: 'Clear',
    copyOut: 'Copy Output',
    downloadOut: 'Download',
    runFix: 'Auto-Fix All Issues',
    inputLabel: 'Source Subtitles (auto-detects SRT, VTT, ASS, LRC, JSON)',
    outputLabel: 'Processed Output',
    score: 'Health Score',
    cues: 'Cues',
    avgCps: 'Avg CPS',
    overlaps: 'Overlaps',
    issuesFound: 'Issues',
    noIssues: 'Clean! No timing or readability violations found for this preset.',
    dragHint: 'Drag caption vertically inside phone · 1:1 spring physics',
    snapSafe: 'Snap to Safe Zone',
    proTitle: 'Processing 50+ Videos a Week? Get CueLoom Batch Pro (One-Time License)',
    proSub: 'Stop dragging files one by one. Run local folder-wide batch cleanup, bilingual ASS styling, and FFmpeg burn-in presets offline on Windows & macOS — zero subscription.',
    proCtaGlobal: 'Get Batch Pro ($19 One-Time)',
    proCtaCn: '国内买断版 (¥29 永久)',
    proCtaGithub: 'Free CLI on GitHub',
    copied: 'Copied to clipboard',
    downloaded: 'File downloaded locally',
    sampleLoaded: 'Loaded messy sample subtitles',
    fixedMsg: 'Auto-fix complete',
  },
  zh: {
    badge: '100% 浏览器本地 · 零上传',
    tabQc: '字幕体检 & 一键修复',
    tabSafe: '竖屏安全区预览',
    tabBilingual: '双语合并 / 拆分',
    tabSync: '时间轴平移 / 拉伸 / FPS',
    tabRepurpose: '转 YouTube 章节 / 文稿',
    tabConvert: '全格式互转',
    loadFile: '导入 SRT / VTT / ASS / LRC',
    loadSample: '加载脏字幕示例',
    clear: '清空',
    copyOut: '复制结果',
    downloadOut: '下载文件',
    runFix: '一键修复全部问题',
    inputLabel: '源字幕输入（自动识别 SRT / VTT / ASS / LRC / JSON）',
    outputLabel: '处理结果预览',
    score: '健康评分',
    cues: '字幕条数',
    avgCps: '平均语速 CPS',
    overlaps: '时间轴重叠',
    issuesFound: '检出问题',
    noIssues: '非常干净！当前标准下未检出时间轴或阅读体验问题。',
    dragHint: '可直接在手机框内上下拖拽字幕 · 1:1 苹果弹簧物理手势',
    snapSafe: '一键吸合至安全区',
    proTitle: '每周要处理 50+ 条视频？升级 CueLoom Batch Pro 离线批处理包（买断制）',
    proSub: '告别网页逐条拖入：Windows / Mac 本地一键递归清洗整个文件夹字幕、批量双语 ASS 样式、自动生成 FFmpeg 硬字幕压制脚本与质检报告，无月费订阅。',
    proCtaGlobal: '海外买断版 ($19 永久)',
    proCtaCn: '国内买断版 (¥29 永久)',
    proCtaGithub: '免费开源 CLI (GitHub)',
    copied: '已复制到剪贴板',
    downloaded: '文件已本地生成并下载',
    sampleLoaded: '已加载包含重叠、超长行和标签的脏字幕示例',
    fixedMsg: '一键修复完成',
  },
};

const state = {
  lang: localStorage.getItem('cueloom_lang') || (navigator.language?.startsWith('zh') ? 'zh' : 'en'),
  theme: localStorage.getItem('cueloom_theme') || 'dark',
  activeTab: document.body.dataset.defaultTab || 'qc',
  defaultFormat: document.body.dataset.defaultFormat || 'srt',
  defaultPlatform: document.body.dataset.defaultPlatform || 'tiktok',
  defaultPreset: document.body.dataset.defaultPreset || 'netflix',
  defaultRepurpose: document.body.dataset.defaultRepurpose || 'chapters',
  cues: [],
  outputText: '',
  outputExt: 'srt',
  safeMarginPct: 28,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

// Independent X / Y / Width springs for Apple Segmented Control (§3 Decompose 2D springs)
const segX = new FluidSpring(0, { damping: 1.0, response: 0.32 });
const segY = new FluidSpring(0, { damping: 1.0, response: 0.32 });
const segW = new FluidSpring(0, { damping: 1.0, response: 0.32 });
const segH = new FluidSpring(0, { damping: 1.0, response: 0.32 });

// Caption vertical position spring (percentage from bottom, 0..80)
let captionSpring = null;

function syncSegIndicatorDOM() {
  const ind = $('#tabIndicator');
  if (!ind) return;
  ind.style.opacity = '1';
  ind.style.width = `${segW.value}px`;
  ind.style.height = `${segH.value}px`;
  ind.style.transform = `translate3d(${segX.value}px, ${segY.value}px, 0)`;
}
segX.onUpdate = syncSegIndicatorDOM;
segY.onUpdate = syncSegIndicatorDOM;
segW.onUpdate = syncSegIndicatorDOM;
segH.onUpdate = syncSegIndicatorDOM;

function moveSegIndicator(targetBtn, immediate = false) {
  if (!targetBtn) return;
  const x = targetBtn.offsetLeft;
  const y = targetBtn.offsetTop;
  const w = targetBtn.offsetWidth;
  const h = targetBtn.offsetHeight;
  if (immediate || !w) {
    segX.setImmediate(x);
    segY.setImmediate(y);
    segW.setImmediate(w);
    segH.setImmediate(h);
  } else {
    segX.animateTo(x);
    segY.animateTo(y);
    segW.animateTo(w);
    segH.animateTo(h);
  }
}

function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function applyTheme() {
  document.documentElement.setAttribute('data-theme', state.theme);
  const btn = $('#themeToggle');
  if (btn) btn.textContent = state.theme === 'dark' ? '☀ Light' : '☾ Dark';
}

function applyLang() {
  const dict = I18N[state.lang] || I18N.en;
  document.documentElement.lang = state.lang === 'zh' ? 'zh-CN' : 'en';
  $$('[data-i18n]').forEach((el) => {
    const k = el.dataset.i18n;
    if (dict[k]) el.textContent = dict[k];
  });
  const btn = $('#langToggle');
  if (btn) btn.textContent = state.lang === 'zh' ? 'EN' : '中文';
  requestAnimationFrame(() => moveSegIndicator($('.tab-btn.active'), true));
}

function setActiveTab(tabId, immediate = false) {
  state.activeTab = tabId;
  let activeBtn = null;
  $$('.tab-btn').forEach((b) => {
    const isAct = b.dataset.tab === tabId;
    b.classList.toggle('active', isAct);
    if (isAct) activeBtn = b;
  });
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.dataset.panel === tabId));
  moveSegIndicator(activeBtn, immediate);
  if (tabId === 'safe') updateSafeZone(true);
  if (tabId === 'repurpose') runRepurpose();
  if (tabId === 'convert') runConvert();
}

function parseMainInput() {
  const raw = $('#mainInput')?.value || '';
  const parsed = parseSubtitles(raw, 'auto');
  state.cues = parsed.cues;
  const fmtBadge = $('#detectedFmt');
  if (fmtBadge) fmtBadge.textContent = raw.trim() ? `${parsed.format.toUpperCase()} · ${parsed.cues.length} cues` : 'Ready';
  runAudit();
  if (state.activeTab === 'safe') updateSafeZone(false);
  if (state.activeTab === 'repurpose') runRepurpose();
  if (state.activeTab === 'convert') runConvert();
}

function setOutput(text, ext = 'srt') {
  state.outputText = text;
  state.outputExt = ext;
  const out = $('#mainOutput');
  if (out) out.value = text;
  const badge = $('#outputFmtBadge');
  if (badge) badge.textContent = `.${ext.toUpperCase()} · ${text.length} chars`;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

function runAudit() {
  const presetId = $('#qcPreset')?.value || 'netflix';
  const report = auditCues(state.cues, presetId);
  const scoreEl = $('#mScore');
  if (scoreEl) {
    scoreEl.textContent = `${report.score}/100`;
    scoreEl.className = `metric-val ${report.score >= 85 ? 'good' : report.score >= 60 ? 'warn' : 'bad'}`;
  }
  $('#mCues').textContent = String(report.cueCount);
  $('#mCps').textContent = `${report.avgCps}`;
  $('#mOverlaps').textContent = String(report.counts.overlap);
  $('#mIssues').textContent = String(report.issues.length);

  const box = $('#issuesBox');
  if (!box) return;
  if (!report.issues.length) {
    box.innerHTML = `<div style="color:var(--green);font-weight:600;">✓ ${I18N[state.lang].noIssues}</div>`;
    return;
  }
  box.innerHTML = report.issues
    .slice(0, 60)
    .map(
      (it) =>
        `<div class="issue-row"><span class="sev-tag sev-${it.severity}">${it.severity}</span><strong>#${it.index}</strong><span>${escapeHtml(it.detail)}</span></div>`
    )
    .join('');
}

function serializeByFormat(cues, fmt) {
  switch (fmt) {
    case 'vtt': return toVTT(cues);
    case 'ass': return toASS(cues);
    case 'lrc': return toLRC(cues);
    case 'csv': return toCSV(cues);
    case 'json': return toJSON(cues);
    case 'txt': return toCleanTranscript(cues, { paragraphGapSec: 2.5, includeTimestamps: false });
    default: return toSRT(cues);
  }
}

function runAutoFix() {
  if (!state.cues.length) return showToast('Please paste or load subtitles first.');
  const preset = $('#qcPreset')?.value || 'netflix';
  const fixed = fixCues(state.cues, {
    preset,
    stripHtml: $('#optStripHtml')?.checked,
    stripSdh: $('#optStripSdh')?.checked,
    stripFillers: $('#optStripFillers')?.checked,
    fixOverlaps: $('#optFixOverlaps')?.checked,
    clampDuration: $('#optClampDur')?.checked,
    smartWrap: $('#optSmartWrap')?.checked,
  });
  const outFmt = $('#qcOutFmt')?.value || 'srt';
  setOutput(serializeByFormat(fixed, outFmt), outFmt);
  const after = auditCues(fixed, preset);
  showToast(`${I18N[state.lang].fixedMsg} · Score ${after.score}/100`);
}

function applySafeCaptionTransform(marginPct) {
  const frame = $('#phoneFrame');
  const preview = $('#szCaptionPreview');
  if (!frame || !preview) return;
  const h = frame.clientHeight || 519;
  const yPx = (marginPct / 100) * h;
  preview.style.transform = `translate3d(-50%, ${-yPx}px, 0)`;
}

function updateSafeZone(animatePosition = false) {
  const platform = $('#szPlatform')?.value || 'tiktok';
  const zone = SAFE_ZONES[platform] || SAFE_ZONES.tiktok;
  const marginVPct = Number($('#szMarginV')?.value ?? zone.recommendedMarginVPct);
  const fontSize = Number($('#szFontSize')?.value ?? 54);
  const maxWidthPct = Number($('#szMaxWidth')?.value ?? 64);

  state.safeMarginPct = marginVPct;
  $('#szMarginVVal').textContent = `${Math.round(marginVPct)}% (${Math.round((marginVPct / 100) * 1920)}px)`;
  $('#szFontSizeVal').textContent = `${fontSize}px`;
  $('#szMaxWidthVal').textContent = `${maxWidthPct}%`;

  const topOverlay = $('#szTopZone');
  const botOverlay = $('#szBottomZone');
  const rightOverlay = $('#szRightZone');
  if (topOverlay) topOverlay.style.height = `${zone.topPct}%`;
  if (botOverlay) botOverlay.style.height = `${zone.bottomPct}%`;
  if (rightOverlay) {
    rightOverlay.style.width = `${zone.rightPct}%`;
    rightOverlay.style.top = `${zone.rightTopPct}%`;
    rightOverlay.style.bottom = `${zone.bottomPct}%`;
  }

  const defaultSafePreview = 'Keep captions inside the 9:16 safe zone\n不遮挡点赞按钮和底部文案';
  const rawFirst = state.cues[0]?.text || '';
  const sampleText =
    $('#szSampleText')?.value?.trim() ||
    (rawFirst && rawFirst.length <= 72 ? rawFirst : defaultSafePreview);
  const lines = sampleText.split('\n').filter(Boolean);

  const preview = $('#szCaptionPreview');
  if (preview) {
    preview.style.maxWidth = `${maxWidthPct}%`;
    const scaledFont = Math.max(10, Math.round((fontSize / 1080) * 292));
    preview.style.fontSize = `${scaledFont}px`;
    if (lines.length >= 2) {
      preview.innerHTML = `${escapeHtml(lines[0])}<span class="sub-line">${escapeHtml(lines.slice(1).join(' '))}</span>`;
    } else {
      preview.textContent = lines[0] || '';
    }
    if (captionSpring) {
      if (animatePosition) {
        captionSpring.animateTo(marginVPct, { damping: 1.0, response: 0.36 });
      } else {
        captionSpring.setImmediate(marginVPct);
      }
    } else {
      applySafeCaptionTransform(marginVPct);
    }
  }

  const ev = evaluateSafeZone(platform, Math.round(marginVPct), fontSize, Math.max(1, lines.length), maxWidthPct);
  const statusBox = $('#szStatusBox');
  if (statusBox) {
    statusBox.className = `sz-status-box sz-status-${ev.status}`;
    if (ev.status === 'safe') {
      statusBox.innerHTML = `<strong>✓ SAFE ZONE CLEAR (${zone.name})</strong> — Export MarginV = <code>${ev.marginVPx1920}px</code> (1080×1920). Zero UI overlap.`;
    } else {
      statusBox.innerHTML = `<strong>${ev.status === 'danger' ? '✕ OVERLAP DETECTED' : '⚠ CAUTION'} (${zone.name})</strong><br>${ev.warnings.map(escapeHtml).join('<br>')}<br>Recommended bottom margin: <strong>${ev.recommendedMarginVPct}%</strong>.`;
    }
  }
}

/**
 * §2 Direct Manipulation + §3 Interruptible Spring + §5 Velocity Handoff + §9 Rubber-Banding
 * Users can grab the caption directly inside the 9:16 phone frame and drag or flick it.
 */
function initSafeZoneDirectManipulation() {
  const frame = $('#phoneFrame');
  const caption = $('#szCaptionPreview');
  if (!frame || !caption) return;

  captionSpring = new FluidSpring(Number($('#szMarginV')?.value ?? 28), {
    damping: 1.0,
    response: 0.36,
    onUpdate: (val) => {
      applySafeCaptionTransform(val);
      const clamped = Math.max(5, Math.min(65, Math.round(val)));
      if ($('#szMarginV') && Number($('#szMarginV').value) !== clamped) {
        $('#szMarginV').value = String(clamped);
        $('#szMarginVVal').textContent = `${clamped}% (${Math.round((clamped / 100) * 1920)}px)`;
        // Live continuous feedback while animating
        const platform = $('#szPlatform')?.value || 'tiktok';
        const zone = SAFE_ZONES[platform] || SAFE_ZONES.tiktok;
        const ev = evaluateSafeZone(platform, clamped, Number($('#szFontSize')?.value ?? 54), 2, Number($('#szMaxWidth')?.value ?? 64));
        const statusBox = $('#szStatusBox');
        if (statusBox) {
          statusBox.className = `sz-status-box sz-status-${ev.status}`;
          statusBox.innerHTML = ev.status === 'safe'
            ? `<strong>✓ SAFE ZONE CLEAR (${zone.name})</strong> — Export MarginV = <code>${ev.marginVPx1920}px</code> (1080×1920). Zero UI overlap.`
            : `<strong>${ev.status === 'danger' ? '✕ OVERLAP DETECTED' : '⚠ CAUTION'} (${zone.name})</strong><br>${ev.warnings.map(escapeHtml).join('<br>')}<br>Recommended bottom margin: <strong>${ev.recommendedMarginVPct}%</strong>.`;
        }
      }
    },
  });

  let dragging = false;
  let startClientY = 0;
  let startValPct = 28;
  const history = [];

  caption.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    caption.setPointerCapture(e.pointerId);
    // §3 Interruptibility: stop spring mid-flight and start from live presentation value
    captionSpring.stop();
    dragging = true;
    startClientY = e.clientY;
    startValPct = captionSpring.value;
    history.length = 0;
    history.push({ y: e.clientY, t: performance.now() });
    caption.classList.add('dragging');
  });

  caption.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const h = frame.clientHeight || 519;
    const deltaPct = ((startClientY - e.clientY) / h) * 100;
    let nextPct = startValPct + deltaPct;

    // §9 Rubber-banding past min (5%) or max (65%) bounds
    if (nextPct < 5) {
      nextPct = 5 - rubberband(5 - nextPct, 35, 0.55);
    } else if (nextPct > 65) {
      nextPct = 65 + rubberband(nextPct - 65, 35, 0.55);
    }

    captionSpring.value = nextPct;
    captionSpring.onUpdate(nextPct);

    const now = performance.now();
    history.push({ y: e.clientY, t: now });
    while (history.length > 6) history.shift();
  });

  function finishDrag(e) {
    if (!dragging) return;
    dragging = false;
    caption.classList.remove('dragging');
    try { caption.releasePointerCapture(e.pointerId); } catch (_) {}

    // §5 Velocity Handoff + §6 Momentum Projection
    const h = frame.clientHeight || 519;
    let velPctPerSec = 0;
    if (history.length >= 2) {
      const first = history[0];
      const last = history[history.length - 1];
      const dtSec = Math.max(0.01, (last.t - first.t) / 1000);
      velPctPerSec = (((first.y - last.y) / h) * 100) / dtSec;
    }

    const projected = captionSpring.value + projectMomentum(velPctPerSec, 0.96);
    const target = Math.max(5, Math.min(65, Math.round(projected)));
    // §4 Add slight bounce (damping 0.82) only because release carried momentum
    const isFlick = Math.abs(velPctPerSec) > 12 || captionSpring.value < 5 || captionSpring.value > 65;
    captionSpring.animateTo(target, {
      velocity: velPctPerSec,
      damping: isFlick ? 0.82 : 1.0,
      response: 0.36,
    });
  }

  caption.addEventListener('pointerup', finishDrag);
  caption.addEventListener('pointercancel', finishDrag);
}

function exportSafeZoneAss() {
  const cues = state.cues.length
    ? state.cues
    : [{ index: 1, startMs: 0, endMs: 4000, text: $('#szSampleText')?.value?.trim() || 'Sample safe-zone caption' }];
  const marginVPct = Number($('#szMarginV')?.value ?? 28);
  const fontSize = Number($('#szFontSize')?.value ?? 54);
  const maxWidthPct = Number($('#szMaxWidth')?.value ?? 64);
  const marginH = Math.round(((100 - maxWidthPct) / 200) * 1080);
  const ass = toASS(cues, {
    playResX: 1080,
    playResY: 1920,
    fontSize,
    marginV: Math.round((marginVPct / 100) * 1920),
    marginH,
    bilingualHighlight: true,
  });
  setOutput(ass, 'ass');
  triggerDownload(ass, 'cueloom-safezone-9x16.ass');
}

function runBilingualMerge() {
  const pCues = state.cues;
  const sCues = parseSubtitles($('#secondaryInput')?.value || '', 'auto').cues;
  if (!pCues.length || !sCues.length) return showToast('Provide both primary and secondary tracks.');
  const merged = mergeBilingual(pCues, sCues, {
    toleranceMs: Number($('#biTolerance')?.value ?? 450),
    order: $('#biOrder')?.value || 'primary-top',
    unmatchedMode: $('#biUnmatched')?.value || 'keep',
  });
  const fmt = $('#biOutFmt')?.value || 'srt';
  const out = fmt === 'ass' ? toASS(merged, { bilingualHighlight: true, playResX: 1920, playResY: 1080, fontSize: 52, marginV: 60 }) : toSRT(merged);
  setOutput(out, fmt);
  showToast(`Merged ${merged.length} bilingual cues`);
}

function runBilingualSplit() {
  if (!state.cues.length) return showToast('Load a bilingual file into Source Subtitles first.');
  const { primary, secondary } = splitBilingual(state.cues);
  setOutput(toSRT(primary), 'srt');
  if ($('#secondaryInput')) $('#secondaryInput').value = toSRT(secondary);
  showToast(`Split into Track A (${primary.length}) & Track B (${secondary.length})`);
}

function runShift() {
  if (!state.cues.length) return showToast('Load subtitles first.');
  const ms = Number($('#shiftMs')?.value ?? 0);
  setOutput(toSRT(shiftCues(state.cues, ms)), 'srt');
  showToast(`Shifted all cues by ${ms}ms`);
}

function runStretch() {
  if (!state.cues.length) return showToast('Load subtitles first.');
  const f1 = parseTimestampToMs($('#stFrom1')?.value);
  const t1 = parseTimestampToMs($('#stTo1')?.value);
  const f2 = parseTimestampToMs($('#stFrom2')?.value);
  const t2 = parseTimestampToMs($('#stTo2')?.value);
  if ([f1, t1, f2, t2].some((v) => v === null)) return showToast('Enter valid timestamps like 00:00:01,000');
  setOutput(toSRT(stretchCues(state.cues, f1, t1, f2, t2)), 'srt');
  showToast('2-Point linear stretch applied');
}

function runFpsConvert() {
  if (!state.cues.length) return showToast('Load subtitles first.');
  const fromFps = Number($('#fpsFrom')?.value);
  const toFps = Number($('#fpsTo')?.value);
  setOutput(toSRT(convertFps(state.cues, fromFps, toFps)), 'srt');
  showToast(`Converted ${fromFps} → ${toFps} fps`);
}

function runRepurpose() {
  if (!state.cues.length) return;
  const mode = $('#repMode')?.value || state.defaultRepurpose || 'chapters';
  const gapSec = Number($('#repGapSec')?.value ?? 3.5);
  if (mode === 'chapters') {
    setOutput(toYouTubeChapters(state.cues, { minGapSec: gapSec, minChapterSec: 10 }), 'txt');
  } else if (mode === 'transcript') {
    setOutput(toCleanTranscript(state.cues, { paragraphGapSec: gapSec, includeTimestamps: $('#repTimestamps')?.checked }), 'txt');
  } else if (mode === 'markdown') {
    setOutput(toMarkdownNotes(state.cues, { paragraphGapSec: gapSec }), 'md');
  } else if (mode === 'csv') {
    setOutput(toCSV(state.cues), 'csv');
  }
}

function runConvert() {
  if (!state.cues.length) return;
  const target = $('#convTarget')?.value || state.defaultFormat || 'vtt';
  setOutput(serializeByFormat(state.cues, target), target);
}

function triggerDownload(content, filename) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(I18N[state.lang].downloaded);
}

function init() {
  applyTheme();
  applyLang();

  if ($('#qcPreset') && PRESETS[state.defaultPreset]) $('#qcPreset').value = state.defaultPreset;
  if ($('#szPlatform') && SAFE_ZONES[state.defaultPlatform]) {
    $('#szPlatform').value = state.defaultPlatform;
    $('#szMarginV').value = String(SAFE_ZONES[state.defaultPlatform].recommendedMarginVPct);
  }
  if ($('#convTarget')) $('#convTarget').value = state.defaultFormat;
  if ($('#repMode')) $('#repMode').value = state.defaultRepurpose;

  if ($('#mainInput') && !$('#mainInput').value.trim()) {
    $('#mainInput').value = SAMPLE_SRT;
    if ($('#secondaryInput')) $('#secondaryInput').value = SAMPLE_SRT_ZH;
  }

  initSafeZoneDirectManipulation();

  $('#themeToggle')?.addEventListener('click', () => {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    localStorage.setItem('cueloom_theme', state.theme);
    applyTheme();
  });
  $('#langToggle')?.addEventListener('click', () => {
    state.lang = state.lang === 'zh' ? 'en' : 'zh';
    localStorage.setItem('cueloom_lang', state.lang);
    applyLang();
    runAudit();
  });

  // §1 Respond immediately on pointerdown for segmented tabs
  $$('.tab-btn').forEach((btn) => {
    btn.addEventListener('pointerdown', () => setActiveTab(btn.dataset.tab, false));
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab, false));
  });
  window.addEventListener('resize', () => moveSegIndicator($('.tab-btn.active'), true));

  $('#fileInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    $('#mainInput').value = await f.text();
    parseMainInput();
    showToast(`Loaded ${f.name}`);
  });
  $('#secondaryFileInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    $('#secondaryInput').value = await f.text();
    showToast(`Loaded ${f.name}`);
  });

  $('#btnSample')?.addEventListener('click', () => {
    $('#mainInput').value = SAMPLE_SRT;
    if ($('#secondaryInput')) $('#secondaryInput').value = SAMPLE_SRT_ZH;
    parseMainInput();
    showToast(I18N[state.lang].sampleLoaded);
  });
  $('#btnClear')?.addEventListener('click', () => {
    $('#mainInput').value = '';
    setOutput('', 'srt');
    parseMainInput();
  });
  $('#btnCopy')?.addEventListener('click', async () => {
    const val = $('#mainOutput')?.value || '';
    if (!val) return;
    await navigator.clipboard.writeText(val);
    showToast(I18N[state.lang].copied);
  });
  $('#btnDownload')?.addEventListener('click', () => {
    const val = $('#mainOutput')?.value || '';
    if (!val) return showToast('Nothing to download yet.');
    triggerDownload(val, `cueloom-output.${state.outputExt || 'srt'}`);
  });

  $('#mainInput')?.addEventListener('input', parseMainInput);
  $('#qcPreset')?.addEventListener('change', runAudit);
  $('#btnRunFix')?.addEventListener('click', runAutoFix);

  ['#szMarginV', '#szFontSize', '#szMaxWidth', '#szSampleText'].forEach((id) => {
    $(id)?.addEventListener('input', () => updateSafeZone(false));
  });
  $('#szPlatform')?.addEventListener('change', () => {
    const p = SAFE_ZONES[$('#szPlatform').value];
    if (p) {
      $('#szMarginV').value = String(p.recommendedMarginVPct);
      updateSafeZone(true);
    }
  });
  $('#btnSnapSafe')?.addEventListener('click', () => {
    const p = SAFE_ZONES[$('#szPlatform')?.value || 'tiktok'];
    if (p) {
      $('#szMarginV').value = String(p.recommendedMarginVPct);
      $('#szMaxWidth').value = '64';
      updateSafeZone(true);
      showToast(`Snapped to ${p.name} safe zone (${p.recommendedMarginVPct}%)`);
    }
  });
  $('#btnExportAss')?.addEventListener('click', exportSafeZoneAss);

  $('#btnBiMerge')?.addEventListener('click', runBilingualMerge);
  $('#btnBiSplit')?.addEventListener('click', runBilingualSplit);
  $('#btnShift')?.addEventListener('click', runShift);
  $('#btnStretch')?.addEventListener('click', runStretch);
  $('#btnFps')?.addEventListener('click', runFpsConvert);
  $('#btnFillAnchors')?.addEventListener('click', () => {
    if (!state.cues.length) return;
    const first = state.cues[0];
    const last = state.cues[state.cues.length - 1];
    $('#stFrom1').value = formatMsToSrt(first.startMs);
    $('#stTo1').value = formatMsToSrt(first.startMs);
    $('#stFrom2').value = formatMsToSrt(last.startMs);
    $('#stTo2').value = formatMsToSrt(last.startMs + 2000);
    showToast('Filled first & last cue timestamps');
  });

  ['#repMode', '#repGapSec', '#repTimestamps'].forEach((id) => $(id)?.addEventListener('change', runRepurpose));
  $('#btnRunRepurpose')?.addEventListener('click', runRepurpose);
  $('#convTarget')?.addEventListener('change', runConvert);
  $('#btnRunConvert')?.addEventListener('click', runConvert);

  parseMainInput();
  setActiveTab(state.activeTab, true);
  requestAnimationFrame(() => moveSegIndicator($('.tab-btn.active'), true));
  if (state.activeTab === 'qc') runAutoFix();
}

document.addEventListener('DOMContentLoaded', init);
