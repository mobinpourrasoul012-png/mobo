import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { Actor, P, addPose, groundY, idle, walkCycle, type Key } from "../../stickman/stick";
import { Burst, COL, Caption, Cursor, Dust, FONT, Slam, Wipe, ease } from "../../stickman/fx";
import { Card, ChapterCard, Stage, Stamp, WordBlock, fall } from "../../stickman/common";
import { At, Bank, Barrel, Bill, Coin, GoldBar, Shield } from "../../stickman/props";
import type { Timeline, TimelineCue } from "./timeline";
import { S01Example, S01_SFX } from "./S01Example";
import { CARD, type SfxCue } from "./sfx";

export type SceneEntry = {
  id: string;
  label: string;
  from: number;
  dur: number;
  sfx: SfxCue[];
  render: (props: { from: number; dur: number }) => React.ReactNode;
};

const ACCENTS = [COL.orange, COL.blue, COL.green, COL.purple, COL.red];

const PROP_ITEMS = [
  () => <Shield color={COL.blue} />,
  () => <GoldBar label="GOLD" />,
  () => <Bill w={170} sym="$" />,
  () => <Barrel label="FUEL" />,
  () => <Bank label="BANK" w={190} />,
  () => <Coin sym="★" color={COL.gold} r={54} />,
];

