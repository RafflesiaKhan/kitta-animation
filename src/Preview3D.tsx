import { lazy, Suspense, type RefObject } from 'react';
import type { ExportFormat, Timeline } from '../shared/types';
import type { Room3D } from '../shared/rooms3d';
import type { Studio3D } from '../shared/studio3d';

const LiveScene3D = lazy(() => import('./three/Scene3D').then(m => ({ default: m.LiveScene3D })));

/** The home page's preview in 3D. The audio element is the clock, as in the 2D preview. */
export function Preview3D({ studio, rooms, timeline, audioUrl, status, audioRef, aspect }: {
  studio: Studio3D; rooms: Room3D[]; timeline: Timeline | null; audioUrl: string | null; status?: string; audioRef: RefObject<HTMLAudioElement>; aspect: ExportFormat['aspect'];
}) {
  return <div className="preview">
    <div className="preview-head"><span>Preview</span>{timeline && <span className="ready">Lip sync ready</span>}</div>
    <div className={`stage${aspect === '9:16' ? ' portrait' : ''}${aspect === 'circle' ? ' circle' : aspect === '1:1' ? ' square' : ''}`} style={{ aspectRatio: aspect === '16:9' ? '16 / 9' : aspect === '9:16' ? '9 / 16' : '1 / 1' }} data-testid="stage" data-starter={'3d:' + studio.name}>
      <Suspense fallback={<p>Loading 3D…</p>}><LiveScene3D studio={studio} rooms={rooms} timeline={timeline} audioRef={audioRef} aspect={aspect} /></Suspense>
      {status && <div className="status">{status}</div>}
    </div>
    {audioUrl && <audio ref={audioRef} src={audioUrl} controls />}
  </div>;
}
