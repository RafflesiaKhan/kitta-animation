import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { parseRhubarbJson, runRhubarb } from '../../server/rhubarb';

describe('parseRhubarbJson', () => {
  it('maps seconds to ms cues', () => {
    expect(parseRhubarbJson(JSON.stringify({ mouthCues: [{ start: 0, end: 0.12, value: 'X' }] }))).toEqual([
      { startMs: 0, endMs: 120, shape: 'X' },
    ]);
  });

  it('puts cues in start order (Rhubarb can step back a few ms, which export rejects)', () => {
    const mouthCues = [{ start: 18.65, end: 18.68, value: 'B' }, { start: 18.64, end: 18.71, value: 'B' }, { start: 18.71, end: 18.8, value: 'F' }];
    expect(parseRhubarbJson(JSON.stringify({ mouthCues })).map((c) => c.startMs)).toEqual([18640, 18650, 18710]);
  });
});

describe('runRhubarb concurrency', () => {
  it('overlapping calls leave console and stdout restored', async () => {
    const { log, error } = console;
    const write = process.stdout.write;
    const fixture = join(__dirname, '../fixtures/hello.wav');
    const [a, b] = await Promise.all([runRhubarb(fixture), runRhubarb(fixture)]);
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    expect(console.log).toBe(log);
    expect(console.error).toBe(error);
    expect(process.stdout.write).toBe(write);
  }, 30000);
});
