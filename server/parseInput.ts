export type TimelineCue = {
  i: number;
  start: number;
  end: number;
  startFrame: number;
  endFrame: number;
  words: number;
  text: string;
};

export type TimelineChapter = {
  title: string;
  startFrame: number;
  endFrame: number;
};

export type Timeline = {
  fps: number;
  durationInFrames: number;
  seconds: number;
  cues: TimelineCue[];
  chapters: TimelineChapter[];
};

type RawCue = { start: number; end: number; text: string };
type RawChapter = { title: string; start: number; end: number };

export function parseTime(s: string): number {
  const clean = s.trim().replace(",", ".");
  const parts = clean.split(":");
  let sec = parseFloat(parts[parts.length - 1]) || 0;
  if (parts.length >= 2) {
    sec += (parseInt(parts[parts.length - 2], 10) || 0) * 60;
  }
  if (parts.length >= 3) {
    sec += (parseInt(parts[parts.length - 3], 10) || 0) * 3600;
  }
  return sec;
}

export function parseSrt(text: string): RawCue[] {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];
  const cues: RawCue[] = [];
  for (const block of normalized.split(/\n\s*\n/)) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    const idx = lines.findIndex((l) => l.includes("-->"));
    if (idx < 0) continue;
    const [a, b] = lines[idx].split("-->");
    let body = lines.slice(idx + 1).join(" ");
    body = body.replace(/<[^>]+>|\{\\[^}]+\}/g, "").trim();
    if (body) {
      cues.push({
        start: parseTime(a),
        end: parseTime(b.trim().split(/\s+/)[0]),
        text: body,
      });
    }
  }
  cues.sort((x, y) => x.start - y.start);
  return cues;
}

export function splitSentences(par: string): string[] {
  const parts = par.trim().split(/(?<=[.!?…])\s+/);
  const out: string[] = [];
  for (const p of parts) {
    let words = p.split(/\s+/).filter(Boolean);
    while (words.length > 16) {
      const txt = words.join(" ");
      const cands: number[] = [];
      const re = /[,;:—–]\s/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(txt)) !== null) {
        cands.push(m.index + m[0].length);
      }
      if (cands.length === 0) break;
      const mid = txt.length / 2;
      let cut = cands[0];
      let bestDist = Math.abs(cut - mid);
      for (const c of cands) {
        const d = Math.abs(c - mid);
        if (d < bestDist) {
          bestDist = d;
          cut = c;
        }
      }
      out.push(txt.slice(0, cut).trim());
      words = txt.slice(cut).split(/\s+/).filter(Boolean);
    }
    if (words.length > 0) {
      out.push(words.join(" "));
    }
  }
  const merged: string[] = [];
  for (const s of out) {
    if (merged.length > 0 && merged[merged.length - 1].split(/\s+/).length < 3) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${s}`;
    } else {
      merged.push(s);
    }
  }
  return merged;
}

function emitParagraph(par: string, startT: number, cues: RawCue[], wps: number, gap: number): number {
  let t = startT;
  for (const s of splitSentences(par)) {
    const n = s.split(/\s+/).filter(Boolean).length;
    const d = Math.max(1.2, n / wps);
    cues.push({
      start: Math.round(t * 1000) / 1000,
      end: Math.round((t + d) * 1000) / 1000,
      text: s,
    });
    t += d + gap;
  }
  return t;
}

export function scriptToCues(
  text: string,
  wps: number,
  lead: number,
  gap: number,
  parPause: number,
  chapterLen: number,
): { cues: RawCue[]; chapters: RawChapter[] } {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  let t = lead;
  const cues: RawCue[] = [];
  const chapters: RawChapter[] = [];
  const paragraphs = normalized.split(/\n\s*\n/);
  for (const par of paragraphs) {
    const lines = par.split("\n").map((l) => l.trim()).filter(Boolean);
    let body: string[] = [];
    for (const l of lines) {
      if (l.startsWith("#")) {
        if (body.length > 0) {
          t = emitParagraph(body.join(" "), t, cues, wps, gap);
          body = [];
        }
        chapters.push({
          title: l.replace(/^#+/, "").trim(),
          start: t,
          end: t + chapterLen,
        });
        t += chapterLen;
      } else {
        body.push(l.replace(/^[-*>]\s+/, ""));
      }
    }
    if (body.length > 0) {
      t = emitParagraph(body.join(" "), t, cues, wps, gap);
      t += parPause;
    }
  }
  return { cues, chapters };
}

export function fmtSrtTime(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const rem = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(rem).padStart(3, "0")}`;
}

