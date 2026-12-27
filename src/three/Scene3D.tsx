import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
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

/** People standing in a place, breathing, before there is a script. */
export function Cast3D({ scene }: { scene: Scene }) {
  const { box, stage, error } = useStage(canvas => openScene(canvas, scene, 960, 540), []);
  useEffect(() => {
    if (!stage) return;
    stage.update(scene);
    let raf = 0;
    const tick = () => { stage.draw(performance.now() % scene.durationMs); raf = requestAnimationFrame(tick); };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [stage, scene]);
  return <>{error && <p role="alert">{error}</p>}<div className="stage-3d" ref={box} role="img" aria-label="Your people in the background" /></>;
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
