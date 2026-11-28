import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { Actor, P, SMOOTH, groundY, solve, STAND } from "../../stickman/stick";
import { Burst, COL, Caption, Cursor, Dust, FONT, Slam } from "../../stickman/fx";
import { Stage, fall } from "../../stickman/common";
import type { Timeline } from "./timeline";
import { beat } from "./cues";
import type { SfxCue } from "./sfx";

export const S01_SFX: SfxCue[] = [
  [20, "scribble", 0.5],
  [90, "missile", 0.4],
  [104, "impact", 1],
  [112, "thud", 0.6],
  [120, "slam", 0.8],
];

export const S01Example: React.FC<{ from: number; dur: number; timeline: Timeline }> = ({ from, timeline }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const cxCenter = width / 2;
  const ground = height - 218;
  const S = width < height ? 1.05 : 1.2;
  const GY = groundY(S, ground);
  const draw = interpolate(f, [20, 70], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const j = solve({ ...STAND, x: cxCenter, y: GY }, S, 1);
  const cx = interpolate(f, [0, 20, 45, 70, 90], [width - 170, j.headC[0], j.hip[0], j.rFoot[0], width - 100], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SMOOTH,
  });
  const cy = interpolate(f, [0, 20, 45, 70, 90], [height - 30, j.headC[1] - 30, j.hip[1], j.rFoot[1], 120], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: SMOOTH,
  });
  const titleY = fall(f, 92, -300, ground - 152, 12);
  const caption = timeline.cues.length > 1 ? Math.max(125, beat(timeline, from, 1)) : 130;

  return (
    <Stage
      hits={[104]}
      power={26}
      svg={
        <>
          {f >= 92 && (
            <text x={cxCenter} y={titleY} textAnchor="middle" fontFamily={FONT.comic} fontSize={width < height ? 160 : 220} fill={COL.ink}>
              STICKMAN
            </text>
          )}
          <Burst x={cxCenter} y={ground - 210} at={104} f={f} size={260} />
          <Dust x={cxCenter} y={ground} at={104} f={f} spread={300} />
          <Actor
            f={f}
            color={COL.orange}
            scale={S}
            draw={draw}
            base={{ x: cxCenter, y: GY }}
            keys={[
              { f: 70, p: {} },
              { f: 80, p: { head: -15 } },
              { f: 88, p: { ...P.shock } },
              { f: 92, p: { ...P.crouch, y: GY + 30 } },
              { f: 104, p: { x: cxCenter + 260, y: GY - 200, rot: -200, la1: -60, ra1: 60, ll1: -40, ll2: 120, rl1: 30, rl2: 120 }, e: SMOOTH },
              { f: 114, p: { ...P.crouch, x: cxCenter + 380, y: GY + 30, rot: -360 }, e: SMOOTH },
              { f: 126, p: { y: GY, rot: -360, ll1: -12, ll2: 4, rl1: 12, rl2: -4, lean: 0, la1: -18, la2: 8, ra1: 18, ra2: -8 } },
              { f: 140, p: { ...P.pointL } },
            ]}
            facing={(t) => (t < 114 ? 1 : -1)}
          />
          {f < 90 && <Cursor x={cx} y={cy} pressed={f > 20 && f < 70} />}
        </>
      }
      html={
        <>
          <Slam f={f} at={120} x={cxCenter} y={height * 0.28} size={width < height ? 44 : 60} font={FONT.title} weight={900} spacing={6}>
            SNAPPY CARTOON EXPLAINERS
          </Slam>
          <Caption f={f} at={caption} y={height * 0.38} size={width < height ? 24 : 30} bg={COL.orange}>
            {timeline.cues[1]?.text ? timeline.cues[1].text.slice(0, 56) : "Anchored to narration cues"}
          </Caption>
        </>
      }
    />
  );
};