export function buildTimeline(cues: RawCue[], chapters: RawChapter[], fps: number, tail: number): Timeline {
  const end = Math.max(...cues.map((c) => c.end), ...chapters.map((c) => c.end), 0);
  const dur = Math.ceil((end + tail) * fps);
  return {
    fps,
    durationInFrames: Math.max(fps * 2, dur),
    seconds: Math.round((Math.max(fps * 2, dur) / fps) * 100) / 100,
    cues: cues.map((c, i) => ({
      i,
      start: c.start,
      end: c.end,
      startFrame: Math.round(c.start * fps),
      endFrame: Math.round(c.end * fps),
      words: c.text.split(/\s+/).filter(Boolean).length,
      text: c.text,
    })),
    chapters: chapters.map((c) => ({
      title: c.title,
      startFrame: Math.round(c.start * fps),
      endFrame: Math.round(c.end * fps),
    })),
  };
}

export function formatVoiceoverSrt(cues: { i: number; start: number; end: number; text: string }[]): string {
  return cues.map((c) => `${c.i + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}\n`).join("\n");
}

export const TS_HEADER = `// Generated by stickman-video: re-run parser instead of editing by hand.
// Frames are global composition frames; scenes receive their own \`from\` to make them local.
export type TimelineCue = {
  i: number;
  start: number;
  end: number;
  startFrame: number;
  endFrame: number;
  words: number;
  text: string;
};
export type TimelineChapter = { title: string; startFrame: number; endFrame: number };
export type Timeline = {
  fps: number;
  durationInFrames: number;
  seconds: number;
  cues: TimelineCue[];
  chapters: TimelineChapter[];
};

export const TIMELINE: Timeline = `;

export function formatTimelineTs(tl: Timeline): string {
  return `${TS_HEADER}${JSON.stringify(tl, null, 2)};\n`;
}

export type ParseInputParams = {
  mode: "script" | "srt" | "text";
  content: string;
  fps?: number;
  wps?: number;
  maxWps?: number;
  lead?: number;
  gap?: number;
  pause?: number;
  chapter?: number;
  tail?: number;
};

export function parseInputContent(params: ParseInputParams) {
  const fps = Math.max(12, Math.min(60, Number(params.fps ?? 30)));
  const wps = Math.max(1.0, Math.min(6.0, Number(params.wps ?? 2.6)));
  const maxWps = Number(params.maxWps ?? 3.3);
  const lead = Number(params.lead ?? 1.0);
  const gap = Number(params.gap ?? 0.25);
  const pause = Number(params.pause ?? 0.6);
  const chapter = Number(params.chapter ?? 2.2);
  const tail = Number(params.tail ?? 2.0);

  let cues: RawCue[] = [];
  let chapters: RawChapter[] = [];

  if (params.mode === "srt") {
    cues = parseSrt(params.content);
  } else {
    const res = scriptToCues(params.content, wps, lead, gap, pause, chapter);
    cues = res.cues;
    chapters = res.chapters;
  }

  if (cues.length === 0) {
    throw new Error("No cues found in the input.");
  }

  const timeline = buildTimeline(cues, chapters, fps, tail);
  const voiceoverSrt = formatVoiceoverSrt(timeline.cues);
  const timelineTs = formatTimelineTs(timeline);

  const tooFast = timeline.cues
    .map((c) => ({
      wps: Math.round((c.words / Math.max(0.01, c.end - c.start)) * 10) / 10,
      cue: c.i,
      text: c.text,
    }))
    .filter((x) => x.wps > maxWps)
    .sort((a, b) => b.wps - a.wps)
    .slice(0, 20);

  const totalWords = timeline.cues.reduce((acc, c) => acc + c.words, 0);
  const mins = Math.floor(timeline.seconds / 60);
  const secs = timeline.seconds % 60;

  return {
    timeline,
    voiceoverSrt,
    timelineTs,
    report: {
      mode: params.mode,
      cues: timeline.cues.length,
      chapters: timeline.chapters.length,
      words: totalWords,
      duration: `${mins}:${secs.toFixed(1).padStart(4, "0")}`,
      durationInFrames: timeline.durationInFrames,
      too_fast: tooFast,
    },
  };
}

