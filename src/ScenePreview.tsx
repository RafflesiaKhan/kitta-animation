import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { parsePerformance, type Performance } from '../shared/performance';
import { encodedFrameMs, FPS } from '../shared/timeline';
import { cameraAt, type Scene } from '../shared/scene';
import { SceneView } from '../shared/SceneView';
import { missingActions } from '../shared/actions';
import { useRoomImages } from './SceneMenu';
import { getScene } from './api';

const Scene3D = lazy(() => import('./three/Scene3D'));

// Plays a saved scene with its sound. As in Preview, the <audio> element is the only clock, read every animation
// frame; unlike Preview, a paused scene holds still, so it can be compared with a frame of the exported video.
export function ScenePreview({ name }: { name: string }) {
  const [scene, setScene] = useState<Scene | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getScene(name).then(setScene, (e: Error) => setError(e.message));
  }, [name]);

  if (error) return <div className="preview" role="alert">{error}</div>;
  if (!scene) return <div className="preview">Loading scene…</div>;
  return <ScenePlayer scene={scene} audioUrl={'/api/audio/' + scene.audioId} />;
}

export function ScenePlayer({ scene, audioUrl, performance: script }: {
  scene: Scene; audioUrl: string | null; performance?: Performance;
}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [ms, setMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const loading = useRoomImages(scene.space === '3d' ? undefined : scene.scenes, scene.pictures);
  const lines = useMemo(() => script ? parsePerformance(script.script, script.cast,
    [...new Map(scene.scenes?.map(c => [c.id, c])).values()], script.spots) : [], [script, scene.scenes]);
  const frame = script ? encodedFrameMs(ms, scene.durationMs) : ms;
  const active = script?.spans.findIndex(s => s.startMs <= frame && s.endMs > frame) ?? -1;
  const name = (id: string | null) => script?.cast.find(c => c.id === id)?.name ?? 'Narrator';
  function seek(time: number) {
    if (audioRef.current) audioRef.current.currentTime = time / 1000;
    setMs(time);
  }
  function seekLine(startMs: number) {
    // Audio clocks may truncate a fractional frame boundary back into the preceding shot.
    const firstFrame = Math.ceil(startMs * FPS / 1000);
    seek(Math.ceil(firstFrame * 1000 / FPS) + 1);
  }
  useEffect(() => {
    if (loading || (!playing && !audioUrl)) return;
    let raf = 0;
    let last = window.performance.now();
    const tick = (now: number) => {
      const delta = Math.max(0, now - last);
      last = now;
      if (audioRef.current) setMs(audioRef.current.currentTime * 1000);
      else setMs(time => Math.min(scene.durationMs - 1, time + delta));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scene, playing, audioUrl, loading]);
  useEffect(() => {
    if (!audioUrl && ms >= scene.durationMs - 1) setPlaying(false);
  }, [ms, audioUrl, scene.durationMs]);

  return (
    <div className="preview">
      {[...new Set(scene.actors.flatMap(a => missingActions(a.timeline)))].map(id =>
        <p role="alert" key={id}>{id} is unavailable. Preview and export will skip this action.</p>)}
      <div className="preview-head"><span>{scene.title}</span><span className="ready">{cameraAt(scene, frame).name}</span></div>
      {scene.space === '3d' ? <Suspense fallback={<p role="status">Loading 3D…</p>}><Scene3D scene={scene} ms={ms} /></Suspense>
        : <SceneView scene={scene} ms={ms} width={960} height={540} />}
      {loading ? <p role="status">{loading}</p> : audioUrl ? <audio ref={audioRef} src={audioUrl} controls onPlay={() => setPlaying(true)}
        onPause={e => { setPlaying(false); setMs(e.currentTarget.currentTime * 1000); }}
        onSeeked={e => setMs(e.currentTarget.currentTime * 1000)} /> : <>
        {script && <button className="pill" onClick={() => {
          if (ms >= scene.durationMs - 1) setMs(0);
          setPlaying(!playing);
        }}>{playing ? 'Pause' : 'Play rehearsal'}</button>}
        <label className="scene-scrub">
        Scene time <input type="range" min={0} max={scene.durationMs - 1} value={ms}
          onChange={event => seek(Number(event.target.value))} />
      </label></>}
      {script && <>
        <div className="perf-track" aria-label="Dialogue timeline">
          {script.spans.map(({ startMs, endMs }, i) => <button key={i} disabled={!!loading} style={{ flexGrow: endMs - startMs }}
            title={lines[i].text} aria-current={i === active} onClick={() => seekLine(startMs)}>
            <span>{(startMs / 1000).toFixed(3)}s</span>{name(lines[i].actor)}</button>)}
        </div>
        <div className="perf-caption">{active < 0 ? '· · ·' : <>
          <strong>{name(lines[active].actor)}</strong> {lines[active].text}
          <div>{lines[active].cues.map(c => name(c.target) + ' · ' + c.phrase + ' ' + Math.round(c.at * 100) + '%').join('  /  ')}</div>
        </>}</div>
      </>}
    </div>
  );
}
