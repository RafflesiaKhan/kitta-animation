import { useEffect, useRef, useState } from 'react';
import type { Scene } from '../../shared/scene';
import type { Character3D } from '../../shared/types';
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
