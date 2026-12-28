import { useEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { Spot } from '../../shared/floor3d';
import type { Scene } from '../../shared/scene';
import { frameSize } from '../../shared/scene3d';
import type { Room3D } from '../../shared/rooms3d';
import { studioScene, type Studio3D } from '../../shared/studio3d';
import { encodedFrameMs } from '../../shared/timeline';
import type { Character3D, ExportFormat, Timeline } from '../../shared/types';
import { openPortrait, openScene } from './stage';

export const NO_3D = 'This browser can’t show 3D. Turn on hardware acceleration in its settings or try Chrome.';

/** Opens a 3D stage on its own canvas. A new canvas each time: a closed WebGL canvas can't be opened again. */
function useStage<T extends { dispose(): void }>(open: (canvas: HTMLCanvasElement) => T, inputs: unknown[]) {
  const box = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<T>();
  const [error, setError] = useState('');
  useEffect(() => {
    const canvas = document.createElement('canvas');
    let made: T;
    try { made = open(canvas); }
    catch { setError(NO_3D); return; }
    setError('');
    box.current!.replaceChildren(canvas);
    setStage(made);
    return () => { setStage(undefined); made.dispose(); canvas.remove(); };
  }, inputs);
  return { box, stage, error };
}

const sharpness = () => Math.min(2, window.devicePixelRatio || 1);

export default function Scene3D({ scene, ms }: { scene: Scene; ms: number }) {
  const { box, stage, error } = useStage(canvas => openScene(canvas, scene, 960 * sharpness(), 540 * sharpness()), [scene]);
  useEffect(() => { stage?.draw(ms); }, [stage, ms]);
  return <>{error && <p role="alert">{error}</p>}<div className="stage-3d" ref={box} role="img" aria-label="3D scene" /></>;
}

/** The home page's scene: follows the audio element, or breathes on its own until there is one. */
export function LiveScene3D({ studio, rooms, timeline, audioRef, aspect }: { studio: Studio3D; rooms: Room3D[]; timeline: Timeline | null; audioRef: RefObject<HTMLAudioElement>; aspect: ExportFormat['aspect'] }) {
  const scene = useMemo(() => studioScene(studio, timeline, rooms), [studio, timeline, rooms]);
  const [w, h] = frameSize(aspect), size = sharpness() / 2;
  const { box, stage, error } = useStage(canvas => openScene(canvas, scene, w * size, h * size), [aspect]);
  useEffect(() => {
    if (!stage) return;
    stage.update(scene);
    let raf = 0, shown = -1;
    const tick = () => {
      const audio = timeline && audioRef.current;
      const ms = encodedFrameMs(timeline ? audio?.ended ? scene.durationMs : (audio?.currentTime ?? 0) * 1000 : performance.now() % scene.durationMs, scene.durationMs);
      if (ms !== shown) stage.draw(shown = ms); // nothing new to draw while paused
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [stage, scene, timeline, audioRef]);
  return <>{error && <p role="alert">{error}</p>}<div className="live-3d" ref={box} role="img" aria-label="3D preview" /></>;
}

const STEP: Record<string, Spot> = { ArrowLeft: { x: -.1, z: 0 }, ArrowRight: { x: .1, z: 0 }, ArrowUp: { x: 0, z: -.1 }, ArrowDown: { x: 0, z: .1 } };

/** People in a place, breathing, before there is a script. The handles are everyone in order, then places on the floor (`at`). */
export function Cast3D({ scene, handles, onMove }: {
  scene: Scene; handles: { name: string; at?: Spot }[];
  /** Dropped with the feet at `to`, or moved a step with an arrow key. */ onMove: (i: number, move: { to?: Spot; by?: Spot }) => void;
}) {
  const { box, stage, error } = useStage(canvas => openScene(canvas, scene, 960, 540), []);
  const tags = useRef<(HTMLButtonElement | null)[]>([]);
  const drag = useRef<{ i: number; x: number; y: number } | null>(null);
  useEffect(() => {
    if (!stage) return;
    stage.update(scene);
    let raf = 0;
    const tick = () => {
      stage.draw(performance.now() % scene.durationMs, !!drag.current); // a camera that steps back would pull the person along
      handles.forEach(({ at }, i) => {
        const spot = at ?? stage.feet(i), tag = tags.current[i];
        if (!spot || !tag) return;
        const [x, y] = stage.onScreen(spot);
        tag.style.left = x * 100 + '%';
        tag.style.top = Math.min(.97, y) * 100 + '%';
      });
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [stage, scene, handles]);
  const where = (e: PointerEvent<HTMLElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const grab = (e: PointerEvent<HTMLElement>) => {
    if (!stage || e.button) return;
    const [x, y] = where(e), tag = tags.current.findIndex(t => t?.contains(e.target as Node)), i = tag >= 0 ? tag : stage.personAt(x, y);
    const spot = handles[i]?.at ?? stage.feet(i);
    if (i < 0 || !spot) return;
    const [fx, fy] = stage.onScreen(spot);
    drag.current = { i, x: x - fx, y: y - fy }; // hold them where they were picked up
    e.currentTarget.setPointerCapture(e.pointerId);
    tags.current[i]?.focus({ preventScroll: true });
    e.preventDefault();
  };
  const move = (e: PointerEvent<HTMLElement>) => {
    const held = drag.current;
    if (!held || !stage) return;
    const [x, y] = where(e), to = stage.floorAt(Math.max(.02, Math.min(.98, x - held.x)), Math.min(.98, y - held.y));
    if (to) onMove(held.i, { to: { x: to.x, z: Math.max(-1.9, to.z) } });
  };
  const drop = () => { drag.current = null; };
  return <>{error && <p role="alert">{error}</p>}
    <div className="stage-3d placing" onPointerDown={grab} onPointerMove={move} onPointerUp={drop} onPointerCancel={drop}>
      <div ref={box} role="img" aria-label="Your people in the background" />
      {handles.map(({ name, at }, i) => <button type="button" key={i} ref={el => { tags.current[i] = el; }} className={'place-tag' + (at ? ' spot' : '')}
        aria-label={'Move ' + (name || 'this person')} title="Drag, or use the arrow keys" onKeyDown={e => { if (STEP[e.key]) { e.preventDefault(); onMove(i, { by: STEP[e.key] }); } }}>{name || '?'}</button>)}
    </div></>;
}

export function Portrait3D({ character }: { character: Character3D }) {
  const { box, stage, error } = useStage(canvas => openPortrait(canvas, 420 * sharpness(), 560 * sharpness()), []);
  const [turn, setTurn] = useState(0);
  useEffect(() => { stage?.draw(character, turn); }, [stage, character, turn]);
  return <div className="portrait-3d">
    {error && <p role="alert">{error}</p>}
    <div ref={box} role="img" aria-label="3D character" />
    <label className="field">Turn around <input type="range" min={-Math.PI} max={Math.PI} step={.05} value={turn} onChange={e => setTurn(Number(e.target.value))} /></label>
  </div>;
}
