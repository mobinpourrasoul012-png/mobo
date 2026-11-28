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

export const DEFAULT_SCRIPT = `Meet the stickman engine. Every idea starts with a single pencil stroke and a physical beat.

Watch out when a heavy title drops straight onto the stage.

# How It Works
First, write a script with chapter headings or drop in an SRT subtitle file.

Next, each spoken cue locks the animation frames, camera shakes, and sound effects together.

Finally, record your voiceover later and the timeline re-times every scene to match your pace.`;

export const DEFAULT_TIMELINE: Timeline = {
  fps: 30,
  durationInFrames: 970,
  seconds: 32.33,
  cues: [
    {
      i: 0,
      start: 1.0,
      end: 2.54,
      startFrame: 30,
      endFrame: 76,
      words: 4,
      text: "Meet the stickman engine.",
    },
    {
      i: 1,
      start: 2.79,
      end: 6.25,
      startFrame: 84,
      endFrame: 188,
      words: 9,
      text: "Every idea starts with a single pencil stroke and a physical beat.",
    },
    {
      i: 2,
      start: 7.1,
      end: 11.72,
      startFrame: 213,
      endFrame: 352,
      words: 12,
      text: "Watch out when a heavy title drops straight onto the stage.",
    },
    {
      i: 3,
      start: 14.77,
      end: 20.15,
      startFrame: 443,
      endFrame: 605,
      words: 14,
      text: "First, write a script with chapter headings or drop in an SRT subtitle file.",
    },
    {
      i: 4,
      start: 21.0,
      end: 25.62,
      startFrame: 630,
      endFrame: 769,
      words: 12,
      text: "Next, each spoken cue locks the animation frames, camera shakes, and sound effects together.",
    },
    {
      i: 5,
      start: 26.47,
      end: 30.32,
      startFrame: 794,
      endFrame: 910,
      words: 10,
      text: "Finally, record your voiceover later and the timeline re-times every scene to match your pace.",
    },
  ],
  chapters: [
    {
      title: "How It Works",
      startFrame: 370,
      endFrame: 436,
    },
  ],
};