// ---------- Voiceover SRT alignment (ported from align_voice.py --srt) ----------

function normChars(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ");
}

function srtToWords(srtText: string): Array<[string, number, number]> {
  const cues = parseSrt(srtText);
  const out: Array<[string, number, number]> = [];
  for (const c of cues) {
    const words = c.text.split(/\s+/).filter(Boolean);
    const total = words.reduce((acc, w) => acc + w.length + 1, 0) || 1;
    let pos = 0;
    for (const w of words) {
      const a = c.start + ((c.end - c.start) * pos) / total;
      pos += w.length + 1;
      const b = c.start + ((c.end - c.start) * pos) / total;
      out.push([w, a, b]);
    }
  }
  return out;
}

function buildTranscriptIndex(words: Array<[string, number, number]>): { text: string; times: number[] } {
  const chars: string[] = [];
  const times: number[] = [];
  for (const [w, a, b] of words) {
    const n = normChars(w).trim();
    if (!n) continue;
    for (let k = 0; k < n.length; k++) {
      chars.push(n[k]);
      times.push(a + ((b - a) * (k + 0.5)) / n.length);
    }
    chars.push(" ");
    times.push(b);
  }
  return { text: chars.join(""), times };
}

function buildPlanIndex(cues: TimelineCue[]): { text: string; spans: Array<[number, number]> } {
  const parts: string[] = [];
  const spans: Array<[number, number]> = [];
  let pos = 0;
  for (const c of cues) {
    const n = normChars(c.text).trim();
    spans.push([pos, pos + Math.max(1, n.length)]);
    parts.push(`${n} `);
    pos += n.length + 1;
  }
  return { text: parts.join(""), spans };
}

// Simple Hirschberg / greedy word-anchor alignment mapped to characters
function computeCharMap(plan: string, trans: string): { fmap: (i: number) => number; coverage: number } {
  // Tokenize into words with offsets for fast LCS matching, then map character offsets
  const tokenize = (str: string) => {
    const list: Array<{ w: string; start: number; len: number }> = [];
    const re = /\S+/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(str)) !== null) {
      list.push({ w: m[0], start: m.index, len: m[0].length });
    }
    return list;
  };
  const pw = tokenize(plan);
  const tw = tokenize(trans);

  // DP LCS on words (typical explainers have 50-800 words)
  const n = pw.length;
  const m = tw.length;
  const xs: number[] = [];
  const ys: number[] = [];

  if (n > 0 && m > 0 && n * m <= 2_000_000) {
    const dp = new Uint16Array((n + 1) * (m + 1));
    const cols = m + 1;
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        if (pw[i].w === tw[j].w) {
          dp[i * cols + j] = 1 + dp[(i + 1) * cols + (j + 1)];
        } else {
          const a = dp[(i + 1) * cols + j];
          const b = dp[i * cols + (j + 1)];
          dp[i * cols + j] = a >= b ? a : b;
        }
      }
    }
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (pw[i].w === tw[j].w) {
        const len = Math.min(pw[i].len, tw[j].len);
        for (let k = 0; k < len; k++) {
          xs.push(pw[i].start + k);
          ys.push(tw[j].start + k);
        }
        i++;
        j++;
      } else if (dp[(i + 1) * cols + j] >= dp[i * cols + (j + 1)]) {
        i++;
      } else {
        j++;
      }
    }
  }

  const coverage = xs.length / Math.max(1, plan.replace(/\s+/g, "").length);

  const fmap = (idx: number): number => {
    if (xs.length === 0) {
      return Math.round((idx / Math.max(1, plan.length)) * Math.max(0, trans.length - 1));
    }
    let lo = 0;
    let hi = xs.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] < idx) lo = mid + 1;
      else hi = mid;
    }
    if (lo < xs.length && xs[lo] === idx) return ys[lo];
    if (lo === 0) return ys[0];
    if (lo >= xs.length) return ys[xs.length - 1];
    const x0 = xs[lo - 1];
    const x1 = xs[lo];
    const y0 = ys[lo - 1];
    const y1 = ys[lo];
    return Math.round(y0 + ((y1 - y0) * (idx - x0)) / (x1 - x0));
  };

  return { fmap, coverage };
}

