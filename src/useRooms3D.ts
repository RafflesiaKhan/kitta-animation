import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomLibrary3D } from '../shared/rooms3d';
import * as api from './api';
import { onSettingsChanged } from './settingsChanged';

/** The 3D backgrounds made here, kept fresh while one is being built. `onMade` gets the one started from this page. */
export function useRooms3D(active: boolean, onMade?: (id: string) => void) {
  const [library, setLibrary] = useState<RoomLibrary3D>();
  const [error, setError] = useState('');
  const [fresh, setFresh] = useState<string>();
  const mine = useRef(''), made = useRef(onMade);
  made.current = onMade;
  const load = useCallback(() => Promise.resolve(api.rooms3D()).then(next => { if (next) setLibrary(next); }, () => setError('Could not load your 3D backgrounds.')), []);
  const building = library?.making.some(j => !j.error);
  useEffect(() => {
    if (!active) return;
    void load();
    return onSettingsChanged(load);
  }, [active, load]);
  useEffect(() => {
    if (!active || !building) return;
    const timer = setInterval(load, 2000);
    return () => clearInterval(timer);
  }, [active, building, load]);
  useEffect(() => {
    if (!mine.current || !library?.rooms.some(r => r.id === mine.current)) return;
    const id = mine.current;
    mine.current = '';
    setFresh(id);
    made.current?.(id);
  }, [library]);
  // The server can't draw 3D, so this page shows the AI what its room looks like.
  const shown = useRef(0);
  useEffect(() => {
    const job = library?.making.find(j => j.look && j.draft);
    if (!job?.look || !job.draft || shown.current === job.look) return;
    const { id, look, draft } = job;
    shown.current = look;
    void import('./three/look').then(({ pictureOf }) => api.updateRooms3D({ op: 'look', id, look, picture: pictureOf({ ...draft, id, name: '' }) })).catch(() => {}); // it is kept as it is
  }, [library]);
  const update = async (body: object) => {
    setError('');
    try {
      const { started, ...next } = await api.updateRooms3D({ ...body, quote: library?.offer });
      if (started) mine.current = started;
      setLibrary(next);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update your 3D backgrounds.'); return false; }
  };
  return { rooms: library?.rooms ?? NONE, making: library?.making ?? [], offer: library?.offer, /** The last one finished here. */ fresh, error, update };
}
const NONE: RoomLibrary3D['rooms'] = [];
export type Rooms3D = ReturnType<typeof useRooms3D>;
