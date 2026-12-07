import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { CharacterView } from '../../shared/character/CharacterView';
import { STARTERS } from '../../shared/character/starters';
import { SceneView } from '../../shared/SceneView';
import { StudioFrame } from '../../shared/StudioFrame';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { performancePose } from '../../shared/svg-rig-eval';
import type { SvgRigCharacter } from '../../shared/svg-rig';
import type { AnyCharacter, ArtCharacter, FrameState, Timeline } from '../../shared/types';

const pack = fixturePack();
const haru: SvgRigCharacter = { kind: 'svg-rig', id: 'haru', name: 'Haru', packVersion: 1, pack, framing: 'full', view: 'back' };
const rest: FrameState = { expression: 'neutral', gesture: 'none', gestureProgress: 0, mouth: 'X', bob: 0, blink: false };
const walk: FrameState = { ...rest, stageX: 0.8, facing: 'right', body: { action: 'walk', progress: 0.25, durationMs: 1000 } };
const talk = { gesture: 'explain', gestureProgress: 0.5 };
const pose = (frame: FrameState) => performancePose(pack, pack.views['profile-right'], frame);
const draw = (config: AnyCharacter, frame: FrameState) => renderToStaticMarkup(<CharacterView config={config} frame={frame} />);
const studio = (character: AnyCharacter, frame: FrameState, flip = false) => renderToStaticMarkup(<StudioFrame character={character} frame={frame} width={1000} height={500} placement={{ x: 0.3, bottom: 0, scale: 1, flip }} background={{ kind: 'transparent' }} />);
const transform = (markup: string, part: string) => markup.match(new RegExp('data-part="' + part + '" transform="([^"]+)"'))?.[1];

it.each(['walk', 'run', 'tiptoe'] as const)('uses the travel profile and %s leg clip, then returns to the chosen view', (action) => {
  const frame = { ...walk, body: { ...walk.body!, action, durationMs: pack.actions[action].durationMs } };
  const expected = draw({ ...haru, view: 'profile-right' }, { ...rest, gesture: action, gestureProgress: 0.25 });
  expect(draw(haru, frame) === expected).toBe(true);
  expect(Math.abs(pose(frame)['leg-left']?.rotate ?? 0)).toBeGreaterThan(5);
  expect(draw(haru, { ...rest, stageX: 0.8 }) === draw(haru, rest)).toBe(true);
});

it.each(['explain', 'celebrate', 'lookDown', 'shrug'])('keeps walking legs and hips under %s', (gesture) => {
  const gestureFrame = { ...rest, gesture, gestureProgress: 0.5, expression: 'furious', mouth: 'D' } as const;
  const combined = pose({ ...walk, ...gestureFrame, body: walk.body });
  const bodyOnly = pose({ ...walk, expression: 'furious' });
  expect(combined['leg-left']?.rotate).toBe(18);
  expect(combined.body).toEqual(bodyOnly.body);
  expect(combined['arm-right']).toEqual(pose(gestureFrame)['arm-right']);
  if (gesture === 'lookDown') expect(combined.head.y).toBeGreaterThan(30);
  expect(combined.mouth.variant).toBe('D');
  expect(combined['brow-right']).toEqual(bodyOnly['brow-right']);
});

it('lowers the body while seated and holds a gesture over the lap', () => {
  const seated = pose({ ...rest, ...talk, body: { action: 'seated', progress: 0.5, durationMs: 2000 } });
  expect(Math.abs(seated.body.y! - 150)).toBeLessThanOrEqual(5);
  expect(seated['forearm-right']).toEqual(pose({ ...rest, ...talk })['forearm-right']);
});

it('moves free forearms on directed speech beats, preserving legacy and gesture poses', () => {
  const arm = (beat: number, patch: Partial<FrameState>) => pose({ ...rest, stageX: 0.5, talk: 1, beat, ...patch })['forearm-right']?.rotate ?? 0;
  expect(Math.abs(arm(1, {}) - arm(0, {}))).toBe(8);
  expect(Math.abs(arm(1, { talk: 0.5 }) - arm(0, {}))).toBe(4);
  for (const patch of [talk, { talk: 0 }, { stageX: undefined }]) expect(arm(1, patch)).toBe(arm(0, patch));
});

