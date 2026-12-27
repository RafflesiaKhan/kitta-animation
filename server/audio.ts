import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const run = promisify(execFile);

export const MAX_AUDIO_MS = 180_000;
export const AUDIO_DIR = join('data', 'audio');

export class AudioError extends Error {
  constructor(public code: 'unreadable' | 'too_long') {
    super(code);
    this.name = 'AudioError';
  }
}

/** Convert any audio to 16-bit mono 44.1 kHz WAV in data/audio/<id>.wav. */
export async function normalizeAudio(inputPath: string, id: string): Promise<{ path: string; durationMs: number }> {
  let seconds: number;
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', inputPath]);
    seconds = parseFloat(stdout.trim());
  } catch {
    throw new AudioError('unreadable');
  }
  if (!Number.isFinite(seconds) || seconds <= 0) throw new AudioError('unreadable');
  if (seconds * 1000 > MAX_AUDIO_MS) throw new AudioError('too_long');

  await mkdir(AUDIO_DIR, { recursive: true });
  const path = join(AUDIO_DIR, `${id}.wav`);
  try {
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', inputPath, '-vn', '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', path]);
  } catch {
    throw new AudioError('unreadable');
  }
  return { path, durationMs: Math.round(seconds * 1000) };
}

/** Runs fn with a 16 kHz mono 16-bit copy of the WAV (about 1.9 MB/min) in a temp dir that is removed afterwards. */
export async function withSpeechWav<T>(wavPath: string, fn: (path: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), 'kitta-asr-'));
  try {
    const out = join(dir, 'speech.wav');
    await run('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', out]);
    return await fn(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The stretches of speech in a recording, split at pauses of 0.2 seconds or more. */
export async function speechParts(path: string): Promise<{ startMs: number; endMs: number }[]> {
  const { stdout } = await run('ffmpeg', ['-v', 'error', '-i', path, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 32 * 1024 * 1024 });
  const STEP = 10, size = 80; // 10 ms at 8 kHz
  const loud = Array.from({ length: Math.floor(stdout.length / 2 / size) }, (_, i) => {
    let sum = 0;
    for (let k = 0; k < size; k++) sum += stdout.readInt16LE((i * size + k) * 2) ** 2;
    return Math.sqrt(sum / size);
  });
  const sorted = [...loud].sort((a, b) => a - b), at = (share: number) => sorted[Math.floor((sorted.length - 1) * share)] ?? 0;
  const voice = Math.max(at(.95) * .03, Math.min(at(.05) * 2, at(.95) * .2)); // quieter than this is a pause, also with background noise
  const parts: { startMs: number; endMs: number }[] = [];
  loud.forEach((level, i) => {
    if (level <= voice) return;
    const last = parts.at(-1), startMs = i * STEP;
    if (last && startMs - last.endMs < 200) last.endMs = startMs + STEP;
    else parts.push({ startMs, endMs: startMs + STEP });
  });
  return parts.filter(p => p.endMs - p.startMs >= 80); // clicks and breaths
}

/**
 * Joins WAV clips with silence between them. An optional minimum duration adds trailing silence after the speech.
 * spans[i] is where clip i sits in the joined audio.
 */
export async function concatWithGaps(
  wavs: Buffer[] | AsyncIterable<Buffer>,
  gapMs = 250,
  minimumDuration?: (spans: { startMs: number; endMs: number }[]) => number,
): Promise<{ path: string; durationMs: number; spans: { startMs: number; endMs: number }[] }> {
  const dir = await mkdtemp(join(tmpdir(), 'kitta-concat-'));
  const clips: { path: string; durationMs: number }[] = [];
  try {
    const spans: { startMs: number; endMs: number }[] = [];
    let at = 0;
    for await (const wav of wavs) {
      const raw = join(dir, 'raw' + clips.length + '.wav');
      await writeFile(raw, wav);
      // normalizeAudio gives us the format conversion and the duration probe; its output is only scratch here
      const id = `scratch-${randomUUID()}`;
      const n = await normalizeAudio(raw, id);
      if (clips.length) at += gapMs;
      clips.push(n);
      spans.push({ startMs: at, endMs: at + n.durationMs });
      at += n.durationMs;
      if (at > MAX_AUDIO_MS) throw new AudioError('too_long');
    }

    const args = ['-y', '-loglevel', 'error'];
    clips.forEach((c) => args.push('-i', c.path));
    const parts: string[] = [];
    const labels: string[] = [];
    clips.forEach((_c, i) => {
      if (i > 0) { parts.push(`anullsrc=r=44100:cl=mono,atrim=duration=${gapMs / 1000}[g${i}]`); labels.push(`[g${i}]`); }
      labels.push(`[${i}:a]`);
    });
    const minimumMs = minimumDuration?.(spans) ?? 0;
    const pad = minimumMs > 0 ? `,apad=whole_dur=${minimumMs / 1000}` : '';
    parts.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1${pad}[out]`);
    const joined = join(dir, 'joined.wav');
    args.push('-filter_complex', parts.join(';'), '-map', '[out]', '-ac', '1', '-ar', '44100', '-c:a', 'pcm_s16le', joined);
    try {
      await run('ffmpeg', args);
    } catch {
      throw new AudioError('unreadable');
    }
    const out = await normalizeAudio(joined, randomUUID()); // saves it + enforces the 3-minute limit
    return { path: out.path, durationMs: out.durationMs, spans };
  } finally {
    await Promise.all(clips.map((c) => rm(c.path, { force: true })));
    await rm(dir, { recursive: true, force: true });
  }
}

/** Rate of the speech PCM that speech.ts stitches together (what VoiceStudio and OpenAI return). */
export const SPEECH_RATE = 24_000;

/** ffmpeg's atempo takes 0.5–2 per stage, so bigger changes are chained. */
function atempo(f: number): string[] {
  const out: string[] = [];
  while (f > 2) { out.push('atempo=2'); f /= 2; }
  while (f < 0.5) { out.push('atempo=0.5'); f /= 0.5; }
  if (Math.abs(f - 1) > 0.001) out.push(`atempo=${f.toFixed(4)}`);
  return out;
}

/**
 * Raw 16-bit mono PCM at SPEECH_RATE from any WAV, optionally pitch-shifted (pitch: factor, keeps the length) and
 * sped up (tempo: factor, keeps the pitch). Pitch = resample at a new rate, then atempo restores the length.
 */
export async function speechPcm(wav: Buffer, { pitch = 1, tempo = 1 } = {}): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'kitta-pcm-'));
  try {
    const raw = join(dir, 'in.wav');
    await writeFile(raw, wav);
    const r = SPEECH_RATE;
    const filters = [`aresample=${r}`, ...(pitch !== 1 ? [`asetrate=${Math.round(r * pitch)}`, `aresample=${r}`] : []), ...atempo(tempo / pitch)];
    const { stdout } = await run('ffmpeg', ['-loglevel', 'error', '-i', raw, '-ac', '1', '-af', filters.join(','), '-f', 's16le', '-acodec', 'pcm_s16le', '-'],
      { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch {
    throw new AudioError('unreadable');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

