import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lessonScript } from '../shared/lesson';
import { character3DFrom, STARTERS_3D } from '../shared/people3d';
import { parsePerformance, type PerformanceInput } from '../shared/performance';
import type { Project, ProjectVoice } from '../shared/projects';
import { roomChoices } from '../shared/rooms3d';
import type { Scene } from '../shared/scene';
import { IDLE_3D } from '../shared/studio3d';
import type { Character3D, Timeline } from '../shared/types';
import { createEpisode, importProjectAsset, savePerformance, saveProjectCharacter } from './api';
import { ImportScript } from './ImportScript';
import { NewRoom3D } from './NewRoom3D';
import { place3D } from './PerformanceEditor';
import { PersonTiles } from './Person3D';
import type { Rooms3D } from './useRooms3D';
import { VoiceFields } from './VoiceFields';

const Cast3D = lazy(() => import('./three/Scene3D').then(m => ({ default: m.Cast3D })));

interface Someone { look: string; name: string; /** What the script calls them. */ tag: string; character: Character3D }
const starter = (look: string): Someone => ({ look, name: look, tag: look, character: STARTERS_3D.find(s => s.name === look)!.character });
/** Two people get room to gesture without touching each other. */
const spot = (i: number, count: number) => place3D((i - (count - 1) / 2) * (count === 2 ? 1.4 : 1));
// A woman and a man first; the rest only show when asked for.
const FIRST = ['Nina', 'Milo', 'Ira', 'Rohan'];
const SOUNDS = [['recording', 'Upload a voiceover'], ['voices', 'Give each person a voice'], ['silent', 'No sound yet']] as const;
const WAITING: Timeline = { ...IDLE_3D, marks: { expressions: [{ startMs: 0, expression: 'happy' }], actions: [] } };
// Uploading or going silent never uses this voice, but a saved character needs one.
const NO_VOICE: ProjectVoice = { provider: 'voicestudio', voice: 'default', engine: '', speaker: '', variability: 'steady' };

