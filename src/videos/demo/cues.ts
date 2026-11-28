import type { Timeline } from "./timeline";

export const cueStart = (tl: Timeline, i: number) =>
  tl.cues[Math.min(i, Math.max(0, tl.cues.length - 1))]?.startFrame ?? 0;

export const cueEnd = (tl: Timeline, i: number) =>
  tl.cues[Math.min(i, Math.max(0, tl.cues.length - 1))]?.endFrame ?? 0;

export const beat = (tl: Timeline, from: number, i: number, frac = 0) => {
  const a = cueStart(tl, i);
  return Math.round(a + (cueEnd(tl, i) - a) * frac) - from;
};

export const cueLen = (tl: Timeline, i: number) => cueEnd(tl, i) - cueStart(tl, i);
