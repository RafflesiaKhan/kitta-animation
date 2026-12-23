import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ALL_EXPRESSIONS, ALL_GESTURES, BODY_STATES, canDraw, legacyExpression, legacyGesture, normalizeId } from '../../shared/catalog';
import { LEGACY_ACTION_IDS, parseAction, registerActions, replaceActions } from '../../shared/actions';
import { CharacterView } from '../../shared/character/CharacterView';
import { STARTERS } from '../../shared/character/starters';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { SVG_RIG_GESTURES, type SvgRigCharacter } from '../../shared/svg-rig';
import { EXPRESSIONS, type AnyCharacter, type FrameState } from '../../shared/types';
import { poseAndFace } from '../../shared/vector-avator/kitta';

const rig: SvgRigCharacter = { kind: 'svg-rig', id: 'rig', name: 'Rig', packVersion: 1, pack: fixturePack() };
const frame: FrameState = { expression: 'neutral', mouth: 'X', gesture: 'none', gestureProgress: 0.4, blink: false, bob: 0 };
const render = (config: AnyCharacter, changes: Partial<FrameState>) =>
  renderToStaticMarkup(createElement(CharacterView, { config, frame: { ...frame, ...changes } }));

describe('directed script catalog', () => {
  it('covers the rig and preserves all legacy expressions and gestures', () => {
    expect(new Set(ALL_EXPRESSIONS).size).toBe(36);
    for (const id of ALL_EXPRESSIONS) expect(EXPRESSIONS).toContain(legacyExpression(id));
    for (const id of EXPRESSIONS) expect(legacyExpression(id)).toBe(id);
    for (const id of LEGACY_ACTION_IDS) expect(legacyGesture(id)).toBe(id);
    expect(ALL_GESTURES).toEqual([...SVG_RIG_GESTURES, 'point', 'lookDown', 'celebrate']);
    expect(legacyGesture('facepalm')).toBe('think');
    expect(legacyGesture('unlisted')).toBeNull();
    expect(normalizeId('Thumbs Up')).toBe('thumbs-up');
    expect(normalizeId('  point_LEFT  ')).toBe('point-left');
    expect(normalizeId('LOOKDOWN')).toBe('lookDown');
  });
  it('lists drawable poses and travel modes by character', () => {
    expect(canDraw(rig)).toEqual({ expressions: new Set(ALL_EXPRESSIONS), gestures: new Set(ALL_GESTURES), body: new Set(BODY_STATES) });
    expect(canDraw(STARTERS.kit)).toEqual({ expressions: new Set(EXPRESSIONS), gestures: new Set(LEGACY_ACTION_IDS), body: new Set(['walk','run','tiptoe','sit']) });
    const art = canDraw({ kind: 'art', id: 'a', name: 'Art', prompt: '', style: '', images: { wave: { file: 'w.png', mouth: null } } });
    expect(art.gestures.has('wave')).toBe(true);
    expect(art.gestures.has('explain')).toBe(false);
    expect(art.gestures.has('nod')).toBe(true);
    expect(art.body.has('sit')).toBe(false);
  });
  it('maps starter faces, transitions and gestures while retaining the starter walk', () => {
    expect(render(STARTERS.kit, { expression: 'furious', fromExpression: 'crying', blend: 0.6, gesture: 'facepalm' }))
      .toBe(render(STARTERS.kit, { expression: 'angry', fromExpression: 'sad', blend: 0.6, gesture: 'think' }));
    expect(render(STARTERS.kit, { gesture: 'starterWalk' })).not.toBe(render(STARTERS.kit, {}));
    expect(render(rig, { expression: 'furious' })).not.toBe(render(rig, { expression: 'angry' }));
  });
  it('maps the actual vector pose and face and honors registered actions and their requirements', () => {
    const vector = { kind: 'vector', id: 'v', name: 'V' } as const;
    expect(poseAndFace({ ...frame, expression: 'furious', gesture: 'facepalm' }, 400))
      .toEqual(poseAndFace({ ...frame, expression: 'angry', gesture: 'think' }, 400));
    const action = parseAction({ name: 'facepalm', label: 'Custom', duration: 1, keys: [{ t: 0 }], needs: ['ears'] });
    const exact = { ...frame, gesture: 'facepalm', exactGesture: true } as const;
    const fallback = poseAndFace({ ...frame, gesture: 'think' }, 400);
    expect(poseAndFace(exact, 400)).toEqual(fallback);
    registerActions([action]);
    try {
      expect(poseAndFace(exact, 400)).toEqual(fallback);
      expect(poseAndFace({ ...frame, gesture: 'facepalm' }, 400)).not.toEqual(poseAndFace({ ...frame, gesture: 'think' }, 400));
      expect(canDraw(vector).gestures.has('facepalm')).toBe(false);
      expect(canDraw({ ...vector, capabilities: ['ears'] }).gestures.has('facepalm')).toBe(false);
      registerActions([parseAction({ ...action.json, name: 'think', play: 'hold' })]);
      expect(poseAndFace(exact, 400)).toEqual(fallback);
      expect(poseAndFace({ ...exact, gesture: 'think' }, 400)).toEqual(fallback);
      expect(poseAndFace({ ...frame, gesture: 'think' }, 400)).not.toEqual(fallback);
      expect(canDraw(vector).gestures.has('think')).toBe(true);
    } finally { replaceActions([]); }
  });
});
