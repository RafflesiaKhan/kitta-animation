import { expect, it } from 'vitest';
import { prepareLine, splitScript, withoutShortDirections } from '../../shared/direction';
import { parsePerformance, performanceTracks } from '../../shared/performance';
import { sceneAt, studioScenes } from '../../shared/scenes';

const assets = [{ id: 'one', name: 'Meeting   Room.PNG' }, { id: 'two', name: 'Desk! No. 2.jpg' }];
const cast = [{ id: 'm', name: 'Mina', x: .3, scale: 1, groundY: 1, flip: false }];
const script = ['[scene: meeting room] [camera: Mina] Hello.', '[scene: Desk! No. 2] Back.'];
const spans = [{ startMs: 200, endMs: 900 }, { startMs: 1000, endMs: 2500 }];
it('cuts at zero and the encoded line boundary; leaves the previous room until then', () => {
  const { scenes } = studioScenes(script, assets, spans);
  expect(scenes).toEqual(assets.map((asset, i) => ({ ...asset, startMs: i * 1000 })));
  expect([999, 1000, 1001].map(ms => sceneAt(scenes, ms, 2500)?.id)).toEqual(['one', 'two', 'two']);
  expect(sceneAt(scenes.slice(1), 999, 2500)).toBeUndefined();
  expect(prepareLine(script[1]).spoken).toBe('Back.');
  expect(withoutShortDirections(script[1])).toBe('Back.');
  const lines = parsePerformance(script.join('\n'), cast, assets);
  expect(lines.map(l => l.text)).toEqual(['Hello.', 'Back.']);
  expect(performanceTracks(cast, lines, spans, 2500, [], false).shots.at(-1)?.name).toBe('Wide');
  expect(performanceTracks(cast, lines, spans, 2500, [], true).shots.at(-1)?.name).toBe('Mina');
});
it.each(['[scene: ] Hi', '[scene: unknown] Hi', 'Hi [scene: Meeting room]', '[scene: Desk! No. 2] Hi'])('warns in Studio and blocks in Projects: %s', text => {
  const duplicates = [...assets, { id: 'three', name: 'desk! no. 2.webp' }];
  expect(studioScenes([text], duplicates, spans)).toMatchObject({ scenes: [], warnings: [expect.any(String)] });
  expect(prepareLine(text).spoken).toBe('Hi');
  expect(() => parsePerformance(text, cast, duplicates)).toThrow(/Line 1/);
});
it('keeps pasted scenes attached even when merging more than 50 sentences', () => {
  const lines = splitScript('Longer sentence here. '.repeat(30) + 'Hi. [scene: Desk! No. 2] Go. ' + 'Longer sentence here. '.repeat(30));
  expect(lines).toHaveLength(50);
  expect(lines.find(s => s.includes('scene'))).toMatch(/^\[scene: Desk! No\. 2\] Go\./);
});
it.each(['walk right', 'sit'])('preserves movement and forces wide while starting %s', move => {
  const lines = parsePerformance(script[0] + '\n[scene: Desk! No. 2] [camera: Mina] [ac: ' + move + '] Go.', cast, assets);
  const { tracks, shots } = performanceTracks(cast, lines, spans, 2500, [], true);
  expect(tracks[0].marks?.body?.[0].startMs).toBe(1000);
  expect(shots.at(-1)?.name).toBe('Wide');
});

it('preserves punctuation in room names and never speaks nested or escaped brackets', () => {
  const rooms = [{ id: 'one', name: 'Room__ [1].png' }];
  for (const token of ['[scene: Room__ [1].png]', '[scene: Room__ \\[1\\].png]']) {
    const text = token + ' Hello.';
    expect(splitScript(text)).toEqual([text]);
    expect(prepareLine(text).spoken).toBe('Hello.');
    expect(withoutShortDirections(text)).toBe('Hello.');
    expect(studioScenes([text], rooms, spans).scenes[0].id).toBe('one');
    expect(parsePerformance(text, cast, rooms)[0].text).toBe('Hello.');
  }
});
