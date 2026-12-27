import { useEffect, useRef, useState } from 'react';
import { actionsForLibrary } from '../shared/actions';
import { floorOf, PLACE_3D, settle, toMetres } from '../shared/floor3d';
import { ROOMS_3D } from '../shared/people3d';
import { roomChoices, type Room3D } from '../shared/rooms3d';
import { EXPRESSIONS, GESTURES, is3D } from '../shared/types';
import { RIG_MOVES, ALL_EXPRESSIONS, ALL_GESTURES } from '../shared/catalog';
import { parsePerformance, type CastMember, type Performance, type PerformanceInput } from '../shared/performance';
import type { Project, ProjectScenePreview } from '../shared/projects';
import { ImportScript } from './ImportScript';
import { PlaceStage, renameSpot } from './PlaceStage';
import { SceneMenu } from './SceneMenu';
import { ScenePlayer } from './ScenePreview';
import './performance.css';

interface Props {
  /** 3D backgrounds made in Kitta. */
  rooms3D?: Room3D[];
  project: Project;
  saved?: Performance;
  preview?: ProjectScenePreview;
  busy: boolean;
  onDirty: (dirty: boolean) => void;
  onSave: (input: PerformanceInput) => void;
  onLoad: () => void;
  onRender: () => void;
  video?: string;
  /** 0..1 while a 3D video is being drawn. */
  progress?: number;
}

/** Side by side, `step` places from the middle, with the outer people slightly nearer the camera. */
export const place3D = (step: number) => ({ x: Math.max(0, Math.min(1, .5 + step * .225)), scale: 1, groundY: step ? .55 : .5, flip: false });

function draftFor(project: Project, saved?: Performance): PerformanceInput {
  if (saved) {
    const { spans, warnings, audioKey, ...draft } = saved;
    return draft;
  }
  const people = project.characters?.slice(0, 4) ?? [];
  if (project.style === '3d') return {
    cast: people.map(({ id, name }, i) => ({ ...place3D(i - (people.length - 1) / 2), id, name })),
    script: '', followSpeaker: false, backgroundAssetId: ROOMS_3D[0].id, source: 'silent', narratorId: '', recordingId: '',
  };
  return {
    cast: people.map(({ id, name }, i) => ({ id, name, x: (i + 1) / (people.length + 1), scale: .9, groundY: .97, flip: i >= people.length / 2 })),
    script: '', followSpeaker: false, backgroundAssetId: project.assets.find(a => a.kind === 'image' || a.kind === 'svg')?.id ?? '',
    source: 'silent', narratorId: '', recordingId: '',
  };
}

/** The widest gap between people already placed, so a new person doesn't stand inside someone. */
function freeSpot(cast: CastMember[]) {
  if (!cast.length) return .5;
  const spots = [...new Set([.5, .275, .725, .1625, .8375, .3875, .6125, .05, .95])];
  const room = (x: number) => Math.min(...cast.map(c => Math.abs(c.x - x)));
  return spots.find(x => room(x) > .2) ?? spots.reduce((a, b) => room(b) > room(a) ? b : a);
}

function example(cast: CastMember[]) {
  const [a, b] = cast;
  const first = '[' + a.name + '] [ac: wave] Look at this!';
  return b ? first + ' [react: ' + b.name + ', happy @50%]\n[' + b.name + '] Oh my God, this is [ex: happy] very good!'
    : first + '\n[ex: happy] This is very good!';
}

const availableActions = () => [...actionsForLibrary().filter(a=>a.supports.includes('svg-rig')).map(a=>a.name), ...ALL_GESTURES, ...RIG_MOVES, 'walk left', 'walk right', 'run right', 'tiptoe left', 'sit', 'stand'];