const ExplainerBeatScene: React.FC<{
  from: number;
  dur: number;
  cues: TimelineCue[];
  chapterIndex: number;
  chapterTitle: string;
}> = ({ from, dur, cues, chapterIndex, chapterTitle }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const isVertical = width < height;
  const ground = height - 218;
  const S = isVertical ? 1.05 : 1.15;
  const GY = groundY(S, ground);

  const heroX = isVertical ? width * 0.28 : width * 0.25;
  const partnerX = isVertical ? width * 0.72 : width * 0.76;

  // Compute local cue beats
  const localBeats = cues.slice(0, 3).map((c) => Math.max(8, c.startFrame - from));
  const hitFrames = localBeats.map((b) => b + 6);

  const heroKeys: Key[] = [
    { f: 0, p: { x: -120, y: GY, ...P.stand } },
    { f: 22, p: { x: heroX, y: GY, ...P.pointR } },
    ...localBeats.flatMap((b, idx) => [
      { f: Math.max(24, b - 4), p: { ...P.crouch, x: heroX, y: GY + 24 } },
      { f: b + 6, p: { ...P.punchR, x: heroX + 28, y: GY } },
      { f: b + 20, p: idx === localBeats.length - 1 ? { ...P.cheer, x: heroX, y: GY } : { ...P.pointR, x: heroX, y: GY } },
    ]),
  ];

  const partnerKeys: Key[] = [
    { f: 0, p: { x: width + 140, y: GY, ...P.stand } },
    { f: 28, p: { x: partnerX, y: GY, ...P.think } },
    ...localBeats.map((b, idx) => ({
      f: b + 8,
      p: idx % 2 === 0 ? { ...P.shock, x: partnerX, y: GY } : { ...P.cheer, x: partnerX, y: GY },
    })),
  ];

  const PropComp = PROP_ITEMS[chapterIndex % PROP_ITEMS.length];
  const propAt = localBeats[0] ?? 24;
  const propY = fall(f, propAt, -180, ground - 90, 12);

  const firstCueWords = (cues[0]?.text ?? chapterTitle).split(/\s+/).slice(0, 2).join(" ").toUpperCase();
  const accent = ACCENTS[chapterIndex % ACCENTS.length];

  return (
    <Stage
      hits={hitFrames}
      power={18}
      svg={
        <>
          {f >= propAt && (
            <At x={width / 2} y={propY} s={isVertical ? 0.9 : 1.05}>
              <PropComp />
            </At>
          )}
          <At x={width / 2} y={isVertical ? height * 0.52 : height * 0.48} s={ease(f, 8, 22, 0.3, 1)}>
            <WordBlock x={0} y={0} text={firstCueWords || "KEY IDEA"} bg="#fff" color={COL.ink} size={isVertical ? 36 : 44} />
          </At>
          {localBeats.map((b, idx) => (
            <React.Fragment key={idx}>
              <Burst x={heroX + 120} y={GY - 60} at={b + 6} f={f} color={accent} size={150} />
              <Dust x={width / 2} y={ground} at={b + 6} f={f} spread={180} />
            </React.Fragment>
          ))}
          <Actor
            f={f}
            color={COL.orange}
            scale={S}
            label="YOU"
            accessory="cap"
            keys={heroKeys}
            mod={(t, p) =>
              t < 22 ? addPose(p, walkCycle(t, 0.32)) : addPose(p, idle(t, 1))
            }
          />
          <Actor
            f={f}
            color={COL.blue}
            scale={S}
            facing={-1}
            accessory="glasses"
            label={chapterTitle.slice(0, 14).toUpperCase() || "GUIDE"}
            keys={partnerKeys}
            mod={(t, p) =>
              t < 28 ? addPose(p, walkCycle(t, 0.3)) : addPose(p, idle(t, 3))
            }
          />
          {f > dur - 45 && (
            <Cursor
              x={ease(f, dur - 45, dur - 12, width + 80, width - 160)}
              y={ease(f, dur - 45, dur - 12, 120, 220)}
            />
          )}
        </>
      }
      html={
        <>
          <Slam
            f={f}
            at={6}
            x={width / 2}
            y={isVertical ? 110 : 95}
            size={isVertical ? 46 : 56}
            font={FONT.title}
            weight={900}
            color={COL.ink}
          >
            {chapterTitle.toUpperCase()}
          </Slam>
          {cues.slice(0, 3).map((cue, idx) => {
            const at = Math.max(12, cue.startFrame - from);
            const cardW = isVertical ? Math.min(820, width - 120) : 520;
            const x = isVertical ? width / 2 : width / 2 + (idx - (Math.min(3, cues.length) - 1) / 2) * 560;
            const y = isVertical ? 190 + idx * 170 : 175;
            return (
              <Card
                key={cue.i}
                f={f}
                at={at}
                x={x}
                y={y}
                w={cardW}
                n={String(idx + 1)}
                accent={ACCENTS[(chapterIndex + idx) % ACCENTS.length]}
                size={isVertical ? 26 : 28}
              >
                {cue.text}
              </Card>
            );
          })}
          {cues.length > 3 &&
            cues.slice(3).map((cue) => {
              const at = Math.max(12, cue.startFrame - from);
              const out = Math.max(at + 18, cue.endFrame - from);
              return (
                <Caption key={cue.i} f={f} at={at} out={out} x={width / 2} y={height - 275} size={isVertical ? 24 : 30} bg={accent}>
                  {cue.text.length > 64 ? `${cue.text.slice(0, 61)}...` : cue.text}
                </Caption>
              );
            })}
          {localBeats.length > 1 && (
            <Stamp
              f={f}
              at={localBeats[localBeats.length - 1] + 6}
              x={isVertical ? width * 0.72 : width * 0.8}
              y={isVertical ? height * 0.68 : height * 0.54}
              text="LOCKED IN"
              color={COL.green}
              size={isVertical ? 44 : 58}
            />
          )}
          <Wipe f={f} dur={dur} />
        </>
      }
    />
  );
};