it('places the character at stageX and preserves its world-facing direction through a flip', () => {
  expect(studio(haru, walk)).toContain('translate(600 100)');
  const flipped = studio(haru, walk, true);
  expect(flipped).toContain('translate(1000 100) scale(-1 1)');
  const localLeft = draw({ ...haru, view: 'profile-left' }, { ...rest, gesture: 'walk', gestureProgress: 0.25 });
  expect(flipped.includes(localLeft.replace('width="1000" height="1000"', 'width="400" height="400"'))).toBe(true);
});

it('samples scene actors from their own start position', () => {
  const timeline: Timeline = { durationMs: 2000, cues: [], lines: [], marks: { expressions: [], actions: [], body: [
    { startMs: 0, endMs: 1000, state: 'walk', fromX: 0.5, toX: 0.8, by: 0.3 },
  ] } };
  const stage = (ms: number) => renderToStaticMarkup(<SceneView scene={{ title: 'scene', audioId: '', background: 'set.png', durationMs: 2000,
    shots: [{ startMs: 0, name: 'wide', zoom: 1, focusX: 0.5, focusY: 0.5 }],
    actors: [{ id: 'actor', character: haru, x: 0.25, scale: 1, idleOffsetMs: 120, timeline }] }} ms={ms} />);
  expect(stage(516) === stage(500)).toBe(true);
  expect(stage(534) === stage(500)).toBe(false);
  expect(stage(500)).toContain('data-actor="actor" transform="translate(336 216)"');
});

it('uses the existing starter stride independently from gesturing arms', () => {
  const kit = { ...STARTERS.kit, framing: 'full' as const };
  const oldWalk = draw(kit, { ...rest, gesture: 'starterWalk', gestureProgress: 0.25, gestureDurationMs: 1000 });
  expect(draw(kit, walk) === oldWalk).toBe(true);
  const legs = (s: string) => s.match(/data-part="legs".*?data-part="character"/)?.[0];
  const combined = draw(kit, { ...walk, ...talk });
  expect(legs(combined) === legs(oldWalk)).toBe(true);
  for (const side of ['left', 'right']) expect(transform(combined, 'arm-' + side)).toBe(transform(draw(kit, { ...rest, ...talk }), 'arm-' + side));
});

it('moves painted art without changing the picture and uses standing face fallbacks for sit', () => {
  const art: ArtCharacter = { kind: 'art', id: 'paint', name: 'Pic', prompt: '', style: '', images: { angry: { file: 'angry.png', mouth: null } } };
  const seated: FrameState = { ...rest, stageX: 0.8, expression: 'furious', body: { action: 'seated', progress: 0.5, durationMs: 2000 } };
  expect(studio(art, walk)).toContain('translate(600 100)');
  for (const config of [art, STARTERS.kit]) expect(draw(config, seated) === draw(config, { ...rest, expression: 'angry' })).toBe(true);
  expect(draw(art, seated)).toContain('angry.png');
});

it('keeps starter hips and feet on their stride while celebrating and keeps the legacy victory hop', () => {
  const kit = { ...STARTERS.kit, framing: 'full' as const };
  const cheer = { gesture: 'celebrate', gestureProgress: 0.5 };
  const walking = draw(kit, walk);
  const celebrating = draw(kit, { ...walk, ...cheer });
  expect(transform(celebrating, 'character')).toBe(transform(walking, 'character'));
  const legs = (svg: string) => svg.match(/data-part="legs".*?data-part="character"/)?.[0];
  expect(legs(celebrating)).toBe(legs(walking));
  const legacy = draw(kit, { ...rest, ...cheer });
  expect(transform(legacy, 'character')).toBe('translate(0 -30)');
  expect(transform(celebrating, 'arm-right')).toBe(transform(legacy, 'arm-right'));
});
