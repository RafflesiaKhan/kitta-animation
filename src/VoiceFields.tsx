import { useEffect, useState } from 'react';
import type { ProjectVoice } from '../shared/projects';
import { DEFAULT_SPEAKER, OPENAI_VOICES, TTS_PROVIDERS, TTS_PROVIDER_NAMES, VOICES } from '../shared/voices';
import { elevenVoices, macVoices } from './api';

type Provider = ProjectVoice['provider'];
type Choice = { id: string; label: string };
const named = (names: string[]): Choice[] => names.map(id => ({ id, label: id }));

/** A character's default voice, chosen by name wherever the provider can list its voices. */
export function VoiceFields({ saved, preferMac }: { saved?: ProjectVoice; preferMac: boolean }) {
  const [provider, setProvider] = useState<Provider>(saved?.provider ?? 'voicestudio');
  const [mac, setMac] = useState<Choice[]>([]);
  const [eleven, setEleven] = useState<Choice[] | null>();
  useEffect(() => {
    void macVoices().then(voices => {
      setMac(voices);
      if (preferMac && !saved && voices.length) setProvider(now => now === 'voicestudio' ? 'mac' : now);
    });
  }, []);
  useEffect(() => {
    if (provider !== 'elevenlabs') return;
    const load = () => void elevenVoices().then(setEleven);
    load();
    window.addEventListener('focus', load); // back from adding the key in Settings
    return () => window.removeEventListener('focus', load);
  }, [provider]);
  const list = provider === 'mac' ? mac : provider === 'elevenlabs' ? eleven : provider === 'gemini' ? named(VOICES) : provider === 'openai' ? named(OPENAI_VOICES) : undefined;
  const current = saved?.provider === provider ? saved.voice : undefined;
  // Never swap a saved voice for another one just because the list doesn't have it.
  const choices = list && current && !list.some(v => v.id === current) ? [{ id: current, label: current }, ...list] : list;
  const first = current ?? choices?.find(v => v.id.startsWith('Samantha'))?.id;
  const plain = provider === 'mac' || provider === 'elevenlabs'; // these take a voice and nothing else
  return <>
    <div className="fields">
      <label className="field">Provider <select name="provider" value={provider} onChange={e => setProvider(e.target.value as Provider)}>
        {(mac.length > 0 || provider === 'mac') && <option value="mac">Mac voices (free)</option>}
        {TTS_PROVIDERS.map(value => <option key={value} value={value}>{TTS_PROVIDER_NAMES[value]}</option>)}</select></label>
      {provider === 'elevenlabs' && eleven === undefined ? <p className="hint" role="status">Loading your voices…</p> : choices?.length ? <label className="field">Voice <select key={provider + choices.length} name="voice" defaultValue={first}>{choices.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}</select></label>
        : <label className="field">Voice <input key={provider} name="voice" required maxLength={100} defaultValue={current ?? (provider === 'voicestudio' ? 'default' : '')} /></label>}
      {plain ? <><input type="hidden" name="engine" value="" /><input type="hidden" name="speaker" value="" /><input type="hidden" name="variability" value="steady" /></> : <>
      <label className="field">Engine <input name="engine" maxLength={100} defaultValue={saved?.engine ?? ''} /></label>
      <label className="field">Speaker <input name="speaker" maxLength={100} defaultValue={saved?.speaker ?? DEFAULT_SPEAKER} /></label>
      <label className="field">Delivery <select name="variability" defaultValue={saved?.variability ?? 'steady'}><option value="steady">Steady</option><option value="varied">Varied</option></select></label>
      </>}
    </div>
    {provider === 'elevenlabs' && eleven === null && <p className="hint">To choose from your ElevenLabs voices, add a working key in <a href="/?settings" target="_blank" rel="noreferrer">Settings</a>, then come back here. You can also paste a voice ID above.</p>}
  </>;
}