export function PerformanceEditor({ project, rooms3D = [], saved, preview, busy, onDirty, onSave, onLoad, onRender, video, progress }: Props) {
  const in3D = project.style === '3d';
  const actions = in3D ? [...GESTURES.filter(g => g !== 'none'), 'walk left', 'walk right', 'run right', 'tiptoe left', 'sit', 'stand'] : availableActions();
  const faces: readonly string[] = in3D ? EXPRESSIONS : ALL_EXPRESSIONS;
  const [draft, setDraft] = useState(() => draftFor(project, saved));
  const editor = useRef<HTMLTextAreaElement>(null);
  const { cast, source, script } = draft;
  const spots = draft.spots ?? [];
  const [placing, setPlacing] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftFor(project, saved));
  useEffect(() => {
    onDirty(dirty);
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, onDirty]);
  const recordings = project.assets.filter(a => a.kind === 'audio');
  const sets = in3D ? roomChoices(rooms3D, saved?.backgroundAssetId) : project.assets.filter(a => a.kind === 'image' || a.kind === 'svg');
  const update = (changes: Partial<PerformanceInput>) => setDraft(current => ({ ...current, ...changes }));
  const changeActor = (id: string, changes: Partial<CastMember>) =>
    update({ cast: cast.map(c => c.id === id ? { ...c, ...changes } : c) });
  const actorName = (id: string) => cast.find(c => c.id === id)?.name;
  let lines: ReturnType<typeof parsePerformance> = [];
  let problem = '';
  try {
    lines = parsePerformance(script, cast, sets, spots);
    if (source !== 'recording' && lines.some(l => l.start !== undefined)) problem = 'Only recordings use [at: seconds].';
    if (source === 'voices' && lines.some(l => !l.actor) && !draft.narratorId) problem = 'Select a narrator voice below.';
    if (source === 'recording' && !draft.recordingId) problem = 'Choose an audio file from Assets.';
  } catch (error) { problem = (error as Error).message; }

  function insert(tag: string) {
    const area = editor.current!;
    const start = area.selectionStart;
    const prefix = script.slice(0, start);
    const newSpeaker = !tag.includes(':') && prefix.split('\n').at(-1)?.trim();
    const space = newSpeaker ? '\n' : prefix && !/\s$/.test(prefix) ? ' ' : '';
    const before = prefix + space + '[' + tag + '] ';
    update({ script: before + script.slice(area.selectionEnd) });
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(before.length, before.length); });
  }

  return <div className="performance-editor">
    <fieldset disabled={busy}>
      <div className="perf-row"><h3>Direct a scene</h3>
        {preview && <a className="perf-jump" href="#stage">View stage ↓</a>}
        <select aria-label="Scene background" value={draft.backgroundAssetId} onChange={e => update({ backgroundAssetId: e.target.value, ...(in3D ? { cast: cast.map(({ sitting, ...c }) => ({ ...c, ...settle(floorOf(e.target.value, rooms3D), toMetres(c), !!sitting) })) } : {}) })}>
          {sets.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      <div className="perf-row"><strong>Cast</strong>
        {project.characters?.map(({ id, name }) => <label key={id}><input type="checkbox" checked={cast.some(c => c.id === id)}
          onChange={e => update({ cast: e.target.checked ? [...cast, in3D ? { ...place3D(0), id, name, x: freeSpot(cast) } : { id, name, x: .5, scale: .9, groundY: .97, flip: false }] : cast.filter(c => c.id !== id) })} /> {name}</label>)}
        {in3D && saved && <button className="pill" aria-pressed={placing} onClick={() => setPlacing(!placing)}>{placing ? 'Back to the scene' : 'Place people'}</button>}
      </div>
      <details><summary>Position &amp; rename actors</summary>
        {cast.map(c => <div className="perf-actor" key={c.id}>
          <input aria-label="Script name" maxLength={100} value={c.name} onChange={e => changeActor(c.id, { name: e.target.value })}/>
          {(['x', 'scale', 'groundY'] as const).map((field, i) => <label key={field}>{['Left / right', 'Size', in3D ? 'Nearer' : 'Ground'][i]}
            <input type="range" min={i === 1 ? .1 : in3D ? PLACE_3D[field as 'x'][0] : 0} max={i === 1 ? 2 : in3D ? PLACE_3D[field as 'x'][1] : 1} step=".01" value={c[field]}
              onChange={e => changeActor(c.id, { [field]: Number(e.target.value) })} /></label>)}
          {!in3D && <label><input type="checkbox" checked={c.flip} onChange={e => changeActor(c.id, { flip: e.target.checked })} /> Flip</label>}
        </div>)}
      </details>
      <div className="perf-row"><strong>Script</strong>
        {!script && !!cast.length && <button className="pill" onClick={() => update({ script: example(cast) })}>Try example</button>}
        <ImportScript script={script} onScript={text => update({ script: text })} />
      </div>
      <div className="perf-row">
        <select aria-label="Insert speaker" value="" onChange={e => insert(e.target.value)}><option disabled value="">+ Speaker</option>
          {cast.map(c => <option key={c.id}>{c.name}</option>)}<option>Narrator</option></select>
        <select aria-label="Insert expression" value="" onChange={e => insert('ex: ' + e.target.value)}><option disabled value="">+ Face</option>
          {faces.map(a => <option key={a}>{a}</option>)}</select>
        <select aria-label="Insert action" value="" onChange={e => insert('ac: ' + e.target.value)}><option disabled value="">+ Action</option>
          {spots.map(s => <option key={s.name}>walk to {s.name}</option>)}{actions.map(a => <option key={a}>{a}</option>)}</select>
        <select aria-label="Insert reaction" value="" onChange={e => insert('react: ' + e.target.value)}><option disabled value="">+ Reaction</option>
          {cast.map(c => <optgroup key={c.id} label={c.name}>{[...new Set([...faces, ...actions])].map(a =>
            <option key={a} value={c.name + ', ' + a}>{a}</option>)}</optgroup>)}</select>
        <SceneMenu pictures={sets} insert={name => {
          const area = editor.current!;
          const start = script.slice(0, area.selectionStart).lastIndexOf('\n') + 1;
          const before = script.slice(0, start) + '[scene: ' + name + '] ';
          update({ script: before + script.slice(start) });
          requestAnimationFrame(() => { area.focus(); area.setSelectionRange(before.length, before.length); });
        }}/>
        <select aria-label="Insert shot" value="" onChange={e => insert('camera: ' + e.target.value)}><option disabled value="">+ Shot</option>
          <option>wide</option>{in3D && <option>group</option>}{cast.map(c => <option key={c.id}>{c.name}</option>)}</select>
      </div>
      <textarea ref={editor} aria-label="Episode script" rows={7} maxLength={30000} value={script}
        placeholder={'[' + (cast[0]?.name || 'Name') + '] Oh my God, this is [ex: happy] very good!'}
        onChange={e => update({ script: e.target.value })} />
      <small>One speech per line. Brackets direct the scene and stay out of the voiceover.</small>
      {lines.some(l => l.cues.length > 0) && <details><summary>Adjust cue timing</summary>
        <small>Timing follows text position until you set a percentage of the spoken line.</small>
        {lines.flatMap((l, i) => [...l.cues].sort((a,b) => a.offset - b.offset).map((cue, j) => {
          const tag = cue.token!.slice(0, -1).trimEnd().replace(/\s+@[\d.]+%$/, '');
          const move = (timing: string) => update({ script: script.slice(0, cue.offset) + tag + timing + ']' + script.slice(cue.offset + cue.length) });
          return <div className="perf-row" key={i + '-' + j}>
            <label>{i+1} · {actorName(cue.target)} · {cue.phrase}
              <input type="range" min="0" max="100" value={Math.round(cue.at * 100)} onChange={e => move(' @' + e.target.value + '%')} />
            </label>{Math.round(cue.at * 100)}% <button className="pill" onClick={() => move('')}>Auto</button>
          </div>;
        }))}
      </details>}
      <label><input type="checkbox" checked={draft.followSpeaker} onChange={e => update({ followSpeaker: e.target.checked })}/> Follow the speaker with the camera</label>
      <div className="perf-row"><strong>Sound</strong>
        <select aria-label="Scene sound" value={source} onChange={e => update({ source: e.target.value as PerformanceInput['source'] })}>
          <option value="silent">Silent rehearsal</option><option value="recording">Project recording</option><option value="voices">Cast voices</option>
        </select>
        {source === 'recording' && <select aria-label="Recording" value={draft.recordingId} onChange={e => update({ recordingId: e.target.value })}>
          <option value="">Choose audio</option>{recordings.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select>}
        {source === 'voices' && lines.some(l => !l.actor) && <select aria-label="Narrator voice" value={draft.narratorId} onChange={e => update({ narratorId: e.target.value })}>
          <option value="">Narrator voice</option>{project.characters?.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}
      </div>
      <small>{source === 'recording' ? 'Import a voiceover in Assets. Add [at: 2.45] to mark a line start in seconds. Missing starts are estimated from the pauses.'
        : source === 'voices' ? 'Saving sends dialogue to configured voice providers and may cost credits. Visual edits reuse unchanged speech.'
        : 'Estimated pacing with silent mouths. Add audio for lip sync.'}</small>
      {!!problem && !!script && <p role="alert" className="error">{problem}</p>}
      <div className="perf-row">
        <button className="btn" disabled={!!problem} onClick={() => { setPlacing(false); onSave(draft); }}>{source === 'voices' ? 'Generate voices & save' : 'Save & preview'}</button>
        {saved && dirty && <button className="pill" onClick={() => update(draftFor(project, saved))}>Discard edits</button>}
      </div>
    </fieldset>
    <aside id="stage">
      {in3D && (placing || !saved) && !!cast.length ? <PlaceStage room={draft.backgroundAssetId} rooms={rooms3D}
        people={cast.flatMap(c => { const character = project.characters?.find(p => p.id === c.id)?.character; return character && 'kind' in character && is3D(character) ? [{ ...c, character }] : []; })}
        onPlace={(id, place) => changeActor(id, { sitting: undefined, ...place })}
        spots={spots} onSpots={(next, renamed) => update({ spots: next.length ? next : undefined, ...(renamed ? { script: renameSpot(script, renamed) } : {}) })} />
      : preview && saved ? <>
        <ScenePlayer scene={preview.scene} audioUrl={preview.audioUrl} performance={saved}/>
        {saved.warnings.map(w => <p key={w}>{w}</p>)}
        {dirty ? <p>Showing the saved version. Save your changes to update the preview and export.</p>
          : <div className="perf-row"><button className="btn" disabled={busy} onClick={onRender}>Render scene</button>
            {progress !== undefined && <span role="status">Making your video… {Math.round(progress * 100)}%</span>}
            {video && <a className="btn secondary" href={video} download="scene.mp4">Download MP4</a>}</div>}
      </> : saved ? <button className="btn secondary" disabled={busy} onClick={onLoad}>Load saved scene</button>
        : <div className="perf-empty">
          {!in3D && <img alt="Selected set" src={'/api/projects/' + project.id + '/assets/' + draft.backgroundAssetId}/>}
          <p>Choose your cast and add dialogue. Save a rehearsal to see the action {in3D ? 'in 3D' : 'on this set'}.</p>
        </div>}
    </aside>
  </div>;
}