export function alignSrtToTimeline(planTl: Timeline, recordedSrt: string, tail = 2.0, minChapter = 1.2) {
  const words = srtToWords(recordedSrt);
  if (words.length === 0) {
    throw new Error("No words found in the recorded SRT transcript.");
  }
  const fps = planTl.fps;
  const cues = planTl.cues;
  const { text: trans, times } = buildTranscriptIndex(words);
  const { text: plan, spans } = buildPlanIndex(cues);
  const { fmap, coverage } = computeCharMap(plan, trans);

  const newCues: TimelineCue[] = [];
  let prevEnd = 0;
  for (let idx = 0; idx < cues.length; idx++) {
    const c = cues[idx];
    const [s, e] = spans[idx];
    let ts = times[Math.min(times.length - 1, fmap(s))];
    let te = times[Math.min(times.length - 1, fmap(e - 1))];
    ts = Math.max(ts, prevEnd);
    te = Math.max(te, ts + 0.3);
    const start = Math.round(ts * 1000) / 1000;
    const end = Math.round(te * 1000) / 1000;
    newCues.push({
      ...c,
      start,
      end,
      startFrame: Math.round(start * fps),
      endFrame: Math.round(end * fps),
    });
    prevEnd = te;
  }

  const chapters: Array<{ title: string; startFrame: number; endFrame: number; gap: number }> = [];
  for (const ch of planTl.chapters) {
    const before = cues.map((c, k) => (c.endFrame <= ch.startFrame ? k : -1)).filter((k) => k >= 0);
    const after = cues.map((c, k) => (c.startFrame >= ch.endFrame ? k : -1)).filter((k) => k >= 0);
    const gs = before.length > 0 ? newCues[before[before.length - 1]].end : 0;
    const ge = after.length > 0 ? newCues[after[0]].start : gs + (ch.endFrame - ch.startFrame) / fps;
    const endSec = Math.max(ge, gs + 0.5);
    chapters.push({
      title: ch.title,
      startFrame: Math.round(gs * fps),
      endFrame: Math.round(endSec * fps),
      gap: ge - gs,
    });
  }

  const end = Math.max(...newCues.map((c) => c.end), words[words.length - 1][2]);
  const durationInFrames = Math.ceil((end + tail) * fps);
  const timeline: Timeline = {
    fps,
    durationInFrames,
    seconds: Math.round((durationInFrames / fps) * 100) / 100,
    cues: newCues,
    chapters: chapters.map(({ title, startFrame, endFrame }) => ({ title, startFrame, endFrame })),
  };

  const shifts = cues.map((c1, idx) => newCues[idx].start - c1.start);
  const maxShift = shifts.reduce((best, v) => (Math.abs(v) > Math.abs(best) ? v : best), 0);
  const meanShift = shifts.reduce((a, b) => a + b, 0) / Math.max(1, shifts.length);

  return {
    timeline,
    alignedSrt: formatVoiceoverSrt(newCues),
    timelineTs: formatTimelineTs(timeline),
    report: {
      coverage: Math.round(coverage * 1000) / 1000,
      planned_s: planTl.seconds,
      voice_s: timeline.seconds,
      max_shift_s: Math.round(maxShift * 100) / 100,
      mean_shift_s: Math.round(meanShift * 100) / 100,
      short_chapter_gaps: chapters
        .filter((c) => c.gap < minChapter)
        .map((c) => ({ title: c.title, gap_s: Math.round(c.gap * 100) / 100 })),
    },
  };
}
