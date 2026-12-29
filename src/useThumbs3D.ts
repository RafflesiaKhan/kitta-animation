import { useEffect, useState } from 'react';
import type { Character3D } from '../shared/types';
import type { Look } from './three/thumbs';

/** Pictures of 3D people for tiles; empty while 3D loads or where the browser can't draw it. */
export function useThumbs3D(items: { character: Character3D; look: Look }[]): string[] {
  const key = JSON.stringify(items);
  const [pictures, setPictures] = useState<{ key: string; urls: string[] }>();
  useEffect(() => {
    if (key === '[]') return;
    let live = true;
    void import('./three/thumbs').then(({ thumbs }) => {
      if (live) setPictures({ key, urls: (JSON.parse(key) as typeof items).map(i => thumbs(i.character, [i.look])[0]) });
    }).catch(() => {});
    return () => { live = false; };
  }, [key]);
  return pictures?.key === key ? pictures.urls : [];
}
