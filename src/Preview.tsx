import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { isArt, isSvgRig, isVector } from '../shared/types';
import type { AnyCharacter, FrameState, StudioComposition, Timeline } from '../shared/types';
import { useRoomImages } from './SceneMenu';
import { sceneAt } from '../shared/scenes';
import { StudioFrame, studioDimensions } from '../shared/StudioFrame';
import { encodedFrameMs, frameAt } from '../shared/timeline';
import type { FrameSource } from '../shared/vector-avator/stage';

const IDLE: Timeline = { durationMs: 0, cues: [], lines: [] };

export interface PreviewProps {
  character: AnyCharacter;
  timeline: Timeline | null;
  audioUrl: string | null;
  status?: string;
  audioRef?: RefObject<HTMLAudioElement>; // pass one to read or move the clock from outside (the Animate timeline)
  composition?: StudioComposition;
  onComposition?: (composition: StudioComposition) => void;
  aspect?: '16:9' | '9:16' | '1:1' | 'circle';
}

// Scrub, pause and playback follow the audio. The character idles on the
// wall clock only while there is no timeline.
export function Preview({ character, timeline, audioUrl, status, audioRef: shared, composition = { background: { kind: 'transparent' }, placement: { x: .5, bottom: 0, scale: 1, flip: false } }, onComposition, aspect = '16:9' }: PreviewProps) {
  const base = composition.background;
  const cuts = timeline?.scenes;
  const loading = useRoomImages(cuts?.[0]?.startMs && base.kind === 'picture' && base.id
    ? [{ startMs: 0, id: base.id, name: base.name ?? base.id }, ...cuts] : cuts);
  const own = useRef<HTMLAudioElement>(null);
  const audioRef = shared ?? own;
  const [frame, setFrame] = useState<FrameState>(() => frameAt(IDLE, 0));
  // Vector characters also need the clock and the frames before it (their springs replay them after a scrub).
  const [clock, setClock] = useState<{ ms: number; source: FrameSource }>(() => ({ ms: 0, source: (ms) => frameAt(IDLE, ms) }));
  const stageRef = useRef<HTMLDivElement>(null);
  const dragging = useRef<{ x: number; bottom: number } | null>(null);
  const compositionRef = useRef(composition); compositionRef.current = composition;
  const callbackRef = useRef(onComposition); callbackRef.current = onComposition;
  const place = (e: globalThis.PointerEvent) => {
    const r = stageRef.current?.getBoundingClientRect();
    if (!r || !callbackRef.current) return;
    const offset = dragging.current ?? { x: 0, bottom: 0 };
    const current = compositionRef.current;
    callbackRef.current({ ...current, placement: { ...current.placement, x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width - offset.x)), bottom: Math.max(0, Math.min(1, (r.bottom - e.clientY) / r.height - offset.bottom)) } });
  };
  useEffect(() => { const move = (e: globalThis.PointerEvent) => { if (dragging.current) place(e); }; const up = () => { dragging.current = null; }; window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); }; });

  useEffect(() => {
    let raf = 0;
    const startX = composition.placement.x;
    const source = (ms: number) => frameAt(timeline ?? IDLE, ms, 0, startX, character);
    let previousMs: number | undefined;
    const tick = () => {
      const audio = audioRef.current;
      // A loaded timeline always uses the same sampling grid as export, even
      // before a body move or scene cut has been added.
      const ms = timeline
        ? encodedFrameMs(audio?.ended ? timeline.durationMs : (audio?.currentTime ?? 0) * 1000, timeline.durationMs)
        : performance.now();
      if (ms !== previousMs) {
        previousMs = ms;
        setFrame(source(ms));
        if (timeline?.scenes?.length || isVector(character)) setClock({ ms, source });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [timeline, character, composition.placement.x, audioRef]);

  // Warm the browser cache with every pose of an AI character, so the first blink or gesture doesn't flash empty.
  useEffect(() => {
    if (!isArt(character)) return;
    for (const im of Object.values(character.images)) if (im) new Image().src = `/api/characters/${character.id}/${im.file}`;
  }, [character]);

  const cut = timeline && sceneAt(timeline.scenes, clock.ms, timeline.durationMs);
  const background = cut ? { kind: 'picture' as const, id: cut.id }
    : base.kind === 'picture' && !base.id ? { kind: 'color' as const, color: '#ffffff' } : base;
  const [width, height] = studioDimensions(aspect);
  return (
    <div className="preview">
      <div className="preview-head"><span>Preview</span>{timeline && <span className="ready">Lip sync ready</span>}</div>
      <div ref={stageRef} className={`stage${aspect === '9:16' ? ' portrait' : ''}${aspect === 'circle' ? ' circle' : aspect === '1:1' ? ' square' : ''}`} style={{ aspectRatio: aspect === '16:9' ? '16 / 9' : aspect === '9:16' ? '9 / 16' : '1 / 1' }} data-testid="stage" data-starter={isArt(character) ? `art:${character.id}` : isVector(character) ? `vector:${character.id}` : isSvgRig(character) ? `svg-rig:${character.id}` : 'starter' in character ? character.starter : character.kind} onPointerDown={(e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); dragging.current = { x: (e.clientX - r.left) / r.width - composition.placement.x, bottom: (r.bottom - e.clientY) / r.height - composition.placement.bottom }; place(e.nativeEvent); }}>
        <StudioFrame character={character} frame={frame} width={width} height={height} placement={composition.placement} background={background} shape={aspect === 'circle' ? 'circle' : 'rect'}
          picture={background.kind === 'picture' ? `/api/backgrounds/${background.id}` : undefined} clockMs={clock.ms} frameSource={clock.source} />
        {status && <div className="status">{status}</div>}
      </div>
      {loading && <p role="status">{loading}</p>}
      {audioUrl && <audio ref={audioRef} src={audioUrl} controls={!loading} />}
    </div>
  );
}
