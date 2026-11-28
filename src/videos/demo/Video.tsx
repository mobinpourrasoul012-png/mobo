import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate } from "remotion";
import { COL } from "../../stickman/fx";
import { Captions } from "../../stickman/common";
import type { Timeline } from "./timeline";
import { buildScenesFromTimeline } from "./DynamicScenes";

export type VideoProps = {
  music: number;
  sfx: number;
  voiceUrl: string;
  captions: boolean;
  timeline: Timeline;
  mode: "full" | "s01";
  chapterStyles: string[];
};

const duck = (f: number, timeline: Timeline) => {
  let g = 1;
  for (const c of timeline.cues) {
    if (f < c.startFrame - 10) break;
    g = Math.min(
      g,
      interpolate(f, [c.startFrame - 8, c.startFrame, c.endFrame, c.endFrame + 10], [1, 0.4, 0.4, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      }),
    );
  }
  return g;
};

export const Video: React.FC<VideoProps> = ({ music, sfx, voiceUrl, captions, timeline, mode, chapterStyles }) => {
  const { scenes, musicPlan } = React.useMemo(
    () => buildScenesFromTimeline(timeline, mode, chapterStyles),
    [timeline, mode, chapterStyles],
  );

  const duration = Math.max(
    180,
    scenes.reduce((maxEnd, s) => Math.max(maxEnd, s.from + s.dur), 0),
  );

  const musicSrc = `/api/audio/music.wav?plan=${encodeURIComponent(musicPlan)}`;

  return (
    <AbsoluteFill style={{ background: COL.paper }}>
      {music > 0 && (
        <Audio
          src={musicSrc}
          volume={(f) =>
            music *
            (voiceUrl ? duck(f, timeline) : 1) *
            interpolate(f, [0, 10, Math.max(15, duration - 45), duration], [0, 1, 1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })
          }
        />
      )}
      {voiceUrl && <Audio src={voiceUrl} />}
      {scenes.map((scene) => (
        <Sequence key={scene.id} from={scene.from} durationInFrames={scene.dur}>
          {scene.render({ from: scene.from, dur: scene.dur })}
          {sfx > 0 &&
            scene.sfx.map(([f, name, v = 1], k) => {
              const localF = Math.max(0, Math.min(scene.dur - 1, Math.round(f)));
              return (
                <Sequence key={`${scene.id}-sfx-${k}`} from={localF} layout="none">
                  <Audio src={`/api/audio/sfx/${encodeURIComponent(name)}.wav`} volume={v * sfx} />
                </Sequence>
              );
            })}
        </Sequence>
      ))}
      {captions && <Captions cues={timeline.cues} />}
    </AbsoluteFill>
  );
};
