import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isArt, isSvgRig, isVector } from '../shared/types';
import type { AnyCharacter, ArtCharacter, VectorCharacter, ArtPose, ImageProvider, Line, Marks, ScriptLineInput, Timeline, StudioComposition, ExportFormat } from '../shared/types';
import { motionFraming, DEFAULT_COMPOSITION } from '../shared/types';
import { VOICES, type TtsProvider } from '../shared/voices';
import { STARTERS } from '../shared/character/starters';
import { marksFromLines, marksOf } from '../shared/marks';
import * as api from './api';
import { Preview } from './Preview';
import { CharacterStep } from './steps/CharacterStep';
import { VoiceoverStep } from './steps/VoiceoverStep';
import { AnimateStep } from './steps/AnimateStep';
import { ExportStep } from './steps/ExportStep';
import { UsagePanel } from './UsagePanel';
import { RUNNING_STAGES, type VectorJob } from '../shared/vector-job';
import { useRigCharacters } from './useRigCharacters';
import { STARTERS_3D } from '../shared/people3d';
import { timelineIn, withScenes, type Studio3D } from '../shared/studio3d';
import { MADE } from './Person3D';
import { onSettingsChanged } from './settingsChanged';
import { SpaceToggle, useSpace, type Space } from './SpaceToggle';
import { Preview3D } from './Preview3D';
import { useRooms3D } from './useRooms3D';
import { CharacterStep3D, ExportStep3D, RoomPanel3D } from './steps/Studio3DSteps';

export interface State { character: AnyCharacter; timeline: Timeline | null; audioId: string | null; source: 'upload' | 'script' | null; composition?: StudioComposition; studio3d?: Studio3D }

const NEW_LINE: ScriptLineInput = { text: '', voice: VOICES[0], expression: 'neutral', gesture: 'none' };
const STEPS = ['Character', 'Voiceover', 'Animate', 'Export'];
const { name: _name, ...KIT } = STARTERS.kit;
const nameIn2D = (c: AnyCharacter) => 'starter' in c ? STARTERS[c.starter].name : undefined;

/** The same person in 3D: a 2D starter becomes its 3D self, unless that person is already chosen (and maybe changed). */
function studio3DFor(s: State): Studio3D {
  const now = s.studio3d, name = nameIn2D(s.character);
  const same = name !== now?.name ? STARTERS_3D.find(p => p.name === name) : undefined;
  if (now && (!same || now.name === MADE)) return now; // never lose someone made from a photo
  return { room: 'living-room', shot: 'medium', ...now, ...(same ?? STARTERS_3D[0]) };
}

/** Back to 2D: the same starter, when there is one. */
function character2DFor(s: State): AnyCharacter {
  if (!s.studio3d || !('starter' in s.character) || nameIn2D(s.character) === s.studio3d.name) return s.character;
  const found = Object.values(STARTERS).find(c => c.name === s.studio3d!.name);
  if (!found) return s.character;
  const { name: _name, ...character } = found;
  return character;
}

/**
 * Applies tagged lines only if the timeline still belongs to the audio the request started with.
 * The new tags replace every line's, so any hand-placed animation starts again from them.
 */
export function withTaggedLines(s: State, startedAudioId: string, lines: Line[]): State {
  if (s.audioId !== startedAudioId || !s.timeline) return s;
  const { marks: _marks, ...timeline } = s.timeline;
  return { ...s, timeline: { ...timeline, lines } };
}

// Preview uses body !== undefined for pixel dimensions. frameAt uses its truthiness
// for the initial expression blend. Keep this sentinel strictly local to Preview.
export function pictureTimeline(timeline: Timeline | null, kind: StudioComposition['background']['kind']) {
  if (!timeline || kind !== 'picture' || timeline.marks?.body !== undefined) return timeline;
  return { ...timeline, marks: { ...marksOf(timeline), body: null } as unknown as Marks };
}

