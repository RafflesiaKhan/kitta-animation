import { useEffect, useState } from 'react';
import type { Character3D } from '../shared/types';
import * as api from './api';
import { onSettingsChanged } from './settingsChanged';
import { smallPicture } from './smallPicture';
import './backgrounds.css';

/** A 3D person from a photo or a few words. */
export function DescribePerson({ onMade }: { onMade: (character: Character3D) => void }) {
  const [open, setOpen] = useState(false);
  const [offer, setOffer] = useState<api.PersonOffer>();
  const [text, setText] = useState('');
  const [picture, setPicture] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => {
    if (!open) return;
    const load = () => api.personOffer().then(setOffer, () => setError('Could not load the price. Refresh the page.'));
    void load();
    return onSettingsChanged(load);
  }, [open]);
  const show = (next: boolean) => { setOpen(next); setText(''); setPicture(undefined); setError(''); };
  const company = offer?.provider === 'anthropic' ? 'Anthropic' : 'OpenAI';
  async function make() {
    setBusy(true);
    setError('');
    try {
      const made = await api.describePerson({ description: text.trim(), ...(picture ? { picture } : {}), quote: offer });
      onMade(made.character);
      setNote(made.note);
      show(false);
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  return <div className="room-library">
    {!open && <button type="button" className="btn secondary" onClick={() => { setNote(''); show(true); }}>+ From a photo or words</button>}
    {note && <p role="status" className="hint">{note}</p>}
    {open && <div className="room-box">
      <h3>Someone new</h3>
      <label className="field">What do they look like? <textarea autoFocus value={text} maxLength={600} disabled={busy} placeholder="A tall woman with a grey bun, round glasses and a green jumper" onChange={e => setText(e.target.value)} /></label>
      <label className="field">Photo (optional) <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={async e => {
        const file = e.target.files?.[0];
        setError('');
        setPicture(undefined);
        if (file) try { setPicture(await smallPicture(file)); } catch (error) { setError((error as Error).message); }
      }} /></label>
      {picture && <img className="room-reference" src={picture} alt="Your photo" />}
      <p className="hint">Kitta copies the hair, skin, build and clothes in its own cartoon style, so it won’t be an exact likeness. The photo is sent to {company} and Kitta doesn’t keep it. Use photos of people who are happy with that.</p>
      {offer && (offer.available
        ? <p className="hint">{offer.model} · estimated {offer.room === null ? 'cost unknown' : '$' + offer.room.toFixed(2)}. Actual cost varies.</p>
        : <p className="hint">This uses AI. Add your {company} key in <a href="/?settings" target="_blank" rel="noreferrer">Settings</a>, then come back here.</p>)}
      <div className="room-row">
        <button type="button" className="btn" disabled={busy || !offer?.available || (!text.trim() && !picture)} onClick={make}>{busy ? 'Making…' : 'Make this person'}</button>
        <button type="button" className="mini" disabled={busy} onClick={() => show(false)}>Cancel</button>
      </div>
    </div>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
