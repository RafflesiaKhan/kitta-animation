import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomLibrary3D } from '../shared/rooms3d';
import * as api from './api';

/** The 3D backgrounds made here, kept fresh while one is being built. `onMade` gets the one started from this page. */
export function useRooms3D(active: boolean, onMade?: (id: string) => void) {
  const [library, setLibrary] = useState<RoomLibrary3D>();
  const [error, setError] = useState('');
  const mine = useRef(''), made = useRef(onMade);
  made.current = onMade;
  const load = useCallback(() => Promise.resolve(api.rooms3D()).then(next => { if (next) setLibrary(next); }, () => setError('Could not load your 3D backgrounds.')), []);
  const building = library?.making.some(j => !j.error);
  useEffect(() => {
    if (!active) return;
    void load();
    window.addEventListener('focus', load); // back from adding a key in Settings
    return () => window.removeEventListener('focus', load);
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
    made.current?.(id);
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
  return { rooms: library?.rooms ?? NONE, making: library?.making ?? [], offer: library?.offer, error, update };
}
const NONE: RoomLibrary3D['rooms'] = [];
export type Rooms3D = ReturnType<typeof useRooms3D>;
