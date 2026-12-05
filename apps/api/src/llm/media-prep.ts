import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "sharp";

const run = promisify(execFile);

export const IMAGE_MAX_EDGE = 2000;
export const FRAME_MAX_EDGE = 1280;
export const MAX_FRAMES = 100;
const FFMPEG_TIMEOUT_MS = 10 * 60 * 1000;
const HEIF_MIMES = new Set(["image/heic", "image/heif"]);

export interface VideoFrame {
  seconds: number;
  data: Buffer;
}

export class MediaPrepError extends Error {}

async function ffmpeg(args: string[]): Promise<void> {
  try {
    await run("ffmpeg", ["-v", "error", "-y", ...args], { timeout: FFMPEG_TIMEOUT_MS, windowsHide: true });
  } catch (err) {
    const stderr = (err as { stderr?: string }).stderr?.trim();
    throw new MediaPrepError(stderr || (err instanceof Error ? err.message : String(err)));
  }
}

async function durationSeconds(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await run(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filePath],
      { timeout: 60_000, windowsHide: true },
    );
    const seconds = Number.parseFloat(stdout.trim());
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export async function prepareImage(filePath: string, mimeType: string, workDir: string): Promise<Buffer> {
  let source = filePath;
  if (HEIF_MIMES.has(mimeType)) {
    source = path.join(workDir, "converted.png");
    await ffmpeg(["-i", filePath, "-frames:v", "1", source]);
  }
  try {
    return await sharp(source)
      .autoOrient()
      .resize({ width: IMAGE_MAX_EDGE, height: IMAGE_MAX_EDGE, fit: "inside", withoutEnlargement: true })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch (err) {
    throw new MediaPrepError(`Could not read the image: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export async function videoFrames(filePath: string, workDir: string): Promise<VideoFrame[]> {
  const duration = await durationSeconds(filePath);
  const interval = duration ? Math.max(1, Math.ceil(duration / MAX_FRAMES)) : 2;
  const box = `'min(${FRAME_MAX_EDGE},iw)':'min(${FRAME_MAX_EDGE},ih)'`;
  await ffmpeg([
    "-i",
    filePath,
    "-vf",
    `fps=1/${interval},mpdecimate,scale=${box}:force_original_aspect_ratio=decrease`,
    "-fps_mode",
    "passthrough",
    "-frame_pts",
    "1",
    "-q:v",
    "3",
    path.join(workDir, "frame-%d.jpg"),
  ]);

  const names = (await readdir(workDir)).filter((name) => /^frame-\d+\.jpg$/.test(name));
  const indexed = names
    .map((name) => ({ name, pts: Number.parseInt(name.slice(6, -4), 10) }))
    .sort((a, b) => a.pts - b.pts)
    .slice(0, MAX_FRAMES);
  if (indexed.length === 0) throw new MediaPrepError("Could not read any frames from the video");

  return Promise.all(
    indexed.map(async ({ name, pts }) => ({
      seconds: pts * interval,
      data: await readFile(path.join(workDir, name)),
    })),
  );
}

export function timestamp(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = whole % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
