import { useState } from 'react';
import { smallPicture } from './smallPicture';
import type { Rooms3D } from './useRooms3D';
import './backgrounds.css';

/** Make a 3D background from a description, or a changed copy of `current`. */
export function NewRoom3D({ library, current, onDeleted }: { library: Rooms3D; current?: string; onDeleted?: () => void }) {
  const { rooms, making, offer, error, update } = library;
  const [open, setOpen] = useState<'new' | 'change'>();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [picture, setPicture] = useState<string>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const room = rooms.find(r => r.id === current && !r.hidden);
  const changing = open === 'change' && !!room;
  const show = (next?: 'new' | 'change') => { setOpen(next); setName(''); setText(''); setPicture(undefined); setProblem(''); };
  const start = async () => {
    setBusy(true);
    if (await update({ op: 'create', ...(changing ? { id: room.id, change: text } : { name, description: text }), ...(picture ? { picture } : {}) })) show();
    setBusy(false);
  };
  return <div className="room-library">
    <div className="room-row">
      <button className="btn secondary" onClick={() => show('new')}>+ New background</button>
      {room && <>
        <button className="mini" onClick={() => show('change')}>Change {room.name}</button>
        <button className="mini" onClick={async () => {
          if (confirm('Delete ' + room.name + '? Saved scenes that use it keep it.') && await update({ op: 'delete', id: room.id })) onDeleted?.();
        }}>Delete</button>
      </>}
    </div>
    {error && <p role="alert">{error}</p>}
    {(open === 'new' || changing) && <div className="room-box">
      <h3>{changing ? 'Change ' + room.name : 'New 3D background'}</h3>
      {!changing && <label className="field">Background name <input autoFocus value={name} maxLength={100} placeholder="Coffee shop" onChange={e => setName(e.target.value)} /></label>}
      <label className="field">{changing ? 'What should change?' : 'Describe the place'}
        <textarea autoFocus={changing} value={text} maxLength={600} placeholder={changing ? 'Make it evening and add a lamp' : 'A cosy coffee shop with a counter, hanging lamps and two small tables'} onChange={e => setText(e.target.value)} /></label>
      <label className="field">Reference picture (optional) <input type="file" accept="image/png,image/jpeg,image/webp" onChange={async e => {
        const file = e.target.files?.[0];
        setProblem('');
        setPicture(undefined);
        if (file) try { setPicture(await smallPicture(file)); } catch (error) { setProblem((error as Error).message); }
      }} /></label>
      {problem && <p role="alert">{problem}</p>}
      {picture && <img className="room-reference" src={picture} alt="Your reference" />}
      <p className="hint">Kitta follows its furniture, colours and light in a simple cartoon style. It won’t be an exact copy. The picture is sent to {offer?.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'}.</p>
      {changing && <p className="hint">This makes a new one. {room.name} stays as it is.</p>}
      {offer && (offer.available
        ? <p className="hint">{offer.model} · estimated {offer.room === null ? 'cost unknown' : '$' + offer.room.toFixed(2)} each try, up to 4 tries while AI looks at the room and improves it. Actual cost varies. Keep this page open.</p>
        : <p className="hint">Building a background uses AI. Add your {offer.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} key in <a href="/?settings" target="_blank" rel="noreferrer">Settings</a>, then come back here.</p>)}
      <div className="room-row">
        <button className="btn" disabled={busy || !offer?.available || (!text.trim() && !picture) || (!changing && !name.trim())} onClick={start}>Create background</button>
        <button className="mini" onClick={() => show()}>Cancel</button>
      </div>
    </div>}
    {making.map(job => <div className="room-box" key={job.id}>
      <p role="status"><strong>{job.name}</strong> · {job.error ?? (job.look ? 'AI is checking how it looks…' : 'Building… this can take several minutes. Keep Kitta open so AI can see the room.')}</p>
      <button className="mini" onClick={() => void update({ op: 'cancel', id: job.id })}>{job.error ? 'Dismiss' : 'Cancel'}</button>
    </div>)}
  </div>;
}
