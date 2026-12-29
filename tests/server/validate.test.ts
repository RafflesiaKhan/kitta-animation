import { describe, it, expect } from 'vitest';
import { validateExport, validScriptLine } from '../../server/validate';
import { STARTERS } from '../../shared/character/starters';

const { name: _n, ...character } = STARTERS.kit;
const format = { aspect: '16:9', transparent: false };
const marks = {
  expressions: [{ startMs: 0, expression: 'neutral' }, { startMs: 300, expression: 'happy' }],
  actions: [{ startMs: 0, endMs: 500, gesture: 'wave' }, { startMs: 500, endMs: 1000, gesture: 'nod' }],
};
const withMarks = (m: unknown) => ({ character, format, timeline: { durationMs: 1000, cues: [], lines: [], marks: m } });

describe('validateExport marks', () => {
  it('accepts well-formed marks and keeps them', () => {
    expect(validateExport(withMarks(marks))?.timeline.marks).toEqual(marks);
    const ended = { ...marks, expressions: [{ startMs: 0, expression: 'neutral' }, { startMs: 300, endMs: 500, expression: 'happy' }, { startMs: 500, expression: 'sad' }] };
    expect(validateExport(withMarks(ended))?.timeline.marks).toEqual(ended);
    expect(validateExport({ character, format, timeline: { durationMs: 1000, cues: [], lines: [] } })).not.toBeNull();
  });
  it('accepts a bounded relative peak on point-up only', () => {
    const request = (peakAt: unknown, gesture = 'point-up') =>
      withMarks({ ...marks, actions: [{ startMs: 0, endMs: 1000, gesture, peakAt }] });
    expect(validateExport(request(0.31))?.timeline.marks?.actions[0]).toHaveProperty('peakAt', 0.31);
    for (const value of [0, -0.5, 1, NaN, '0.2']) expect(validateExport(request(value))).toBeNull();
    expect(validateExport(request(0.3, 'wave'))).toBeNull();
  });
  it.each([
    ['unknown expression', { ...marks, expressions: [{ startMs: 0, expression: 'not-a-face' }] }],
    ['first expression not at 0', { ...marks, expressions: [{ startMs: 100, expression: 'happy' }] }],
    ['unsorted expressions', { ...marks, expressions: [{ startMs: 0, expression: 'happy' }, { startMs: 500, expression: 'sad' }, { startMs: 400, expression: 'sad' }] }],
    ['gesture none', { ...marks, actions: [{ startMs: 0, endMs: 500, gesture: 'none' }] }],
    ['unknown gesture', { ...marks, actions: [{ startMs: 0, endMs: 500, gesture: 'dance' }] }],
    ['overlapping actions', { ...marks, actions: [{ startMs: 0, endMs: 600, gesture: 'wave' }, { startMs: 500, endMs: 900, gesture: 'nod' }] }],
    ['empty clip', { ...marks, actions: [{ startMs: 500, endMs: 500, gesture: 'wave' }] }],
    ['clip past the end', { ...marks, actions: [{ startMs: 500, endMs: 1200, gesture: 'wave' }] }],
    ['expression ending before it starts', { ...marks, expressions: [{ startMs: 0, expression: 'neutral' }, { startMs: 300, endMs: 200, expression: 'happy' }] }],
    ['expression ending after the next starts', { ...marks, expressions: [{ startMs: 0, expression: 'neutral' }, { startMs: 300, endMs: 600, expression: 'happy' }, { startMs: 500, expression: 'sad' }] }],
    ['first expression ending', { ...marks, expressions: [{ startMs: 0, endMs: 500, expression: 'neutral' }] }],
    ['expression ending after the audio', { ...marks, expressions: [{ startMs: 0, expression: 'neutral' }, { startMs: 300, endMs: 1200, expression: 'happy' }] }],
    ['not an object', 'x'],
  ])('rejects %s', (_label, m) => {
    expect(validateExport(withMarks(m))).toBeNull();
  });
  it('accepts transparent MOV and rejects a container on opaque output', () => {
    const timeline = { durationMs: 1000, cues: [], lines: [] };
    expect(validateExport({ character, timeline, format: { aspect: '16:9', transparent: true, container: 'mov' } })?.format.container).toBe('mov');
    expect(validateExport({ character, timeline, format: { aspect: '16:9', transparent: false, container: 'webm' } })).toBeNull();
  });

  it('accepts a vector character with a portrait colour background', () => {
    const vector = { kind: 'vector', id: '67f5ee1f-fd95-46af-bcce-7cf4753f974e', name: 'Pearl (vector)' };
    const timeline = { durationMs: 1000, cues: [], lines: [{ text: '', startMs: 0, endMs: 1000, expression: 'neutral', gesture: 'none' }] };
    expect(validateExport({ character: vector, timeline, format: { aspect: '9:16', transparent: false }, composition: {
      background: { kind: 'color', color: '#ffffff' }, placement: { x: .5, bottom: 0, scale: 1, flip: false },
    } })).not.toBeNull();
  });

  it('requires alpha for circle exports and permits a background inside the circle', () => {
    const timeline = { durationMs: 1000, cues: [], lines: [] };
    const composition = { background: { kind: 'color', color: '#ffffff' }, placement: { x: .5, bottom: 0, scale: 1, flip: false } };
    expect(validateExport({ character, timeline, format: { aspect: 'circle', transparent: true }, composition })).not.toBeNull();
    expect(validateExport({ character, timeline, format: { aspect: 'circle', transparent: false }, composition })).toBeNull();
  });
});

it('accepts native 3D names on script and recorded lines and rejects unknown ones', () => {
  const line = { text: 'Ready?', voice: 'test', expression: 'skeptical', gesture: 'shake-head', startMs: 0, endMs: 900 };
  expect(validScriptLine(line)).toBe(true);
  expect(validScriptLine({ ...line, gesture: 'not-an-action' })).toBe(false);
  expect(validScriptLine({ ...line, expression: 'not-a-face' })).toBe(false);
  expect(validateExport({ character, format, timeline: { durationMs: 1000, cues: [], lines: [line] } })).toBeTruthy();
});
