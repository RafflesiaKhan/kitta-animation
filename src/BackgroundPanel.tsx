import { useEffect, useRef, useState } from 'react';
import type { AnyCharacter, BackgroundRecord, StudioComposition } from '../shared/types';
import type { Project } from '../shared/projects';
import type { ThemeDraft, RoomLibrary as Library, RoomJob } from '../shared/rooms';
import * as api from './api';
import './backgrounds.css';

function usePictures() {
  const [records, setRecords] = useState<BackgroundRecord[]>([]);
  const [message, setMessage] = useState('');
  const refresh = async () => {
    try {
      setRecords(await api.listBackgrounds());
      setMessage('');
    } catch {
      setMessage('Could not load background pictures.');
    }
  };
  useEffect(() => {
    void refresh();
  }, []);
  return { records, refresh, message };
}

export function BackgroundPanel({
  character,
  composition,
  onComposition,
  onPictures,
}: {
  onPictures?: (pictures: BackgroundRecord[]) => void;
  character: AnyCharacter;
  composition: StudioComposition;
  onComposition: (c: StudioComposition) => void;
}) {
  const { records: backgrounds, refresh, message } = usePictures();
  useEffect(() => { onPictures?.(backgrounds); }, [backgrounds, onPictures]);
  const color = useRef('#ffffff');
  const [adding, setAdding] = useState(false);
  function choose(b?: BackgroundRecord) {
    const placement = { ...composition.placement };
    if (b?.floorLine && 'framing' in character && character.framing === 'full') {
      const margin =
        'starter' in character
          ? character.bodyStyle === 'slender'
            ? 130 / 1530
            : 60 / 1450
          : 30 / Math.max(1000, (character.pack?.views.front.groundY ?? 1000) + 30);
      placement.bottom = Math.max(0, 1 - b.floorLine / 1080 - 0.8 * placement.scale * margin);
    }
    onComposition({ ...composition, placement, background: { kind: 'picture', id: b?.id ?? '' } });
  }
  return (
    <section className="panel background-panel">
      <p className="eyebrow">Studio</p>
      <h2>Background</h2>
      <div className="tabs" role="group" aria-label="Background choice">
        {(['transparent', 'color', 'picture'] as const).map((kind) => (
          <button
            key={kind}
            className={`tab${composition.background.kind === kind ? ' active' : ''}`}
            onClick={() => {
              setAdding(false);
              if (kind === 'transparent') onComposition({ ...composition, background: { kind } });
              else if (kind === 'color') onComposition({ ...composition, background: { kind, color: color.current } });
              else choose(backgrounds[0]);
            }}
          >
            {kind === 'transparent' ? 'Transparent' : kind === 'color' ? 'Colour' : 'Picture'}
          </button>
        ))}
      </div>
      <button className="btn secondary" onClick={() => setAdding(true)}>+ New background</button>
      {composition.background.kind === 'color' && (
        <div className="field">
          <label htmlFor="background-colour">Colour</label>
          <input
            id="background-colour"
            type="color"
            value={composition.background.color}
            onChange={(e) => {
              color.current = e.target.value;
              onComposition({ ...composition, background: { kind: 'color', color: e.target.value } });
            }}
          />
        </div>
      )}
      {(composition.background.kind === 'picture' || adding) && (
        <>
          {message && <p role="alert">{message}</p>}
          <RoomLibrary
            key={String(adding)}
            adding={adding}
            records={backgrounds}
            refresh={refresh}
            choose={(b) => (setAdding(false), b ? choose(b) : onComposition({ ...composition, background: { kind: 'transparent' } }))}
            selected={composition.background.kind === 'picture' ? composition.background.id : undefined}
          />
          {composition.background.kind === 'picture' && composition.background.id && (
            <button
              className="mini"
              onClick={() => onComposition({ ...composition, background: { kind: 'transparent' } })}
            >
              Remove
            </button>
          )}
        </>
      )}
      {composition.background.kind !== 'transparent' && (
        <p className="hint">A colour or picture exports as an opaque MP4.</p>
      )}
      <div className="placement-controls">
        <label className="field">
          Size{' '}
          <input
            type="range"
            min="0.25"
            max="3"
            step="0.05"
            value={composition.placement.scale}
            onChange={(e) =>
              onComposition({ ...composition, placement: { ...composition.placement, scale: Number(e.target.value) } })
            }
          />
        </label>
        <button
          className="mini"
          onClick={() =>
            onComposition({
              ...composition,
              placement: { ...composition.placement, flip: !composition.placement.flip },
            })
          }
        >
          Flip
        </button>
      </div>
    </section>
  );
}
export function ProjectBackgrounds({ project, onProject }: { project: Project; onProject: (p: Project) => void }) {
  const { records, refresh, message } = usePictures();
  return (
    <section>
      <h3>Backgrounds</h3>
      {message && <p role="alert">{message}</p>}
      <RoomLibrary records={records} refresh={refresh} project={project} onProject={onProject} />
    </section>
  );
}