export function buildScenesFromTimeline(
  timeline: Timeline,
  mode: "full" | "s01",
  styles?: string[],
): { scenes: SceneEntry[]; musicPlan: string } {
  const totalFrames = Math.max(180, timeline.durationInFrames);
  const fps = timeline.fps || 30;

  if (mode === "s01") {
    const dur = Math.max(180, Math.min(totalFrames, 240));
    return {
      scenes: [
        {
          id: "s01-example",
          label: "S01 Cold Open Example",
          from: 0,
          dur,
          sfx: S01_SFX,
          render: ({ from, dur: d }) => <S01Example from={from} dur={d} timeline={timeline} />,
        },
      ],
      musicPlan: `intro:${(dur / fps).toFixed(1)}`,
    };
  }

  const scenes: SceneEntry[] = [];
  const planParts: string[] = [];
  const chapters = timeline.chapters;
  const styleList = styles && styles.length > 0 ? styles : ["play", "tense", "hope", "mystery", "finale"];

  if (chapters.length === 0) {
    // Single cold open + remaining cues scene
    const firstBreak = timeline.cues.length > 2 ? timeline.cues[2].startFrame : totalFrames;
    const s01Dur = Math.max(150, Math.min(totalFrames, firstBreak));
    scenes.push({
      id: "s01-open",
      label: "Cold Open",
      from: 0,
      dur: s01Dur,
      sfx: S01_SFX,
      render: ({ from, dur }) => <S01Example from={from} dur={dur} timeline={timeline} />,
    });
    planParts.push(`intro:${(s01Dur / fps).toFixed(1)}`);

    if (totalFrames > s01Dur + 15) {
      const remCues = timeline.cues.filter((c) => c.startFrame >= s01Dur);
      const dur = totalFrames - s01Dur;
      const sfx: SfxCue[] = remCues.slice(0, 3).map((c, idx) => [Math.max(8, c.startFrame - s01Dur + 6), idx === 0 ? "impact" : "pop", 0.75]);
      scenes.push({
        id: "s02-explainer",
        label: "Main Explainer",
        from: s01Dur,
        dur,
        sfx,
        render: ({ from, dur: d }) => (
          <ExplainerBeatScene from={from} dur={d} cues={remCues} chapterIndex={0} chapterTitle="Key Points" />
        ),
      });
      planParts.push(`play:${(dur / fps).toFixed(1)}`);
    }
    return { scenes, musicPlan: planParts.join(",") };
  }

  // Multi-chapter structure: Cold open before chapter 0, then ChapterCard + ExplainerBeatScene per chapter
  const firstChapStart = Math.max(150, chapters[0].startFrame);
  scenes.push({
    id: "s01-open",
    label: "Cold Open",
    from: 0,
    dur: firstChapStart,
    sfx: S01_SFX,
    render: ({ from, dur }) => <S01Example from={from} dur={dur} timeline={timeline} />,
  });
  planParts.push(`intro:${(firstChapStart / fps).toFixed(1)}`);

  chapters.forEach((ch, idx) => {
    const cardFrom = Math.max(firstChapStart, ch.startFrame);
    const cardDur = Math.max(36, ch.endFrame - ch.startFrame);
    const nextChapStart = chapters[idx + 1]?.startFrame ?? totalFrames;
    const bodyFrom = Math.min(nextChapStart, cardFrom + cardDur);
    const bodyDur = Math.max(0, nextChapStart - bodyFrom);

    scenes.push({
      id: `ch-${idx + 1}`,
      label: `Chapter ${idx + 1}: ${ch.title}`,
      from: cardFrom,
      dur: cardDur,
      sfx: CARD,
      render: ({ dur }) => <ChapterCard n={`CHAPTER ${idx + 1}`} title={ch.title} dur={dur} />,
    });
    planParts.push(`card:${(cardDur / fps).toFixed(1)}`);

    if (bodyDur > 15) {
      const chCues = timeline.cues.filter((c) => c.startFrame >= bodyFrom - 5 && c.startFrame < nextChapStart);
      const sfx: SfxCue[] = [];
      chCues.slice(0, 3).forEach((c, ci) => {
        const localF = Math.max(6, c.startFrame - bodyFrom + 6);
        sfx.push([localF, ci === 0 ? "thud" : "punch", 0.75]);
        sfx.push([localF + 2, "pop", 0.6]);
      });
      if (chCues.length > 1) {
        const lastLocal = Math.max(12, chCues[Math.min(2, chCues.length - 1)].startFrame - bodyFrom + 6);
        sfx.push([lastLocal, "stamp", 0.85]);
      }

      scenes.push({
        id: `s-ch-${idx + 1}`,
        label: ch.title,
        from: bodyFrom,
        dur: bodyDur,
        sfx,
        render: ({ from, dur }) => (
          <ExplainerBeatScene from={from} dur={dur} cues={chCues} chapterIndex={idx} chapterTitle={ch.title} />
        ),
      });
      const style = styleList[idx % styleList.length];
      planParts.push(`${style}:${(bodyDur / fps).toFixed(1)}`);
    }
  });

  return { scenes, musicPlan: planParts.join(",") };
}
