import express, { Request, Response } from "express";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { alignSrtToTimeline, parseInputContent, type Timeline } from "./server/parseInput.ts";
import { getMusicWav, getSfxWav, MUSIC_STYLE_NAMES, SFX_NAMES } from "./server/audioSynth.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === "production";

function sendWavBuffer(req: Request, res: Response, buf: Buffer, filename: string) {
  const total = buf.length;
  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.setHeader("Content-Disposition", `inline; filename="${filename}"`);

  const range = req.headers.range;
  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    if (match) {
      const start = match[1] ? parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(total - 1, parseInt(match[2], 10)) : total - 1;
      if (start >= 0 && start <= end && end < total) {
        res.status(206);
        res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
        res.setHeader("Content-Length", String(end - start + 1));
        res.end(buf.subarray(start, end + 1));
        return;
      }
    }
  }
  res.setHeader("Content-Length", String(total));
  res.end(buf);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, sfxCount: SFX_NAMES.length, musicStyles: MUSIC_STYLE_NAMES });
  });

  app.get("/api/audio/catalog", (_req, res) => {
    res.json({ sfx: SFX_NAMES, styles: MUSIC_STYLE_NAMES });
  });

  app.get("/api/audio/sfx/:name.wav", (req, res) => {
    const name = req.params.name;
    const wav = getSfxWav(name);
    if (!wav) {
      res.status(404).json({ error: `Unknown SFX "${name}"` });
      return;
    }
    sendWavBuffer(req, res, wav, `${name}.wav`);
  });

  app.get("/api/audio/music.wav", (req, res) => {
    try {
      const plan = typeof req.query.plan === "string" && req.query.plan.trim() ? req.query.plan : "intro:6,play:12";
      const wav = getMusicWav(plan);
      sendWavBuffer(req, res, wav, "music.wav");
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Invalid music plan" });
    }
  });

  app.post("/api/parse-input", (req, res) => {
    try {
      const { mode, content, fps, wps, maxWps, lead, gap, pause, chapter, tail } = req.body ?? {};
      if (typeof content !== "string" || !content.trim()) {
        res.status(400).json({ error: "Input content cannot be empty." });
        return;
      }
      const result = parseInputContent({
        mode: mode === "srt" ? "srt" : mode === "text" ? "text" : "script",
        content,
        fps,
        wps,
        maxWps,
        lead,
        gap,
        pause,
        chapter,
        tail,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to parse input" });
    }
  });

  app.post("/api/align-srt", (req, res) => {
    try {
      const { timeline, srt, tail, minChapter } = req.body ?? {};
      if (!timeline || !Array.isArray((timeline as Timeline).cues)) {
        res.status(400).json({ error: "Valid planned timeline is required." });
        return;
      }
      if (typeof srt !== "string" || !srt.trim()) {
        res.status(400).json({ error: "SRT transcript cannot be empty." });
        return;
      }
      const result = alignSrtToTimeline(timeline as Timeline, srt, tail, minChapter);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Failed to align SRT" });
    }
  });

  if (IS_PROD) {
    const distDir = path.join(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
    app.get("/{*path}", async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(path.join(__dirname, "index.html"), "utf-8");
        const html = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ "Content-Type": "text/html" }).end(html);
      } catch (err) {
        next(err);
      }
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Stickman Video server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
