import { useState } from 'react';
import type { Rooms3D } from './useRooms3D';
import './backgrounds.css';

/** Make a 3D background from a description, or a changed copy of `current`. */
export function NewRoom3D({ library, current, onDeleted }: { library: Rooms3D; current?: string; onDeleted?: () => void }) {
  const { rooms, making, offer, error, update } = library;
  const [open, setOpen] = useState<'new' | 'change'>();
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const room = rooms.find(r => r.id === current && !r.hidden);
  const changing = open === 'change' && !!room;
  const show = (next?: 'new' | 'change') => { setOpen(next); setName(''); setText(''); };
  const start = async () => {
    setBusy(true);
    if (await update({ op: 'create', ...(changing ? { id: room.id, change: text } : { name, description: text }) })) show();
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
      {changing && <p className="hint">This makes a new one. {room.name} stays as it is.</p>}
      {offer && (offer.available
        ? <p className="hint">{offer.model} · estimated {offer.room === null ? 'cost unknown' : '$' + offer.room.toFixed(2)} each try, up to 3 tries. Actual cost varies.</p>
        : <p className="hint">Building a background uses AI. Add your {offer.provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} key in <a href="/?settings" target="_blank" rel="noreferrer">Settings</a>, then come back here.</p>)}
      <div className="room-row">
        <button className="btn" disabled={busy || !offer?.available || !text.trim() || (!changing && !name.trim())} onClick={start}>Create background</button>
        <button className="mini" onClick={() => show()}>Cancel</button>
      </div>
    </div>}
    {making.map(job => <div className="room-box" key={job.id}>
      <p role="status"><strong>{job.name}</strong> · {job.error ?? 'Building… this can take a few minutes. You can keep working.'}</p>
      <button className="mini" onClick={() => void update({ op: 'cancel', id: job.id })}>{job.error ? 'Dismiss' : 'Cancel'}</button>
    </div>)}
  </div>;
}
