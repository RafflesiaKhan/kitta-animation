import { useRef, useState, type FormEvent } from 'react';
import { STARTERS } from '../shared/character/starters';
import type { Project, ProjectCharacter, ProjectCharacterInput, ProjectVoice } from '../shared/projects';
import { is3D, isArt, isSvgRig, isVector, type AnyCharacter, type ArtCharacter } from '../shared/types';
import { rigOptions } from '../shared/svg-rig';
import { useRigCharacters } from './useRigCharacters';
import { STARTERS_3D } from '../shared/people3d';
import { MADE, Person3D } from './Person3D';
import { VoiceFields } from './VoiceFields';
import { CharacterStep } from './steps/CharacterStep';

const blank = (project: Project): AnyCharacter | undefined =>
  project.style === '3d' ? STARTERS_3D[0].character : project.style === 'svg' ? STARTERS.kit : undefined;

export function ProjectCharacters({ project, library, busy, onSave }: {
  project: Project; library: ArtCharacter[]; busy: boolean;
  onSave: (input: ProjectCharacterInput, id?: string) => Promise<Project | undefined>;
}) {
  const [selectedId, setSelectedId] = useState('');
  const [character, setCharacter] = useState<AnyCharacter | undefined>(() => blank(project));
  const nameField = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<string | undefined>(STARTERS_3D[0].name);
  const rigs = useRigCharacters(made => setCharacter(made));
  const selected = project.characters?.find(item => item.id === selectedId);
  // a saved library reference: an AI character in AI projects, a reference-made SVG one (with its options) in SVG projects
  const fromRef = (ref: { artId: string }): AnyCharacter | undefined => {
    if (project.style === 'ai') return library.find(art => art.id === ref.artId);
    const rig = rigs.characters.find(c => c.id === ref.artId);
    return rig && { ...rig, ...rigOptions(ref) };
  };
  function edit(item?: ProjectCharacter) {
    setSelectedId(item?.id ?? '');
    const saved = item?.character;
    if (!saved) setCharacter(blank(project));
    else setCharacter('artId' in saved ? fromRef(saved) : saved);
    setPicked(saved ? undefined : STARTERS_3D[0].name);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!character || busy || isVector(character)) return; // vector characters aren't offered in projects yet
    const data = new FormData(event.currentTarget);
    const saved = await onSave({
      name: String(data.get('name')), anchorY: is3D(character) ? 1 : Number(data.get('anchorY')),
      character: isArt(character) ? { artId: character.id } : isSvgRig(character) ? { artId: character.id, ...rigOptions(character) } : character,
      voice: { provider: data.get('provider') as ProjectVoice['provider'], voice: String(data.get('voice')),
        engine: String(data.get('engine')), speaker: String(data.get('speaker')), variability: data.get('variability') as ProjectVoice['variability'] },
    }, selected?.id);
    if (saved && !selected) setSelectedId(saved.characters?.at(-1)?.id ?? '');
  }
  return <>
    <label className="field">Project character <select value={selectedId} disabled={busy} onChange={event => edit(project.characters?.find(item => item.id === event.target.value))}>
      <option value="">New character</option>
      {project.characters?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    {project.style === 'ai' && !busy && library.length === 0 && <p className="hint">No painted characters in the saved library.</p>}
    <form key={selectedId} className="project-form" onSubmit={submit}>
      <fieldset className="project-character-fields" disabled={busy}>
        {character && is3D(character) ? <Person3D character={character} selected={picked} onChange={setCharacter} onPick={(name, next) => {
          setCharacter(next);
          setPicked(name);
          // Offer the ready-made name, but keep one the user typed.
          const field = nameField.current;
          if (field && name !== MADE && (!field.value || STARTERS_3D.some(s => s.name === field.value))) field.value = name;
        }} />
          : project.style !== '3d' && <CharacterStep projectStyle={project.style} character={character} onChange={setCharacter} library={library} busy={busy} rigs={rigs} />}
        <div className="fields">
          <label className="field">Character name <input ref={nameField} name="name" required maxLength={100} defaultValue={selected?.name ?? (project.style === '3d' ? STARTERS_3D[0].name : undefined)} /></label>
          {project.style !== '3d' && <label className="field">Character ground anchor <input type="number" name="anchorY" min="0" max="1" step="0.01" required defaultValue={selected?.anchorY ?? 1} /></label>}
        </div>
        {project.style !== '3d' && <p className="hint">0 is the top of the character box and 1 is its bottom. SVG artwork can extend beyond that box. Set where the anchor meets the stage in each episode.</p>}
        <h3>Default voice</h3>
        <VoiceFields saved={selected?.voice} preferMac={project.style === '3d'} />
        <button className="btn" disabled={busy || !character}>Save character</button>
      </fieldset>
    </form>
  </>;
}
