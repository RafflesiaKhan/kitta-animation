import { spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { frameSize } from '../shared/scene3d';
import { FPS, frameCount } from '../shared/timeline';
import { SEE_THROUGH } from './render';

// A 3D export: JPEG frames arrive from the browser in order and go straight into ffmpeg with the scene's sound.

export class Render3DError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
interface Job { ffmpeg: ChildProcess; closed: Promise<void>; path: string; total: number; received: number; busy: boolean; cleanup: () => void; idle?: NodeJS.Timeout }
const jobs = new Map<string, Job>();
const IDLE_MS = 2 * 60_000; // a closed tab must not leave ffmpeg waiting forever

function touch(id: string, job: Job) {
  clearTimeout(job.idle);
  job.idle = setTimeout(() => drop(id, job), IDLE_MS);
  job.idle.unref();
}
function drop(id: string, job: Job) {
  jobs.delete(id);
  clearTimeout(job.idle);
  job.ffmpeg.kill();
  job.cleanup();
}

// JPEG is full-range BT.601; players expect HD video to be BT.709.
const COLOURS = 'scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709';
const [SIZE] = frameSize('circle');
/** Cuts the square picture into a circle with a soft one-pixel edge; the corners become see-through. */
const CIRCLE = `color=black:s=${SIZE}x${SIZE}:r=1,trim=end_frame=1,format=gray,geq=lum='clip(255*(${SIZE / 2}-hypot(X-${(SIZE - 1) / 2},Y-${(SIZE - 1) / 2}))+127.5,0,255)'[circle];`
  + `[0:v]${COLOURS},format=yuv444p[square];[square][circle]alphamerge[v]`;

/** `circle` makes a round see-through video in that file type instead of an MP4. */
export function startRender3D(durationMs: number, audioPath?: string, circle?: keyof typeof SEE_THROUGH): { id: string; total: number } {
  const dir = mkdtempSync(join(tmpdir(), 'kitta-render3d-')), path = join(dir, 'scene.' + (circle ?? 'mp4')), id = randomUUID();
  const ffmpeg = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(FPS), '-i', '-',
    ...(audioPath ? ['-i', audioPath] : []),
    ...(circle ? ['-filter_complex', CIRCLE, '-map', '[v]', ...(audioPath ? ['-map', '1:a'] : []), ...SEE_THROUGH[circle]]
      : ['-vf', COLOURS, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-movflags', '+faststart']),
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', path],
  { stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  ffmpeg.stderr!.on('data', d => { stderr = (stderr + d).slice(-4000); });
  ffmpeg.stdin!.on('error', () => {}); // `closed` reports an early exit
  const closed = new Promise<void>((resolve, reject) => {
    ffmpeg.on('error', reject);
    ffmpeg.on('close', code => {
      if (code === 0) return resolve();
      if (stderr) console.error('ffmpeg failed:', stderr);
      reject(new Render3DError(500, 'Could not make the video. Check that ffmpeg is installed and try again.'));
    });
  });
  closed.catch(() => {});
  const job: Job = { ffmpeg, closed, path, total: frameCount(durationMs), received: 0, busy: false, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
  jobs.set(id, job);
  touch(id, job);
  return { id, total: job.total };
}

function jobFor(id: string): Job {
  const job = jobs.get(id);
  if (!job) throw new Render3DError(404, 'This render has ended. Start it again.');
  if (job.busy) throw new Render3DError(409, 'Frames must be sent one group at a time.');
  return job;
}

/** `sizes` lists the byte length of each JPEG in `body`, which starts with frame number `first`. */
export async function takeFrames(id: string, first: number, sizes: string, body: unknown): Promise<void> {
  const job = jobFor(id);
  const lengths = sizes.split(',').map(Number);
  if (!Buffer.isBuffer(body) || first !== job.received || first + lengths.length > job.total) throw new Render3DError(400, 'Unexpected video frames.');
  let at = 0;
  for (const n of lengths) {
    const end = at + n;
    if (!Number.isInteger(n) || n < 4 || end > body.length || body.readUInt16BE(at) !== 0xffd8 || body.readUInt16BE(end - 2) !== 0xffd9)
      throw new Render3DError(400, 'Unexpected video frames.');
    at = end;
  }
  if (at !== body.length) throw new Render3DError(400, 'Unexpected video frames.');
  job.busy = true;
  touch(id, job);
  try {
    if (!job.ffmpeg.stdin!.write(body)) await Promise.race([once(job.ffmpeg.stdin!, 'drain'), job.closed]);
    job.received += lengths.length;
  } catch (error) { drop(id, job); throw error; }
  finally { job.busy = false; }
}

/** The caller sends the file, then calls cleanup. */
export async function finishRender3D(id: string): Promise<{ path: string; cleanup: () => void }> {
  const job = jobFor(id);
  if (job.received !== job.total) throw new Render3DError(400, 'The video is missing some frames. Render it again.');
  jobs.delete(id);
  clearTimeout(job.idle);
  job.ffmpeg.stdin!.end();
  try { await job.closed; } catch (error) { job.cleanup(); throw error; }
  return { path: job.path, cleanup: job.cleanup };
}
