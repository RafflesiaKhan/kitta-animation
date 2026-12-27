import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { speechParts } from '../../server/audio';

const dir = mkdtempSync(join(tmpdir(), 'kitta-parts-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it.each([['silence', 0], ['background noise', .004]])('finds the talking between pauses of %s', async (_, noise) => {
  const file = join(dir, noise + '.wav');
  // Sound at 0.5–1.5 s, 1.6–2 s (too short a gap to be a pause) and 3–4 s.
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i',
    `aevalsrc='0.4*sin(1400*t)*(between(t,0.5,1.5)+between(t,1.6,2)+between(t,3,4))+${noise}*(random(0)-0.5)':d=5:s=24000`, file]);
  const parts = await speechParts(file);
  expect(parts).toHaveLength(2);
  for (const [i, [start, end]] of [[500, 2000], [3000, 4000]].entries()) {
    expect(Math.abs(parts[i].startMs - start)).toBeLessThanOrEqual(20);
    expect(Math.abs(parts[i].endMs - end)).toBeLessThanOrEqual(20);
  }
});