export function App() {
  const [step, setStep] = useState(0);
  const [space, setSpace] = useSpace();
  const [aspect, setAspect] = useState<ExportFormat['aspect']>('16:9');
  const audioRef = useRef<HTMLAudioElement>(null); // the preview's audio, shared with the Animate timeline
  const [state, setState] = useState<State>(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem('kitta.studio.v1') ?? 'null');
      if (draft?.character && draft.audioId && Array.isArray(draft.timeline?.lines) && Array.isArray(draft.timeline?.cues)) return draft;
    } catch { /* Storage can be disabled. */ }
    return { character: KIT, timeline: null, audioId: null, source: null, composition: DEFAULT_COMPOSITION };
  });
  useEffect(() => {
    if (!state.timeline || !state.audioId) return;
    try { sessionStorage.setItem('kitta.studio.v1', JSON.stringify(state)); }
    catch { /* In-memory editing remains available when the tab has no storage. */ }
  },[state]);
  const in3D = space === '3d';
  const studio = useMemo(() => state.studio3d ?? studio3DFor(state), [state.character, state.studio3d]) // matched to 2D only when switching;
  const setStudio = (studio3d: Studio3D) => setState(s => {
    const body = s.timeline?.marks?.body;
    // A script made while they sat keeps them sitting: moving them to their feet ends that.
    const upright = !studio3d.place?.sitting && body?.some(m => m.startMs < 0) ? { timeline: { ...s.timeline!, marks: { ...s.timeline!.marks!, body: body.filter(m => m.startMs >= 0) } } } : {};
    return { ...s, studio3d, ...upright };
  });
  const rooms3D = useRooms3D(in3D, room => setState(s => ({ ...s, studio3d: { ...(s.studio3d ?? studio3DFor(s)), room, place: undefined } })));
  const switchSpace = (next: Space) => {
    setState(s => next === '3d' ? { ...s, studio3d: studio3DFor(s) } : { ...s, character: character2DFor(s) });
    setSpace(next);
  };
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null); // how a directed script's directions were matched
  const [warnings, setWarnings] = useState<string[]>([]);
  const [scriptLines, setScriptLines] = useState<ScriptLineInput[]>([NEW_LINE]); // draft survives step switches
  const busy = status !== '';
  const [library, setLibrary] = useState<ArtCharacter[]>([]); // saved AI characters
  const [vectors, setVectors] = useState<VectorCharacter[]>([]); // saved vector-avator characters
  const [vectorJobs, setVectorJobs] = useState<VectorJob[]>([]); // vector characters being created (or stopped)
  // reference-made SVG characters; a finished one becomes the character in use
  const rigs = useRigCharacters((made) => setState((s) => ({ ...s, character: made })));
  const [vectorDraw, setVectorDraw] = useState<{ ok: boolean; by: 'anthropic' | 'openai' }>({ ok: false, by: 'openai' });
  // Fetched once, shared by the Character and Voiceover steps.
  const [geminiOk, setGeminiOk] = useState(true);
  const [imageProviders, setImageProviders] = useState<ImageProvider[]>(['gemini']);
  const [ttsProviders, setTtsProviders] = useState<TtsProvider[]>(['gemini']);
  const [ttsProvider, setTtsProvider] = useState<TtsProvider>('gemini'); // who speaks the script
  const [ttsEngine, setTtsEngine] = useState(''); // VoiceStudio engine; '' = its active engine
  useEffect(() => {
    Promise.resolve(api.listCharacters()).then((l) => setLibrary(l ?? []), () => {});
    Promise.resolve(api.listVectorCharacters()).then((l) => setVectors(l ?? []), () => {});
    Promise.resolve(api.listVectorJobs()).then((l) => setVectorJobs(l ?? []), () => {});
    const health = (first: boolean) => void Promise.resolve(api.health()).then((h) => {
      setVectorDraw({ ok: h?.vectorDraw === true, by: h?.vectorDrawProvider ?? 'openai' });
      setGeminiOk(h?.gemini !== false);
      setImageProviders(h?.imageProviders ?? (h?.gemini === false ? [] : ['gemini'])); // older servers only report gemini
      const voices = h?.ttsProviders ?? (h?.gemini === false ? [] : ['gemini']);
      setTtsProviders(voices);
      if (first && voices.length) setTtsProvider(voices[0]);
    }, () => {});
    health(true);
    return onSettingsChanged(() => health(false));
  }, []);

  // Upload state lives here (not in the tab) so it survives switching steps.
  const upload = async (file: File) => {
    setError(null);
    try {
      setStatus('Uploading…');
      const { audioId, durationMs } = await api.uploadAudio(file);
      setStatus('Matching lips…');
      const cues = await api.lipsync(audioId);
      const timeline: Timeline = { durationMs, cues, lines: [{ text: '', startMs: 0, endMs: durationMs, expression: 'neutral', gesture: 'none' }] };
      if (isSvgRig(state.character)) timeline.expressive = true;
      setState((s) => ({ ...s, audioId, timeline, source: 'upload' }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatus('');
    }
  };

  const run = async (label: string, job: () => Promise<void>) => {
    setError(null);
    try {
      setStatus(label);
      await job();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatus('');
    }
  };

  // Auto-tag the script draft; empty lines are kept as they are and not sent.
  const autoTagScript = () => run('Tagging expressions…', async () => {
    const idx = scriptLines.flatMap((l, i) => (l.text.trim() ? [i] : []));
    if (!idx.length) return;
    const tags = await api.autoTag(idx.map((i) => scriptLines[i].text));
    setScriptLines((cur) => cur.map((l, i) => {
      const t = tags[idx.indexOf(i)];
      return t && idx.includes(i) ? { ...l, expression: t.expression, gesture: t.gesture } : l;
    }));
  });

  // Transcribe the uploaded audio, then tag each sentence; same cues, audioId and duration.
  const addExpressions = () => run('Listening…', async () => {
    const { audioId } = state;
    if (!audioId || !state.timeline) return;
    const heard = await api.transcribe(audioId);
    if (!heard.length) throw new Error("Couldn't find any speech to tag.");
    // Without Gemini (transcribed by a local VoiceStudio) the lines arrive untagged, ready to tag by hand.
    let tags = heard.map(() => ({ expression: 'neutral' as const, gesture: 'none' as const })) as Awaited<ReturnType<typeof api.autoTag>>;
    if (geminiOk) {
      setStatus('Tagging expressions…');
      tags = await api.autoTag(heard.map((l) => l.text));
    }
    const lines = heard.map((l, i) => ({ ...l, expression: tags[i].expression, gesture: tags[i].gesture }));
    setState((s) => withTaggedLines(s, audioId, lines));
  });

  // Hand-edit one line of the uploaded timeline; no TTS or lipsync re-run.
  const editUploadLine = (i: number, patch: Pick<Line, 'expression'> | Pick<Line, 'gesture'>) =>
    setState((s) => (s.timeline ? { ...s, timeline: { ...s.timeline, lines: s.timeline.lines.map((l, j) => (j === i ? { ...l, ...patch } : l)) } } : s));

  // Hand-placed animation from the Animate step.
  const editMarks = useCallback((edit: (m: Marks) => Marks) => setState((s) => (s.timeline ? { ...s, timeline: { ...s.timeline, marks: edit(marksOf(s.timeline)) } } : s)), []);

  // ---------- AI characters ----------
  // Stores a created/updated AI character in the library and, if it is the one in use, in the state too.
  const putArt = (c: ArtCharacter) => {
    setLibrary((l) => [...l.filter((x) => x.id !== c.id), c].sort((a, b) => a.name.localeCompare(b.name)));
    setState((s) => (isArt(s.character) && s.character.id === c.id ? { ...s, character: c } : s));
  };

  const createArt = (input: api.CreateCharacterInput) => run('Drawing your character…', async () => {
    const c = await api.createCharacter(input);
    putArt(c);
    setState((s) => ({ ...s, character: c }));
  });

  // One pose at a time (kinder to rate limits); each is saved as it arrives, so a failure keeps the rest.
  const drawPoses = (id: string, poses: ArtPose[]) => run('Drawing…', async () => {
    for (const [i, pose] of poses.entries()) {
      setStatus(`Drawing ${pose}${poses.length > 1 ? ` (${i + 1}/${poses.length})` : ''}…`);
      putArt(await api.generatePose(id, pose));
    }
  });

  const findMouths = (id: string) => run('Finding mouths…', async () => {
    putArt(await api.measureMouths(id));
  });

  const setMouth = (id: string, x: number, y: number) => run('Setting mouth position…', async () => {
    putArt(await api.setMouthPoint(id, x, y));
  });

  const deleteArt = (id: string) => run('Deleting…', async () => {
    await api.deleteCharacter(id);
    setLibrary((l) => l.filter((x) => x.id !== id));
    setState((s) => (isArt(s.character) && s.character.id === id ? { ...s, character: KIT } : s));
  });

  const addVector = () => run('Adding the sample character…', async () => {
    const c = await api.addVectorSample();
    setVectors((v) => [...v.filter((x) => x.id !== c.id), c]);
    setState((s) => ({ ...s, character: c }));
  });

  const deleteVector = (id: string) => run('Removing…', async () => {
    await api.deleteVectorCharacter(id);
    setVectors((v) => v.filter((x) => x.id !== id));
    setState((s) => (isVector(s.character) && s.character.id === id ? { ...s, character: KIT } : s));
  });

  // ---------- vector characters created in the background ----------
  // While a job runs, ask about it every few seconds. A finished one leaves the list and becomes the character in use.
  const runningJobs = vectorJobs.filter((j) => RUNNING_STAGES.includes(j.stage)).map((j) => j.id).join(',');
  useEffect(() => {
    if (!runningJobs) return;
    const timer = setInterval(async () => {
      for (const id of runningJobs.split(',')) {
        const job = await api.getVectorJob(id).catch(() => null);
        if (!job) continue;
        if (job.stage === 'done') {
          setVectorJobs((js) => js.filter((x) => x.id !== id));
          const list = await api.listVectorCharacters();
          setVectors(list);
          const made = list.find((c) => c.id === id);
          if (made) setState((s) => ({ ...s, character: made }));
        } else setVectorJobs((js) => js.map((x) => (x.id === id ? job : x)));
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [runningJobs]);

  const createVector = (input: api.CreateVectorInput) => run('Starting…', async () => {
    const job = await api.startVectorJob(input);
    setVectorJobs((js) => [job, ...js]);
  });

  const vectorJob = (id: string, action: 'cancel' | 'resume' | 'discard') => run(action === 'cancel' ? 'Cancelling…' : action === 'resume' ? 'Resuming…' : 'Discarding…', async () => {
    if (action === 'discard') {
      await api.discardVectorJob(id);
      setVectorJobs((js) => js.filter((x) => x.id !== id));
      return;
    }
    const job = await (action === 'cancel' ? api.cancelVectorJob(id) : api.resumeVectorJob(id));
    setVectorJobs((js) => js.map((x) => (x.id === id ? job : x)));
  });

  const generate = async () => {
    setError(null);
    try {
      setStatus('Generating voice…');
      setNotice(null);
      setWarnings([]);
      const startX = (state.composition ?? DEFAULT_COMPOSITION).placement.x;
      // The server already defaults to this position.
      const where: Parameters<typeof api.tts> extends [unknown, unknown?, unknown?, ...infer R] ? R : never = in3D ? [undefined, '3d', { room: studio.room, ...studio.place }] : startX === DEFAULT_COMPOSITION.placement.x ? [] : [startX];
      const { audioId, durationMs, cues, lines, marks, scenes, warnings = [], directedBy } = await api.tts(
        scriptLines.map((l) => (l.note?.trim() ? l : { ...l, note: undefined })),
        ttsProvider,
        ttsProvider === 'voicestudio' ? ttsEngine : undefined,
        ...where,
      );
      const animation = marks ?? (isSvgRig(state.character) ? { ...marksFromLines(lines), body: [] } : undefined);
      setState((s) => ({ ...s, audioId, timeline: { durationMs, cues, lines, ...(scenes && { scenes }), ...(animation && { marks: animation }) }, source: 'script' }));
      setWarnings(warnings);
      if (directedBy) setNotice(directedBy === 'keywords'
        ? 'Animated from the directions, matched with the built-in word list (no AI available). Fine-tune them in the Animate step.'
        : 'Animated from the directions. Fine-tune them in the Animate step.');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setStatus('');
    }
  };

  const audioUrl = state.audioId ? `/api/audio/${state.audioId}` : null;
  const actor = motionFraming(state.character, state.timeline?.marks);
  const composition = state.composition ?? DEFAULT_COMPOSITION;
  const timeline = useMemo(() => timelineIn(space, state.timeline), [space, state.timeline]);
  const previewTimeline = useMemo(() => pictureTimeline(timeline, composition.background.kind), [timeline, composition.background.kind]);
  const preview = in3D ? <Preview3D studio={studio} rooms={rooms3D.rooms} timeline={timeline} audioUrl={audioUrl} status={status} audioRef={audioRef} aspect={aspect} />
    : <Preview character={actor} timeline={previewTimeline} audioUrl={audioUrl} status={status} audioRef={audioRef} composition={composition} aspect={aspect} onComposition={(next) => setState((s) => ({ ...s, composition: next }))} />;
  return (
    <div className="app">
      <header>
        <a className="pill" href="/?projects" title="Projects is still being built: scenes, episodes and sets may change.">Projects <span className="beta">Beta</span></a>
        <a className="pill" href="/?settings">Settings</a>
        <span className="logo" aria-hidden="true">K</span>
        <div className="brand">
          <h1>Kitta Animation</h1>
          <span className="tagline">Lip-synced cartoon videos from your voice</span>
        </div>
        <nav className="pills">
          {STEPS.map((label, i) => (
            <button key={label} className={`pill${i === step ? ' active' : ''}`} aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}><span className="step-n">{i + 1}</span> {label}</button>
          ))}
        </nav>
        <SpaceToggle space={space} onChange={switchSpace} disabled={busy} />
        <UsagePanel refreshKey={busy} />
      </header>
      {step === 2 ? (
        <main className="animate">
          {preview}
          <AnimateStep character={in3D ? studio.character : actor} background={in3D ? <RoomPanel3D studio={studio} library={rooms3D} onChange={setStudio} /> : undefined} rooms3D={rooms3D.rooms} startX={in3D ? studio.place?.x ?? .5 : undefined} timeline={timeline} audioUrl={audioUrl} audioRef={audioRef} onMarks={editMarks} onScenes={scenes => setState(s => s.timeline ? { ...s, timeline: withScenes(space, s.timeline, scenes) } : s)} composition={composition} onComposition={(next) => setState((s) => ({ ...s, composition: next }))} />
        </main>
      ) : (
        <main className={step === 3 ? 'export' : undefined}>
          <section className="panel">
            {step === 0 && in3D && <CharacterStep3D studio={studio} onChange={setStudio} />}
            {step === 0 && !in3D && <CharacterStep character={state.character} onChange={(character) => setState((s) => ({ ...s, character }))}
              library={library} vectors={vectors} onImportVector={addVector} onDeleteVector={deleteVector} imageProviders={imageProviders} busy={busy} error={error} onCreate={createArt} onDraw={drawPoses} onFindMouths={findMouths} onSetMouth={setMouth} onDelete={deleteArt}
              vectorJobs={vectorJobs} vectorDraw={vectorDraw.ok} vectorDrawBy={vectorDraw.by} onCreateVector={createVector} onJob={vectorJob}
              rigs={rigs} onRigAction={(work) => run('Working…', async () => { await work(); })} />}
            {step === 1 && <VoiceoverStep rooms3D={rooms3D.rooms} character={in3D ? studio.character : state.character} warnings={warnings} geminiOk={geminiOk} ttsProviders={ttsProviders} ttsProvider={ttsProvider} onTtsProvider={setTtsProvider} ttsEngine={ttsEngine} onTtsEngine={setTtsEngine} busy={busy} error={error} onUpload={upload} scriptLines={scriptLines} onScriptLines={setScriptLines} onGenerate={generate} onAutoTag={autoTagScript} onAddExpressions={addExpressions} uploadLines={state.source === 'upload' ? state.timeline?.lines ?? null : null} onEditUploadLine={editUploadLine} handAnimated={!!state.timeline?.marks} notice={notice} />}
            {step === 3 && in3D && <ExportStep3D studio={studio} rooms={rooms3D.rooms} timeline={timeline} audioId={state.audioId} aspect={aspect} onAspect={setAspect} />}
            {step === 3 && !in3D && <ExportStep character={actor} timeline={timeline} audioId={state.audioId} composition={composition} aspect={aspect} onAspect={setAspect} />}
          </section>
          {preview}
        </main>
      )}
    </div>
  );
}
