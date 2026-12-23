import { markActionDeleted } from '../../shared/actions';
import { useEffect, useState } from 'react';
import { SvgRigCharacterView } from '../../shared/character/SvgRigCharacter';
import { fixturePack } from '../../shared/svg-rig-fixture';
import { isSvgRig, type AnyCharacter } from '../../shared/types';
import { actionProgress, type ActionJob, type ActionOffer, type ActionRequest } from '../../shared/action-tracks';
import type { SvgRigCharacter } from '../../shared/svg-rig';

const sample: SvgRigCharacter = { kind: 'svg-rig', id: 'demo', name: 'Haru', packVersion: 1, pack: fixturePack() };
const second: SvgRigCharacter = {
  ...sample,
  id: 'demo-short',
  name: 'Compact rig',
  pack: JSON.parse(JSON.stringify(sample.pack).replaceAll('#3b9c95', '#6964c8').replaceAll('#a3303d', '#ea942d')),
  proportions: { legLength: 0.82, torsoWidth: 1.15, armLength: 0.92 },
};
const blank: ActionRequest = { label: '', prompt: '', play: 'once', duration: 2 };
const price = (v: number) => '$' + v.toFixed(4);
const url = '/api/action-jobs';
type Report = { jobs: ActionJob[]; offer: ActionOffer };

function Comparison({ job, character }: { job: ActionJob; character: AnyCharacter }) {
  const [p, setP] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const id = setInterval(() => setP(((performance.now() - start) / (job.duration * 1000)) % 1), 50);
    return () => clearInterval(id);
  }, [job.duration]);
  return (
    <div className="motion-compare">
      {[isSvgRig(character) ? character : sample, second].map((actor, i) => (
        <figure key={i}>
          <SvgRigCharacterView
            width={190}
            height={190}
            character={{ ...actor, framing: 'full', view: 'front' }}
            frame={{
              expression: 'neutral',
              mouth: 'X',
              gesture: 'draft',
              gestureProgress: actionProgress(job.play, job.duration, p, job.duration * 1000),
              draftMotion: job.tracks,
              bob: 0,
              blink: false,
            }}
          />
          <figcaption>{actor.name}</figcaption>
        </figure>
      ))}
    </div>
  );
}

export function NewAction({ character, refresh }: { character: AnyCharacter; refresh: () => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(blank);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const running = report?.jobs.some((j) => j.status === 'running');
  useEffect(() => {
    if (!open) return;
    let live = true;
    async function read() {
      try {
        const res = await fetch(url);
        if (!res.ok) throw Error();
        const data = await res.json();
        if (live) setReport(data);
      } catch {
        if (live) setError('Could not load action jobs.');
      }
    }
    if (!busy) void read();
    const id = running && !busy ? setInterval(read, 1200) : undefined;
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [open, running, busy]);
  async function send(op: string, job?: ActionJob, label?: string) {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(op === 'start' ? { op, ...draft } : { op, id: job?.id, label }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      setReport(data);
      if (op === 'start') setDraft(blank);
      if (op === 'delete' && job?.status === 'approved') markActionDeleted(job.name);
      if (['approve', 'rename', 'delete'].includes(op)) refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const offer = report?.offer;
  return (
    <div className="action-maker">
      <button className="pill" aria-expanded={open} onClick={() => setOpen(!open)}>
        + New action
      </button>
      {open && (
        <div className="create-form">
          <h3>Create an SVG action</h3>
          <p className="hint">For characters made from a reference. Check the motion on two rigs before saving it.</p>
          <div className="fields">
            <label className="field">
              Action name
              <input
                placeholder="Signal"
                maxLength={60}
                value={draft.label}
                onChange={(e) => setDraft({ ...draft, label: e.target.value })}
              />
            </label>
            <label className="field">
              Playback
              <select
                value={draft.play}
                onChange={(e) => setDraft({ ...draft, play: e.target.value as ActionJob['play'] })}
              >
                <option value="once">Once</option>
                <option value="loop">Loop</option>
                <option value="hold">Hold</option>
              </select>
            </label>
            <label className="field">
              Seconds
              <input
                type="number"
                step=".1"
                min=".5"
                max="15"
                value={draft.duration || ''}
                onChange={(e) => setDraft({ ...draft, duration: Number(e.target.value) })}
              />
            </label>
          </div>
          <label className="field">
            Describe the move
            <textarea
              rows={3}
              maxLength={600}
              value={draft.prompt}
              placeholder="Raise one hand to signal a friend, then lower it slowly."
              onChange={(e) => setDraft({ ...draft, prompt: e.target.value })}
            />
          </label>
          {offer && (
            <p className="hint">
              {offer.model} · Usually 2 calls, up to 4 including corrections.{' '}
              {offer.estimate === null
                ? 'No price available for this model.'
                : 'Estimated ' +
                  price(2 * offer.estimate) +
                  '–' +
                  price(4 * offer.estimate) +
                  ' for 4,500 input and 1,200 output tokens per call. Actual usage varies.'}
              {!offer.available && (
                <>
                  {' '}
                  Connect {offer.provider === 'openai' ? 'OpenAI' : 'Claude'} in <a href="/?settings">Settings</a>{' '}
                  first.
                </>
              )}
            </p>
          )}
          <button
            className="btn"
            disabled={
              busy ||
              !offer?.available ||
              !draft.prompt.trim() ||
              !draft.label.trim() ||
              draft.duration < 0.5 ||
              draft.duration > 15
            }
            onClick={() => send('start')}
          >
            Generate draft
          </button>
          {error && <p role="alert">{error}</p>}
          {report?.jobs.map((j) => (
            <section className="job" key={j.id}>
              <strong>{j.label}</strong> · {j.play} · {j.duration}s · {j.status}
              <p className="hint">
                {j.model} · {j.rounds}/4 calls · {price(j.cost)}
                {j.unpriced ? ' + unpriced calls' : ''}
              </p>
              {j.status === 'running' && <progress max={4} value={j.rounds} />}
              {j.error && <p className="hint">{j.error}</p>}
              {j.status === 'preview' && <Comparison character={character} job={j} />}
              {j.status === 'approved' && <code>[ac: {j.name}]</code>}
              <div className="body-tools">
                {j.status === 'running' && (
                  <button className="mini" onClick={() => send('cancel', j)}>
                    Cancel
                  </button>
                )}
                {['failed', 'cancelled', 'paused'].includes(j.status) && j.rounds < 4 && (
                  <button disabled={busy} className="mini" onClick={() => send('resume', j)}>
                    Resume
                  </button>
                )}
                {j.status === 'preview' && (
                  <button className="btn" disabled={busy} onClick={() => send('approve', j)}>
                    Approve and save
                  </button>
                )}
                {j.status === 'approved' && (
                  <button
                    className="mini"
                    onClick={() => {
                      const text = window.prompt('Display name (script tag stays the same)', j.label);
                      if (text) void send('rename', j, text);
                    }}
                  >
                    Rename
                  </button>
                )}
                {j.status !== 'running' && (
                  <>
                    <button
                      className="mini"
                      onClick={() => {
                        setDraft({ label: j.label + ' 2', prompt: j.prompt, duration: j.duration, play: j.play });
                        document.querySelector('.action-maker')?.scrollIntoView();
                      }}
                    >
                      Retry in form
                    </button>
                    <button
                      className="mini"
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Delete ' + j.label + '? Saved scripts using it may lose this move.'))
                          void send('delete', j);
                      }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