/** One page from nothing to a scene: who, where, what they say. Everything it saves can be changed later in the other tabs. */
export function SceneSetup3D({ project, rooms, busy, onProject, onMake }: {
  project: Project; rooms: Rooms3D; busy: boolean; onProject: (project: Project) => void;
  /** Runs the save and opens the episode whose id it returns. */
  onMake: (make: () => Promise<string>) => void;
}) {
  const [people, setPeople] = useState(() => FIRST.map(starter));
  const [count, setCount] = useState(2);
  const choices = roomChoices(rooms.rooms);
  const [picked, setPicked] = useState(choices[0].id);
  useEffect(() => { if (rooms.fresh) setPicked(rooms.fresh); }, [rooms.fresh]);
  const room = choices.some(r => r.id === picked) ? picked : choices[0].id;
  const [script, setScript] = useState('');
  const [source, setSource] = useState<PerformanceInput['source']>('recording');
  const [file, setFile] = useState<File>();
  const voices = useRef<(HTMLFormElement | null)[]>([]);
  // What an earlier try already saved, so trying again doesn't save it twice.
  const saved = useRef<{ file?: File; recordingId?: string; episodeId?: string }>({});
  const shown = people.slice(0, count);
  const place = (i: number) => spot(i, count);
  const change = (i: number, next: Partial<Someone>) => setPeople(now => now.map((p, k) => k === i ? { ...p, ...next } : p));
  /** Names in the script follow the person, except while the name is empty or someone else's. */
  function rename(i: number, name: string, next: Partial<Someone> = {}) {
    const { tag } = people[i], to = name.trim();
    if (!to || people.some((p, k) => k !== i && p.tag.toLowerCase() === to.toLowerCase())) return change(i, { ...next, name });
    setScript(now => now.replace(/\[(\s*(?:(?:camera|react|reaction)\s*:\s*)?)([^\[\],]+?)(?=\s*[\],])/gi, (all, lead, who) => who === tag ? '[' + lead + to : all));
    change(i, { ...next, name, tag: to });
  }

  const scene = useMemo<Scene>(() => ({ space: '3d', title: 'New scene', audioId: '', durationMs: IDLE_3D.durationMs, background: room, rooms: rooms.rooms,
    shots: [{ startMs: 0, name: 'Wide', zoom: 1, focusX: .5, focusY: .5 }],
    actors: people.slice(0, count).map((p, i) => ({ ...spot(i, count), id: String(i), character: p.character, idleOffsetMs: i * 1379, timeline: WAITING })),
  }), [people, count, room, rooms.rooms]);

  let problem = '';
  try {
    const lines = parsePerformance(script, shown.map((p, i) => ({ ...place(i), id: String(i), name: p.name.trim() })), choices);
    if (source === 'recording' && !file) problem = 'Choose your voiceover file.';
    else if (source !== 'recording' && lines.some(l => l.start !== undefined)) problem = 'Only recordings use [at: seconds].';
    else if (source === 'voices' && lines.some(l => !l.actor)) problem = 'Give every line to one of your people. You can add a narrator later.';
  } catch (error) { problem = script.trim() ? (error as Error).message : 'Write the script, or use the sample.'; }

  async function make(): Promise<string> {
    let current = project;
    const cast: PerformanceInput['cast'] = [];
    for (const [i, { name: typed, character }] of shown.entries()) {
      const name = typed.trim(), look = JSON.stringify(character3DFrom(character)); // in the order the server saves it
      const form = source === 'voices' && voices.current[i];
      const data = form && new FormData(form);
      const voice = data ? { provider: data.get('provider') as ProjectVoice['provider'], voice: String(data.get('voice')), engine: String(data.get('engine')),
        speaker: String(data.get('speaker')), variability: data.get('variability') as ProjectVoice['variability'] } : NO_VOICE;
      const same = current.characters?.find(c => c.name === name && JSON.stringify(c.character) === look && !cast.some(m => m.id === c.id)
        && (!data || JSON.stringify(c.voice) === JSON.stringify(voice)));
      if (!same) onProject(current = await saveProjectCharacter(project.id, { name, anchorY: 1, character, voice }));
      cast.push({ ...place(i), id: (same ?? current.characters!.at(-1)!).id, name });
    }
    if (source === 'recording' && saved.current.file !== file) {
      const data = new FormData();
      data.set('media', file!);
      onProject(current = await importProjectAsset(project.id, data));
      saved.current = { ...saved.current, file, recordingId: current.assets.at(-1)!.id };
    }
    saved.current.episodeId ??= (await createEpisode(project.id, 'Scene ' + (project.episodes.length + 1))).id;
    await savePerformance(project.id, saved.current.episodeId, { script, cast, backgroundAssetId: room, source, narratorId: '', followSpeaker: false,
      recordingId: source === 'recording' ? saved.current.recordingId! : '' }, null);
    return saved.current.episodeId;
  }

  return <fieldset className="scene-setup" disabled={busy}>
    <div>
    <section>
      <h3>1. How many people?</h3>
      <div className="tabs" role="group" aria-label="How many people">
        {FIRST.map((_, i) => <button type="button" key={i} className={'tab' + (count === i + 1 ? ' active' : '')} aria-pressed={count === i + 1} onClick={() => setCount(i + 1)}>{i + 1}</button>)}
      </div>
    </section>
    <section>
      <h3>2. Who are they?</h3>
      {shown.map((p, i) => <details key={i} open={count < 3 || undefined}><summary>Person {i + 1}: {p.name || 'no name'}</summary>
        <label className="field">Name in the script <input value={p.name} maxLength={100} onChange={e => rename(i, e.target.value)} /></label>
        {/* Offer the ready-made name, but keep one the user typed. */}
        <PersonTiles selected={p.look} onPick={(look, character) => rename(i, p.name === p.look ? look : p.name, { look, character })} />
      </details>)}
      <p className="hint">You can change hair, clothes and body in Characters later.</p>
    </section>
    <section>
      <h3>3. Where are they?</h3>
      <div className="tabs" role="group" aria-label="Background">
        {choices.map(r => <button type="button" key={r.id} className={'tab' + (room === r.id ? ' active' : '')} aria-pressed={room === r.id} onClick={() => setPicked(r.id)}>{r.name}</button>)}
      </div>
      <NewRoom3D library={rooms} current={room} />
    </section>
    <section>
      <h3>4. What do they say?</h3>
      <div className="perf-row">
      {count === 2 && <button type="button" className="btn secondary" onClick={() => {
        if (!script.trim() || window.confirm('Replace your script with the sample?')) setScript(lessonScript(shown[0].name.trim(), shown[1].name.trim()));
      }}>Use the Spanish lesson sample</button>}
        <ImportScript script={script} onScript={setScript} />
      </div>
      <textarea aria-label="Script" rows={10} maxLength={30000} value={script} onChange={e => setScript(e.target.value)}
        placeholder={shown.map((p, i) => '[' + p.name + '] ' + (i ? 'Hi! [ac: nod] Yes, let’s start.' : '[ex: happy] [ac: wave] Hello! Are you ready?')).join('\n')} />
      <p className="hint">One line for each speech, starting with the person’s name in brackets. Other brackets direct faces, actions and the camera, and are never spoken.</p>
      <div className="tabs" role="group" aria-label="Sound">
        {SOUNDS.map(([id, label]) => <button type="button" key={id} className={'tab' + (source === id ? ' active' : '')} aria-pressed={source === id} onClick={() => setSource(id)}>{label}</button>)}
      </div>
      {source === 'recording' && <>
        <label className="field">Voiceover file <input type="file" accept="audio/wav,audio/x-wav,audio/mpeg,audio/mp4,audio/x-m4a" onChange={e => setFile(e.target.files?.[0])} /></label>
        <p className="hint">One recording with everyone in it is fine. Write the script in the same words and order; Kitta finds who speaks when from the pauses.</p>
      </>}
      {source === 'voices' && <>
        {shown.map((p, i) => <form key={i} ref={el => { voices.current[i] = el; }} onSubmit={e => e.preventDefault()}><strong>{p.name}</strong><VoiceFields preferMac /></form>)}
        <p className="hint">Making the scene sends the lines to these voices and may cost credits. Mac voices are free.</p>
      </>}
    </section>
    {problem && <p className="hint">{problem}</p>}
    <button type="button" className="btn" disabled={!!problem} onClick={() => onMake(make)}>Make the scene</button>
    </div>
    <aside><Suspense fallback={<p role="status">Loading 3D…</p>}><Cast3D scene={scene} /></Suspense></aside>
  </fieldset>;
}
