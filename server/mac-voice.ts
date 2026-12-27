import { execFile, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

// The voices built into macOS: free, offline and no key. Other systems have none.
export interface MacVoice { id: string; label: string }
let voices: Promise<MacVoice[]> | undefined;

/** `say -v ?` prints "Name (Region)   en_GB    # Hello!" for each installed voice. */
export function parseMacVoices(output: string): MacVoice[] {
  const found = output.split('\n').flatMap(line => {
    const m = /^(.+?)\s+([a-z]{2,3}_\w+)\s+#/.exec(line);
    return m ? [{ id: m[1], label: m[1] + ' · ' + m[2].replace('_', '-') }] : [];
  });
  const unique = [...new Map(found.map(v => [v.id, v])).values()];
  return unique.sort((a, b) => Number(b.label.includes('· en-')) - Number(a.label.includes('· en-')));
}

export function macVoices(): Promise<MacVoice[]> {
  if (process.platform !== 'darwin') return Promise.resolve([]);
  return voices ??= promisify(execFile)('say', ['-v', '?']).then(r => parseMacVoices(r.stdout)).catch(() => { voices = undefined; return []; });
}

/** `voice` must come from macVoices(). The words go through stdin, so none can be read as an option. */
export async function speakMac(text: string, voice: string): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'kitta-say-'));
  try {
    const file = join(dir, 'line.wav');
    await new Promise<void>((resolve, reject) => {
      const say = spawn('say', ['-v', voice, '--data-format=LEI16@44100', '-o', file, '-f', '-'], { stdio: ['pipe', 'ignore', 'ignore'] });
      say.on('error', reject);
      say.stdin.on('error', () => {}); // a failed start is reported by `close`
      say.on('close', code => code === 0 ? resolve() : reject(new Error('say failed')));
      say.stdin.end(text);
    });
    return await readFile(file);
  } finally { await rm(dir, { recursive: true, force: true }); }
}