type EditorTheme = ThemeDraft & { id?: string };
const money = (n: number | null) => (n == null ? 'unpriced' : '$' + n.toFixed(4));
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Could not update backgrounds.');

function ThemeEditor({
  theme,
  save,
  cancel,
  cost,
}: {
  theme: EditorTheme;
  save: (theme: EditorTheme) => void;
  cancel: () => void;
  cost?: number | null;
}) {
  const [edit, setEdit] = useState(theme);
  const [items, setItems] = useState(theme.items.join(', '));
  return (
    <div className="room-box">
      <h3>{theme.id ? 'Edit theme' : 'Review theme'}</h3>
      {cost !== undefined && <p>Recorded cost {money(cost)}</p>}
      <div className="fields">
        {(['name', 'description', 'style', 'lighting', 'cameraHeight'] as const).map((key) => (
          <label key={key} className="field">
            {key === 'cameraHeight' ? 'Camera height' : key === 'name' ? 'Theme name' : key}
            <input value={edit[key]} onChange={(e) => setEdit({ ...edit, [key]: e.target.value })} />
          </label>
        ))}
        <label className="field">
          Floor line (800–1040 px)
          <input
            type="number"
            min={800}
            max={1040}
            value={edit.floorLine || ''}
            onChange={(e) => setEdit({ ...edit, floorLine: Number(e.target.value) })}
          />
        </label>
      </div>
      <label className="field">
        Recurring items, separated by commas
        <input value={items} onChange={(e) => setItems(e.target.value)} />
      </label>
      <h4>Palette</h4>
      <div className="room-palette">
        {edit.palette.map((color, i) => (
          <div key={i}>
            <input
              type="color"
              aria-label={'Colour ' + (i + 1)}
              value={color.hex}
              onChange={(e) =>
                setEdit({ ...edit, palette: edit.palette.map((c, k) => (k === i ? { ...c, hex: e.target.value } : c)) })
              }
            />
            <input
              aria-label={'Name of colour ' + (i + 1)}
              value={color.name}
              onChange={(e) =>
                setEdit({
                  ...edit,
                  palette: edit.palette.map((c, k) => (k === i ? { ...c, name: e.target.value } : c)),
                })
              }
            />
          </div>
        ))}
      </div>
      <p className="hint">Changes apply to new rooms. Saved pictures stay the same.</p>
      <div className="room-row">
        <button className="btn" onClick={() => save({ ...edit, items: items.split(',').map((s) => s.trim()) })}>
          Save theme
        </button>
        <button className="mini" onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Review({ job, offer, update }: { job: RoomJob; offer: Library['offer']; update: (body: object) => void }) {
  const [change, setChange] = useState('');
  const [name, setName] = useState(job.name);
  const running = job.status === 'running';
  const reviewable = job.hasImage && !running;
  const [loaded, setLoaded] = useState(false);
  const [broken, setBroken] = useState(false);
  const [reload, setReload] = useState(0);
  return (
    <article className="room-box">
      <p className="eyebrow">
        {job.theme?.name ?? 'One-off'} · {job.status === 'preview' ? 'Review draft' : job.status}
      </p>
      <h3>{job.name}</h3>
      <p aria-live="polite">
        {job.model} · {job.rounds} of 4 calls · Recorded {money(job.cost)}
        {job.unpriced ? ' + unpriced calls' : ''}
      </p>
      {job.error && <p role="status">{job.error}</p>}
      {!!job.corrected?.length && (
        <p className="hint">{job.corrected.length} off-palette colours matched to the nearest theme colours.</p>
      )}
      {reviewable && (
        <img
          src={'/api/rooms/' + job.id + '?preview=' + reload}
          alt={job.name + ' draft'}
          onLoad={() => setLoaded(true)}
          onError={() => {
            setLoaded(false);
            setBroken(true);
          }}
        />
      )}
      {broken && (
        <button
          className="mini"
          onClick={() => {
            setBroken(false);
            setReload((n) => n + 1);
          }}
        >
          Reload preview
        </button>
      )}
      {reviewable && (
        <>
          <label className="field">
            Library name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button className="btn" disabled={!loaded} onClick={() => update({ op: 'approve', id: job.id, name })}>
            Approve
          </button>
          <label className="field">
            Request a change
            <input
              value={change}
              maxLength={600}
              placeholder="More daylight"
              onChange={(e) => setChange(e.target.value)}
            />
          </label>
          <button
            className="btn secondary"
            disabled={!offer.available || !change.trim()}
            onClick={() => update({ op: 'start', id: job.id, change })}
          >
            New draft · {offer.model} · est. {money(offer.room)}
          </button>
        </>
      )}
      {!running && job.status !== 'preview' && !job.resumeOffer?.available && (
        <p className="hint">
          Add the {job.provider} key in Settings to resume with {job.model}.
        </p>
      )}
      {running ? (
        <button className="mini" onClick={() => update({ op: 'cancel', id: job.id })}>
          Cancel
        </button>
      ) : (
        <>
          {job.status !== 'preview' && job.rounds < 4 && (
            <button
              className="btn secondary"
              disabled={!job.resumeOffer?.available}
              onClick={() => update({ op: 'resume', id: job.id })}
            >
              Resume · est. {money(job.resumeOffer?.room ?? null)}
            </button>
          )}
          <button className="mini" onClick={() => update({ op: 'discard', id: job.id })}>
            Discard
          </button>
        </>
      )}
    </article>
  );
}

function RoomLibrary({
  records,
  refresh,
  project,
  onProject,
  choose,
  selected,
  adding,
}: {
  /** Opened with New background: start at the name, and use the picture once it is approved. */
  adding?: boolean;
  records: BackgroundRecord[];
  refresh: () => Promise<void>;
  project?: Project;
  onProject?: (p: Project) => void;
  choose?: (b?: BackgroundRecord) => void;
  selected?: string;
}) {
  const [library, setLibrary] = useState<Library>();
  const [choice, setThemeId] = useState(() => {
    if (project) return project.themeId ?? '';
    try { return sessionStorage.getItem('kitta.roomTheme') ?? ''; } catch { return ''; }
  });
  const themeId = library?.themes.some(t => t.id === choice) ? choice : '';
  useEffect(() => {
    if (project || !library) return;
    try { sessionStorage.setItem('kitta.roomTheme', themeId); } catch { /* Storage may be disabled. */ }
  }, [project, !!library, themeId]);
  const [theme, setTheme] = useState<EditorTheme>();
  const [cost, setCost] = useState<number | null>();
  const [creating, setCreating] = useState(false);
  const [brief, setBrief] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const running = library?.jobs.some((j) => j.status === 'running');
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const next = await api.roomLibrary();
        if (active) setLibrary(next);
      } catch (e) {
        if (active) setError(errorText(e));
      }
    };
    if (busy) return;
    if (!library) void load();
    const timer = running ? setInterval(load, 1200) : undefined;
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [running, busy, !!library]);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  function update(body: object) {
    void run(async () => {
      const next = await api.roomUpdate({ ...body, quote: library?.offer });
      setLibrary(next);
      if (next.approved && (adding || !selected)) choose?.(next.approved);
      if (next.draft) {
        setTheme(next.draft.theme);
        setCost(next.draft.cost);
        setCreating(false);
      }
      if (next.saved) {
        setTheme(undefined);
        setThemeId(next.saved.id);
        setBrief('');
      }
      if ('op' in body && body.op === 'start') {
        setName('');
        setDescription('');
      }
      await refresh();
    });
  }
  const current = library?.themes.find((t) => t.id === themeId);
  const awaitingReference = current && !records.some(r => r.themeId === current.id && r.reference)
    && library?.jobs.some(j => j.theme?.id === current.id && (j.status === 'running' || j.hasImage));
  const options = (
    <>
      <option value="">No theme</option>
      {library?.themes.map((t) => (
        <option key={t.id} value={t.id}>
          {t.name}
        </option>
      ))}
    </>
  );
  const offer = library?.offer;
  const groups = [...(library?.themes ?? []), { id: '', name: 'Uploads & one-offs' }];
  return (
    <fieldset className="room-library" disabled={busy}>
      <div className="room-row">
        <label className="btn secondary upload">
          Upload picture
          <input
            type="file"
            accept="image/png,image/jpeg,image/svg+xml"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file)
                void run(async () => {
                  const saved = await api.uploadBackground(file);
                  await refresh();
                  choose?.(saved);
                });
            }}
          />
        </label>
        {library && (
          <button
            className="btn secondary"
            onClick={() => {
              setCreating(true);
              setTheme(undefined);
            }}
          >
            New theme
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {project && library && (
        <label className="field">
          Default project theme
          <select
            value={project.themeId ?? ''}
            onChange={(e) => {
              const id = e.target.value;
              void run(async () => {
                onProject?.(await api.projectRoom(project.id, 'theme', { themeId: id }));
                setThemeId(id);
              });
            }}
          >
            {options}
          </select>
        </label>
      )}
      {offer && !offer.available && (
        <p className="hint">
          Add an {offer.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} API key in Settings to draft rooms or themes.
        </p>
      )}
      {theme ? (
        <ThemeEditor
          theme={theme}
          cost={cost}
          save={(t) => update({ op: 'save', theme: t })}
          cancel={() => setTheme(undefined)}
        />
      ) : creating && offer ? (
        <div className="room-box">
          <label className="field">
            Describe your theme
            <textarea
              placeholder="Modern office, warm and bright"
              maxLength={600}
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />
          </label>
          <p className="hint">
            {offer.model} · 1 call · estimated {money(offer.theme)}
          </p>
          <div className="room-row">
            <button
              className="btn"
              disabled={!offer.available || !brief.trim()}
              onClick={() => update({ op: 'draft', description: brief })}
            >
              {busy ? 'Drafting…' : 'Draft theme'}
            </button>
            <button className="mini" onClick={() => setCreating(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        offer && (
          <div className="room-box">
            <div className="room-row">
              <label className="field">
                Room theme
                <select value={themeId} onChange={(e) => setThemeId(e.target.value)}>
                  {options}
                </select>
              </label>
              {current && (
                <button
                  className="mini"
                  onClick={() => {
                    setCost(undefined);
                    setTheme(current);
                  }}
                >
                  Edit theme
                </button>
              )}
            </div>
            {current && (
              <div className="room-swatches">
                {current.palette.map((c) => (
                  <span key={c.hex} style={{ backgroundColor: c.hex }} title={c.name} />
                ))}
              </div>
            )}
            <div className="fields">
              <label className="field">
                Room name
                <input
                  autoFocus={adding}
                  placeholder="Meeting room"
                  value={name}
                  maxLength={200}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label className="field">
                Description (optional)
                <input
                  placeholder="Glass doors"
                  value={description}
                  maxLength={600}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
            </div>
            <p className="hint">
              {offer.model} · up to 4 calls · estimated {money(offer.room)} per draft. Actual cost varies.
            </p>
            <button
              className="btn"
              disabled={!name.trim() || !offer.available || !!awaitingReference}
              onClick={() => update({ op: 'start', name, description, themeId })}
            >
              Create room
            </button>
            {awaitingReference && <p role="status">Approve or discard the first room so the next one can match it.</p>}
          </div>
        )
      )}
      {library?.jobs.map((j) => (
        <Review key={j.id + ':' + j.status} job={j} offer={library.offer} update={update} />
      ))}
      {groups.map((g) => {
        const rooms = records.filter((r) => (r.themeId ?? '') === g.id);
        if (!rooms.length) return null;
        return (
          <section key={g.id}>
            <h3>{g.name}</h3>
            <div className="room-grid">
              {rooms.map((b) => (
                <article key={b.id}>
                  <button
                    className="room-thumb"
                    aria-pressed={selected === b.id}
                    onClick={() => {
                      if (project)
                        void run(async () => {
                          const { alreadyAdded, ...updated } = await api.projectRoom(project.id, 'background', { id: b.id });
                          onProject?.(updated);
                          setNotice(b.name + (alreadyAdded ? ' is already in the project.' : ' copied to project assets.'));
                        });
                      else choose?.(b);
                    }}
                  >
                    <img loading="lazy" src={'/api/backgrounds/' + b.id} alt="" />
                    <strong>{b.name}</strong>
                    {project && <span>Add to project</span>}
                  </button>
                  <div className="room-row">
                    {b.themeId &&
                      (b.reference ? (
                        <span className="hint">Reference</span>
                      ) : (
                        <button className="mini" onClick={() => update({ op: 'reference', id: b.id })}>
                          Use as reference
                        </button>
                      ))}
                    <button
                      className="mini"
                      onClick={() => {
                        const name = prompt('Rename background', b.name);
                        if (name !== null) update({ op: 'rename', id: b.id, name });
                      }}
                    >
                      Rename
                    </button>
                    <button
                      className="mini"
                      onClick={() => {
                        if (
                          confirm('Delete ' + b.name + '? Saved videos may use this picture. Project copies will stay.')
                        )
                          void run(async () => {
                            await api.deleteBackground(b.id);
                            window.dispatchEvent(new CustomEvent('kitta:background-deleted', { detail: b.id }));
                            await refresh();
                            if (selected === b.id) choose?.();
                          });
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </fieldset>
  );
}
