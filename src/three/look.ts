import { STARTERS_3D } from '../../shared/people3d';
import type { Room3D } from '../../shared/rooms3d';
import { IDLE_3D } from '../../shared/studio3d';
import { openScene } from './stage';

/** A still of a background with two people in it, for the AI that is building it. */
export function pictureOf(room: Room3D): string {
  const canvas = document.createElement('canvas');
  const people = ['Nina', 'Milo'].map((name, i) => ({ id: name, character: STARTERS_3D.find(s => s.name === name)!.character, x: i ? .66 : .34, groundY: .55, scale: 1, flip: false, idleOffsetMs: 0, timeline: IDLE_3D }));
  const stage = openScene(canvas, { space: '3d', title: '', audioId: '', durationMs: IDLE_3D.durationMs, background: room.id, rooms: [room],
    shots: [{ startMs: 0, name: 'Wide', zoom: 1, focusX: .5, focusY: .5 }], actors: people }, 960, 540);
  try { stage.draw(1000); return canvas.toDataURL('image/jpeg', .9); }
  finally { stage.dispose(); }
}
