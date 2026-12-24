import { useEffect, useState } from 'react';
import { quoteSceneName, type Picture, type SceneCut } from '../shared/scenes';

export function SceneMenu({ pictures, insert, disabled }: {
  pictures: Picture[]; insert: (name: string) => void; disabled?: boolean;
}) {
  return <select disabled={disabled} aria-label="Insert scene" value="" onChange={e => insert(quoteSceneName(e.target.value))}>
    <option value="" disabled>+ Scene</option>
    {pictures.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
    {!pictures.length && <option disabled>Add a background first</option>}
  </select>;
}

/** Load every distinct picture before exposing playback controls. Moving a cut does not reload it. */
export function useRoomImages(cuts?: SceneCut[], pictures?: Record<string, string>) {
  const key = JSON.stringify([...new Map(cuts?.map(c => [c.id, c.name]))].sort());
  const [loaded, setLoaded] = useState<{ key: string; pictures?: Record<string, string>; missing?: string }>();
  useEffect(() => {
    if (key === '[]') return;
    let live = true;
    const rooms: [string, string][] = JSON.parse(key);
    const deleted = (event: Event) => {
      const room = rooms.find(([id]) => id === (event as CustomEvent<string>).detail);
      if (room) {
        live = false;
        setLoaded({ key, pictures, missing: room[1] });
      }
    };
    if (!pictures) window.addEventListener('kitta:background-deleted', deleted);
    const images = rooms.map(([id, name]) => {
      const image = new Image();
      const ready = new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(name);
        image.src = pictures ? pictures[id] : '/api/backgrounds/' + id;
      });
      return { image, ready };
    });
    Promise.all(images.map(i => i.ready)).then(
      () => { if (live) setLoaded({ key, pictures }); },
      missing => { if (live) setLoaded({ key, pictures, missing }); },
    );
    return () => {
      live = false;
      window.removeEventListener('kitta:background-deleted', deleted);
      for (const { image } of images) image.onload = image.onerror = null;
    };
  }, [key, pictures]);
  if (key === '[]') return '';
  if (loaded?.key !== key || loaded.pictures !== pictures) return 'Loading backgrounds…';
  return loaded.missing ? 'Background “' + loaded.missing + '” is missing. Choose another picture.' : '';
}
