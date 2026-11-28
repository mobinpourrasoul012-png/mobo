import React, { useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import { Video, type VideoProps } from "./videos/demo/Video";
import { DEFAULT_SCRIPT, DEFAULT_TIMELINE, type Timeline } from "./videos/demo/timeline";
import { buildScenesFromTimeline } from "./videos/demo/DynamicScenes";

type ParseReport = {
  mode: string;
  cues: number;
  chapters: number;
  words: number;
  duration: string;
  durationInFrames: number;
  too_fast: Array<{ wps: number; cue: number; text: string }>;
};

type AlignReport = {
  coverage: number;
  planned_s: number;
  voice_s: number;
  max_shift_s: number;
  mean_shift_s: number;
  short_chapter_gaps: Array<{ title: string; gap_s: number }>;
};

type TabId = "script" | "audio" | "sync";

const MUSIC_STYLES = ["play", "tense", "mystery", "hope", "intro", "finale"];

function downloadText(filename: string, content: string, mime = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function fmtSrt(sec: number): string {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  const rem = ms % 1000;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(rem).padStart(3, "0")}`;
}

export const App: React.FC = () => {
  const playerRef = useRef<PlayerRef>(null);

  const [tab, setTab] = useState<TabId>("script");
  const [format, setFormat] = useState<"16:9" | "9:16">("16:9");
  const [mode, setMode] = useState<"full" | "s01">("full");
  const [musicVol, setMusicVol] = useState(0.35);
  const [sfxVol, setSfxVol] = useState(0.8);
  const [captions, setCaptions] = useState(true);
  const [voiceUrl, setVoiceUrl] = useState("");
  const [voiceName, setVoiceName] = useState("");

  const [inputMode, setInputMode] = useState<"script" | "srt">("script");
  const [scriptText, setScriptText] = useState(DEFAULT_SCRIPT);
  const [wps, setWps] = useState(2.6);
  const [fps, setFps] = useState(30);
  const [timeline, setTimeline] = useState<Timeline>(DEFAULT_TIMELINE);
  const [voiceoverSrt, setVoiceoverSrt] = useState(() =>
    DEFAULT_TIMELINE.cues.map((c) => `${c.i + 1}\n${fmtSrt(c.start)} --> ${fmtSrt(c.end)}\n${c.text}\n`).join("\n"),
  );
  const [timelineTs, setTimelineTs] = useState("");
  const [parseReport, setParseReport] = useState<ParseReport | null>(null);
  const [parseError, setParseError] = useState("");
  const [parsing, setParsing] = useState(false);

  const [sfxList, setSfxList] = useState<string[]>([]);
  const [chapterStyles, setChapterStyles] = useState<string[]>(["play", "tense", "hope"]);
  const [playingSfx, setPlayingSfx] = useState<string | null>(null);

  const [alignSrtText, setAlignSrtText] = useState("");
  const [alignReport, setAlignReport] = useState<AlignReport | null>(null);
  const [alignedSrtOut, setAlignedSrtOut] = useState("");
  const [alignError, setAlignError] = useState("");
  const [aligning, setAligning] = useState(false);

  useEffect(() => {
    fetch("/api/audio/catalog")
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.sfx)) setSfxList(d.sfx);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    };
  }, [voiceUrl]);

  const { scenes, musicPlan } = useMemo(
    () => buildScenesFromTimeline(timeline, mode, chapterStyles),
    [timeline, mode, chapterStyles],
  );

  const durationInFrames = useMemo(
    () => Math.max(180, scenes.reduce((m, s) => Math.max(m, s.from + s.dur), 0)),
    [scenes],
  );

  const width = format === "16:9" ? 1920 : 1080;
  const height = format === "16:9" ? 1080 : 1920;

  const inputProps: VideoProps = useMemo(
    () => ({
      music: musicVol,
      sfx: sfxVol,
      voiceUrl,
      captions,
      timeline,
      mode,
      chapterStyles,
    }),
    [musicVol, sfxVol, voiceUrl, captions, timeline, mode, chapterStyles],
  );

  const handleParse = async () => {
    setParsing(true);
    setParseError("");
    try {
      const res = await fetch("/api/parse-input", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: inputMode,
          content: scriptText,
          fps,
          wps,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to parse input");
      setTimeline(data.timeline);
      setVoiceoverSrt(data.voiceoverSrt);
      setTimelineTs(data.timelineTs);
      setParseReport(data.report);
      setAlignReport(null);
      playerRef.current?.seekTo(0);
    } catch (err) {
      setParseError(err instanceof Error ? err.message : "Failed to parse input");
    } finally {
      setParsing(false);
    }
  };

  const handleAlign = async () => {
    setAligning(true);
    setAlignError("");
    try {
      const res = await fetch("/api/align-srt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timeline,
          srt: alignSrtText,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to align SRT");
      setTimeline(data.timeline);
      setAlignedSrtOut(data.alignedSrt);
      setTimelineTs(data.timelineTs);
      setAlignReport(data.report);
      playerRef.current?.seekTo(0);
    } catch (err) {
      setAlignError(err instanceof Error ? err.message : "Failed to align SRT");
    } finally {
      setAligning(false);
    }
  };

  const auditionSfx = (name: string) => {
    setPlayingSfx(name);
    const audio = new Audio(`/api/audio/sfx/${encodeURIComponent(name)}.wav`);
    audio.volume = Math.min(1, Math.max(0.1, sfxVol));
    audio.onended = () => setPlayingSfx((cur) => (cur === name ? null : cur));
    audio.onerror = () => setPlayingSfx((cur) => (cur === name ? null : cur));
    audio.play().catch(() => setPlayingSfx(null));
  };

  const handleVoiceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    setVoiceUrl(URL.createObjectURL(file));
    setVoiceName(file.name);
  };

  const clearVoice = () => {
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    setVoiceUrl("");
    setVoiceName("");
  };

  return (
    <div style={styles.shell}>
      <header style={styles.header}>
        <div style={styles.brand}>
          <span style={styles.brandDot} />
          <span style={styles.brandTitle}>STICKMAN VIDEO</span>
          <span style={styles.brandSub}>Remotion Stick-Figure Studio</span>
        </div>

        <div style={styles.toolbar}>
          <div style={styles.segGroup}>
            <button
              type="button"
              onClick={() => setFormat("16:9")}
              style={{ ...styles.segBtn, ...(format === "16:9" ? styles.segBtnActive : {}) }}
            >
              16:9 (1920x1080)
            </button>
            <button
              type="button"
              onClick={() => setFormat("9:16")}
              style={{ ...styles.segBtn, ...(format === "9:16" ? styles.segBtnActive : {}) }}
            >
              9:16 (1080x1920)
            </button>
          </div>

          <div style={styles.segGroup}>
            <button
              type="button"
              onClick={() => setMode("full")}
              style={{ ...styles.segBtn, ...(mode === "full" ? styles.segBtnActive : {}) }}
            >
              Full Timeline
            </button>
            <button
              type="button"
              onClick={() => setMode("s01")}
              style={{ ...styles.segBtn, ...(mode === "s01" ? styles.segBtnActive : {}) }}
            >
              S01 Cold Open
            </button>
          </div>

          <label style={styles.checkLabel}>
            <input type="checkbox" checked={captions} onChange={(e) => setCaptions(e.target.checked)} />
            <span>Captions</span>
          </label>
        </div>
      </header>

      <main style={styles.main}>
        <section style={styles.stageCol}>
          <div style={styles.playerWrap}>
            <div
              style={{
                width: "100%",
                maxWidth: format === "16:9" ? 960 : 380,
                aspectRatio: `${width} / ${height}`,
                margin: "0 auto",
                borderRadius: 10,
                overflow: "hidden",
                border: "2px solid #2e2e2c",
                background: "#fafaf7",
              }}
            >
              <Player
                ref={playerRef}
                component={Video}
                inputProps={inputProps}
                durationInFrames={durationInFrames}
                compositionWidth={width}
                compositionHeight={height}
                fps={timeline.fps || 30}
                style={{ width: "100%", height: "100%" }}
                controls
                acknowledgeRemotionLicense
              />
            </div>
          </div>

          <div style={styles.propsBar}>
            <div style={styles.propItem}>
              <span style={styles.propLabel}>Music: {Math.round(musicVol * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={musicVol}
                onChange={(e) => setMusicVol(parseFloat(e.target.value))}
              />
            </div>
            <div style={styles.propItem}>
              <span style={styles.propLabel}>SFX: {Math.round(sfxVol * 100)}%</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVol}
                onChange={(e) => setSfxVol(parseFloat(e.target.value))}
              />
            </div>
            <div style={styles.propItem}>
              <span style={styles.propLabel}>Voiceover:</span>
              <label style={styles.smallBtn}>
                {voiceName ? voiceName.slice(0, 18) : "Load WAV/MP3"}
                <input type="file" accept="audio/*" onChange={handleVoiceUpload} style={{ display: "none" }} />
              </label>
              {voiceUrl && (
                <button type="button" onClick={clearVoice} style={styles.ghostBtn}>
                  Clear
                </button>
              )}
            </div>
          </div>

          <div style={styles.sceneStrip}>
            <div style={styles.stripHeader}>
              <span>Scenes ({scenes.length})</span>
              <span>
                {durationInFrames} frames ({(durationInFrames / (timeline.fps || 30)).toFixed(1)}s @ {timeline.fps || 30}fps)
              </span>
            </div>
            <div style={styles.sceneList}>
              {scenes.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => playerRef.current?.seekTo(sc.from)}
                  style={styles.sceneChip}
                >
                  <strong>{sc.label}</strong>
                  <span style={styles.sceneMeta}>
                    f{sc.from}–{sc.from + sc.dur} ({(sc.dur / (timeline.fps || 30)).toFixed(1)}s)
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <aside style={styles.sideCol}>
          <div style={styles.tabs}>
            <button
              type="button"
              onClick={() => setTab("script")}
              style={{ ...styles.tabBtn, ...(tab === "script" ? styles.tabBtnActive : {}) }}
            >
              Script &amp; Timeline
            </button>
            <button
              type="button"
              onClick={() => setTab("audio")}
              style={{ ...styles.tabBtn, ...(tab === "audio" ? styles.tabBtnActive : {}) }}
            >
              Audio &amp; SFX
            </button>
            <button
              type="button"
              onClick={() => setTab("sync")}
              style={{ ...styles.tabBtn, ...(tab === "sync" ? styles.tabBtnActive : {}) }}
            >
              Voiceover Sync
            </button>
          </div>

          {tab === "script" && (
            <div style={styles.panel}>
              <div style={styles.rowBetween}>
                <div style={styles.segGroup}>
                  <button
                    type="button"
                    onClick={() => setInputMode("script")}
                    style={{ ...styles.segBtn, ...(inputMode === "script" ? styles.segBtnActive : {}) }}
                  >
                    Script (.md)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInputMode("srt")}
                    style={{ ...styles.segBtn, ...(inputMode === "srt" ? styles.segBtnActive : {}) }}
                  >
                    Subtitles (.srt)
                  </button>
                </div>

                <div style={styles.inlineInputs}>
                  <label style={styles.numLabel}>
                    WPS
                    <input
                      type="number"
                      step={0.1}
                      min={1.2}
                      max={4.5}
                      value={wps}
                      onChange={(e) => setWps(parseFloat(e.target.value) || 2.6)}
                      style={styles.numInput}
                      disabled={inputMode === "srt"}
                    />
                  </label>
                  <label style={styles.numLabel}>
                    FPS
                    <input
                      type="number"
                      step={1}
                      min={12}
                      max={60}
                      value={fps}
                      onChange={(e) => setFps(parseInt(e.target.value, 10) || 30)}
                      style={styles.numInput}
                    />
                  </label>
                </div>
              </div>

              <p style={styles.hint}>
                {inputMode === "script"
                  ? "Use # Heading lines for chapter cards and blank lines for paragraph pauses."
                  : "Paste standard .srt subtitle blocks to keep their exact cue timestamps."}
              </p>

              <textarea
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                rows={10}
                style={styles.textarea}
                spellCheck={false}
              />

              <div style={styles.actionRow}>
                <button type="button" onClick={handleParse} disabled={parsing} style={styles.primaryBtn}>
                  {parsing ? "Parsing..." : "Parse & Update Video"}
                </button>
                <button
                  type="button"
                  onClick={() => downloadText("voiceover.srt", voiceoverSrt)}
                  style={styles.smallBtn}
                >
                  voiceover.srt
                </button>
                <button
                  type="button"
                  onClick={() => downloadText("timeline.json", JSON.stringify(timeline, null, 2), "application/json")}
                  style={styles.smallBtn}
                >
                  timeline.json
                </button>
                {timelineTs && (
                  <button
                    type="button"
                    onClick={() => downloadText("timeline.ts", timelineTs)}
                    style={styles.smallBtn}
                  >
                    timeline.ts
                  </button>
                )}
              </div>

              {parseError && <div style={styles.errorBox}>{parseError}</div>}

              {parseReport && (
                <div style={styles.reportBox}>
                  <div>
                    <strong>{parseReport.cues}</strong> cues · <strong>{parseReport.chapters}</strong> chapters ·{" "}
                    <strong>{parseReport.words}</strong> words · <strong>{parseReport.duration}</strong>
                  </div>
                  {parseReport.too_fast.length > 0 && (
                    <div style={{ marginTop: 6, color: "#f2c12e" }}>
                      {parseReport.too_fast.length} cue(s) exceed 3.3 words/s — consider shortening.
                    </div>
                  )}
                </div>
              )}

              <div style={styles.cueList}>
                {timeline.cues.map((c) => (
                  <button
                    key={c.i}
                    type="button"
                    onClick={() => playerRef.current?.seekTo(c.startFrame)}
                    style={styles.cueItem}
                  >
                    <span style={styles.cueIndex}>#{c.i + 1}</span>
                    <span style={styles.cueTime}>
                      {c.start.toFixed(1)}s (f{c.startFrame})
                    </span>
                    <span style={styles.cueText}>{c.text}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "audio" && (
            <div style={styles.panel}>
              <div style={styles.sectionTitle}>Chapter Music Styles</div>
              <p style={styles.hint}>
                Synthesized directly from scratch using the gen_audio engine. Active plan: <code>{musicPlan}</code>
              </p>

              <div style={styles.chapterStyleList}>
                {(timeline.chapters.length > 0 ? timeline.chapters : [{ title: "Main Section", startFrame: 0, endFrame: 0 }]).map(
                  (ch, idx) => (
                    <div key={idx} style={styles.chapterStyleRow}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{ch.title}</span>
                      <select
                        value={chapterStyles[idx % chapterStyles.length] || "play"}
                        onChange={(e) => {
                          const next = [...chapterStyles];
                          while (next.length <= idx) next.push("play");
                          next[idx] = e.target.value;
                          setChapterStyles(next);
                        }}
                        style={styles.select}
                      >
                        {MUSIC_STYLES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>
                  ),
                )}
              </div>

              <div style={{ marginTop: 10 }}>
                <a
                  href={`/api/audio/music.wav?plan=${encodeURIComponent(musicPlan)}`}
                  download="music.wav"
                  style={styles.smallBtnLink}
                >
                  Download Synthesized music.wav
                </a>
              </div>

              <div style={{ ...styles.sectionTitle, marginTop: 18 }}>Synthesized SFX Soundboard ({sfxList.length})</div>
              <div style={styles.sfxGrid}>
                {sfxList.map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => auditionSfx(name)}
                    style={{
                      ...styles.sfxBtn,
                      ...(playingSfx === name ? styles.sfxBtnActive : {}),
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "sync" && (
            <div style={styles.panel}>
              <div style={styles.sectionTitle}>Align Timeline to Recorded Voiceover SRT</div>
              <p style={styles.hint}>
                Paste a transcript SRT of your recorded narration (or load an .srt file). The aligner matches words to
                your planned script and re-times every cue and scene.
              </p>

              <div style={{ marginBottom: 8 }}>
                <label style={styles.smallBtn}>
                  Load .srt file
                  <input
                    type="file"
                    accept=".srt,.txt"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      f.text().then(setAlignSrtText);
                    }}
                  />
                </label>
              </div>

              <textarea
                value={alignSrtText}
                onChange={(e) => setAlignSrtText(e.target.value)}
                placeholder={"1\n00:00:01,200 --> 00:00:03,400\nMeet the stickman engine.\n"}
                rows={9}
                style={styles.textarea}
                spellCheck={false}
              />

              <div style={styles.actionRow}>
                <button type="button" onClick={handleAlign} disabled={aligning} style={styles.primaryBtn}>
                  {aligning ? "Aligning..." : "Align & Re-time Video"}
                </button>
                {alignedSrtOut && (
                  <button
                    type="button"
                    onClick={() => downloadText("voice.aligned.srt", alignedSrtOut)}
                    style={styles.smallBtn}
                  >
                    voice.aligned.srt
                  </button>
                )}
              </div>

              {alignError && <div style={styles.errorBox}>{alignError}</div>}

              {alignReport && (
                <div style={styles.reportBox}>
                  <div>
                    Coverage: <strong>{Math.round(alignReport.coverage * 100)}%</strong> · Planned:{" "}
                    <strong>{alignReport.planned_s}s</strong> → Voice: <strong>{alignReport.voice_s}s</strong>
                  </div>
                  <div style={{ marginTop: 4 }}>
                    Max shift: <strong>{alignReport.max_shift_s}s</strong> · Mean shift:{" "}
                    <strong>{alignReport.mean_shift_s}s</strong>
                  </div>
                  {alignReport.short_chapter_gaps.length > 0 && (
                    <div style={{ marginTop: 6, color: "#f2c12e" }}>
                      Short chapter pauses: {alignReport.short_chapter_gaps.map((g) => `${g.title} (${g.gap_s}s)`).join(", ")}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      </main>
    </div>
  );
};

const styles: Record<string, React.CSSProperties> = {
  shell: {
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
    background: "#141413",
    color: "#f4f3ef",
  },
  header: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    padding: "12px 20px",
    borderBottom: "1px solid #2b2b28",
    background: "#1b1b19",
  },
  brand: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  brandDot: {
    width: 12,
    height: 12,
    borderRadius: "50%",
    background: "#f7941d",
  },
  brandTitle: {
    fontWeight: 800,
    letterSpacing: 1.2,
    fontSize: 16,
  },
  brandSub: {
    fontSize: 12,
    color: "#9d9c95",
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 10,
  },
  segGroup: {
    display: "inline-flex",
    background: "#121211",
    border: "1px solid #2e2e2b",
    borderRadius: 6,
    padding: 2,
    gap: 2,
  },
  segBtn: {
    background: "transparent",
    color: "#b8b7af",
    border: "none",
    borderRadius: 4,
    padding: "5px 10px",
    fontSize: 12,
    cursor: "pointer",
  },
  segBtnActive: {
    background: "#f7941d",
    color: "#1a1a1a",
    fontWeight: 700,
  },
  checkLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    fontSize: 12,
    color: "#d4d3cb",
    cursor: "pointer",
  },
  main: {
    flex: 1,
    display: "grid",
    gridTemplateColumns: "minmax(0, 1.55fr) minmax(340px, 1fr)",
    gap: 16,
    padding: 16,
  },
  stageCol: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: 0,
  },
  playerWrap: {
    background: "#1b1b19",
    border: "1px solid #2b2b28",
    borderRadius: 10,
    padding: 14,
  },
  propsBar: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 16,
    background: "#1b1b19",
    border: "1px solid #2b2b28",
    borderRadius: 10,
    padding: "10px 14px",
  },
  propItem: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  propLabel: {
    fontSize: 12,
    color: "#c8c7bf",
    minWidth: 74,
  },
  sceneStrip: {
    background: "#1b1b19",
    border: "1px solid #2b2b28",
    borderRadius: 10,
    padding: 12,
  },
  stripHeader: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 12,
    color: "#9d9c95",
    marginBottom: 8,
  },
  sceneList: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
  },
  sceneChip: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 2,
    background: "#242421",
    color: "#f4f3ef",
    border: "1px solid #353531",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 12,
    cursor: "pointer",
  },
  sceneMeta: {
    fontSize: 11,
    color: "#9d9c95",
  },
  sideCol: {
    display: "flex",
    flexDirection: "column",
    background: "#1b1b19",
    border: "1px solid #2b2b28",
    borderRadius: 10,
    overflow: "hidden",
    minWidth: 0,
  },
  tabs: {
    display: "flex",
    borderBottom: "1px solid #2b2b28",
    background: "#161614",
  },
  tabBtn: {
    flex: 1,
    padding: "10px 8px",
    background: "transparent",
    color: "#9d9c95",
    border: "none",
    borderBottom: "2px solid transparent",
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  },
  tabBtnActive: {
    color: "#f4f3ef",
    borderBottomColor: "#f7941d",
    background: "#1b1b19",
  },
  panel: {
    padding: 14,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    overflowY: "auto",
    maxHeight: "calc(100vh - 130px)",
  },
  rowBetween: {
    display: "flex",
    flexWrap: "wrap",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  inlineInputs: {
    display: "flex",
    gap: 8,
    alignItems: "center",
  },
  numLabel: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    fontSize: 12,
    color: "#b8b7af",
  },
  numInput: {
    width: 54,
    padding: "3px 6px",
    background: "#121211",
    color: "#f4f3ef",
    border: "1px solid #353531",
    borderRadius: 4,
    fontSize: 12,
  },
  hint: {
    margin: 0,
    fontSize: 12,
    color: "#9d9c95",
    lineHeight: 1.4,
  },
  textarea: {
    width: "100%",
    background: "#121211",
    color: "#f4f3ef",
    border: "1px solid #353531",
    borderRadius: 6,
    padding: 10,
    fontSize: 13,
    lineHeight: 1.45,
    resize: "vertical",
  },
  actionRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
  },
  primaryBtn: {
    background: "#f7941d",
    color: "#1a1a1a",
    border: "none",
    borderRadius: 6,
    padding: "8px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  },
  smallBtn: {
    background: "#262623",
    color: "#e6e5de",
    border: "1px solid #383834",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 12,
    cursor: "pointer",
    display: "inline-block",
  },
  smallBtnLink: {
    background: "#262623",
    color: "#e6e5de",
    border: "1px solid #383834",
    borderRadius: 6,
    padding: "7px 12px",
    fontSize: 12,
    textDecoration: "none",
    display: "inline-block",
  },
  ghostBtn: {
    background: "transparent",
    color: "#9d9c95",
    border: "none",
    fontSize: 12,
    cursor: "pointer",
    textDecoration: "underline",
  },
  errorBox: {
    background: "rgba(229, 50, 45, 0.14)",
    border: "1px solid #e5322d",
    color: "#ff9b98",
    padding: "8px 10px",
    borderRadius: 6,
    fontSize: 12,
  },
  reportBox: {
    background: "#22221f",
    border: "1px solid #353531",
    padding: "8px 10px",
    borderRadius: 6,
    fontSize: 12,
    color: "#dcdbd2",
  },
  cueList: {
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  cueItem: {
    display: "grid",
    gridTemplateColumns: "34px 86px 1fr",
    gap: 8,
    alignItems: "baseline",
    textAlign: "left",
    background: "#161614",
    color: "#e6e5de",
    border: "1px solid #2b2b28",
    borderRadius: 5,
    padding: "6px 8px",
    fontSize: 12,
    cursor: "pointer",
  },
  cueIndex: {
    color: "#f7941d",
    fontWeight: 700,
  },
  cueTime: {
    color: "#9d9c95",
    fontSize: 11,
  },
  cueText: {
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: 700,
    color: "#f4f3ef",
  },
  chapterStyleList: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  chapterStyleRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: "#161614",
    border: "1px solid #2b2b28",
    borderRadius: 6,
    padding: "6px 10px",
  },
  select: {
    background: "#262623",
    color: "#f4f3ef",
    border: "1px solid #383834",
    borderRadius: 4,
    padding: "4px 8px",
    fontSize: 12,
  },
  sfxGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(98px, 1fr))",
    gap: 6,
  },
  sfxBtn: {
    background: "#242421",
    color: "#e6e5de",
    border: "1px solid #353531",
    borderRadius: 5,
    padding: "7px 6px",
    fontSize: 12,
    cursor: "pointer",
  },
  sfxBtnActive: {
    background: "#f7941d",
    color: "#1a1a1a",
    fontWeight: 700,
  },
};
