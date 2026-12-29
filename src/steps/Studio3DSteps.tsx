import { useDownload } from '../useDownload';
import { useState } from 'react';
import { ROOMS_3D } from '../../shared/people3d';
import { roomChoices, type Room3D } from '../../shared/rooms3d';
import { SHOTS_3D, studioScene, type Studio3D } from '../../shared/studio3d';
import { frameSize } from '../../shared/scene3d';
import type { ExportFormat, Timeline } from '../../shared/types';
import { Icon } from '../Icon';
import { NewRoom3D } from '../NewRoom3D';
import { Person3D } from '../Person3D';
import { PlaceStage } from '../PlaceStage';
import type { Rooms3D } from '../useRooms3D';

/** Step 1 in 3D. The preview beside it shows the person, so there is no second portrait here. */
export function CharacterStep3D({ studio, onChange }: { studio: Studio3D; onChange: (studio: Studio3D) => void }) {
  return <div>
    <p className="eyebrow">Step 1</p>
    <Person3D character={studio.character} selected={studio.name} portrait={false}
      onChange={character => onChange({ ...studio, character })} onPick={(name, character) => onChange({ ...studio, name, character })} />
  </div>;
}

/** Where the scene happens and how close the camera is. */
export function RoomPanel3D({ studio, library, onChange }: { studio: Studio3D; library: Rooms3D; onChange: (studio: Studio3D) => void }) {
  return <section className="panel background-panel">
    <p className="eyebrow">Studio</p>
    <h2>Background</h2>
    <div className="tabs" role="group" aria-label="3D background">
      {roomChoices(library.rooms, studio.room).map(r => <button key={r.id} className={`tab${studio.room === r.id ? ' active' : ''}`} aria-pressed={studio.room === r.id} onClick={() => onChange({ ...studio, room: r.id, place: undefined })}>{r.name}</button>)}
    </div>
    <NewRoom3D library={library} current={studio.room} onDeleted={() => onChange({ ...studio, room: ROOMS_3D[0].id, place: undefined })} />
    <h3>Camera</h3>
    <div className="tabs" role="group" aria-label="Camera distance">
      {SHOTS_3D.map(s => <button key={s.id} className={`tab${studio.shot === s.id ? ' active' : ''}`} aria-pressed={studio.shot === s.id} onClick={() => onChange({ ...studio, shot: s.id })}>{s.name}</button>)}
    </div>
    <h3>Place</h3>
    <PlaceStage room={studio.room} rooms={library.rooms} people={[{ x: .5, groundY: .5, ...studio.place, id: 'studio', name: studio.name, character: studio.character }]} onPlace={(_id, place) => onChange({ ...studio, place })} />
  </section>;
}

const FORMATS = [['16:9', 'Landscape', 'wide'], ['9:16', 'Vertical', 'tall'], ['1:1', 'Square', 'square'], ['circle', 'Circle', 'circle']] as const;

export function ExportStep3D({ studio, rooms, timeline, audioId, aspect, onAspect }: {
  studio: Studio3D; rooms: Room3D[]; timeline: Timeline | null; audioId: string | null; aspect: ExportFormat['aspect']; onAspect: (aspect: ExportFormat['aspect']) => void;
}) {
  const [container, setContainer] = useState<'webm' | 'mov'>('webm');
  const circle = aspect === 'circle' ? container : undefined;
  const [progress, setProgress] = useState<number | null>(null);
  const download = useDownload({ studio, rooms, timeline, audioId, aspect, circle });
  const [error, setError] = useState<string | null>(null);
  const exporting = progress !== null, ready = timeline !== null && audioId !== null;
  const [width, height] = frameSize(aspect);
  const start = async () => {
    if (!timeline || !audioId) return;
    setError(null);
    download.clear();
    setProgress(0);
    try {
      const { renderStudio3D } = await import('../three/render');
      const file = await renderStudio3D(studioScene(studio, timeline, rooms), audioId, width, height, setProgress, circle);
      download.ready(file);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setProgress(null); }
  };
  return <div>
    <p className="eyebrow">Step 4</p>
    <h2>Export</h2>
    <div className="formats" role="group" aria-label="Aspect ratio">
      {FORMATS.map(([id, label, shape]) => <button key={id} className={`format${aspect === id ? ' active' : ''}`} aria-pressed={aspect === id} disabled={exporting} onClick={() => onAspect(id)}>
        <span className={'shape ' + shape} /><span><strong>{label}</strong> <span className="hint">{id === 'circle' ? '1:1 alpha' : id}</span></span></button>)}
    </div>
    {circle && <div className="formats" role="group" aria-label="Transparent container">
      {([['webm', 'WebM', 'Browsers, CapCut, DaVinci Resolve'], ['mov', 'MOV, ProRes 4444', 'Premiere, Final Cut, After Effects']] as const).map(([id, label, apps]) =>
        <button key={id} className={`format${container === id ? ' active' : ''}`} aria-pressed={container === id} disabled={exporting} onClick={() => setContainer(id)}><span><strong>{label}</strong><span className="hint"> {apps}</span></span></button>)}
    </div>}
    <dl className="facts">
      <div><dt>Character</dt><dd>{studio.name}</dd></div>
      <div><dt>Length</dt><dd>{timeline ? `${Math.round(timeline.durationMs / 1000)} s` : 'No voiceover yet'}</dd></div>
      <div><dt>Size</dt><dd>{width} × {height}</dd></div>
      <div><dt>File</dt><dd>{circle === 'mov' ? 'MOV' : circle ? 'WebM' : 'MP4'}</dd></div>
    </dl>
    <p><button className="btn" disabled={!ready || exporting} onClick={start}>Export video</button>
      {!ready && <span className="hint"> Add a voiceover first</span>}</p>
    {exporting && <div className="progress-card">
      <div><span>Rendering… keep this page open</span> <span>{Math.round(progress * 100)}%</span></div>
      <progress value={Math.round(progress * 100)} max={100} aria-label="Export progress" />
    </div>}
    {download.url && <p><a className="btn" href={download.url} download={'kitta-3d.' + (circle ?? 'mp4')}><Icon name="download" /> Download video</a></p>}
    {error && <p role="alert" className="error">{error}</p>}
  </div>;
}
