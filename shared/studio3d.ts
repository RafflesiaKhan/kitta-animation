import { isRoomId, type Room3D } from './rooms3d';
import type { Scene, Shot } from './scene';
import type { SceneCut } from './scenes';
import type { Character3D, Timeline } from './types';

// The home page (one character, one voiceover) in 3D.

export const SHOTS_3D = [{ id: 'medium', name: 'Medium', zoom: 1.2 }, { id: 'close', name: 'Close', zoom: 1.65 }, { id: 'full', name: 'Full body', zoom: 1 }] as const;
export interface Studio3D { name: string; character: Character3D; room: string; shot: typeof SHOTS_3D[number]['id'] }

const isRoom = (cut: SceneCut) => isRoomId(cut.id);

/** 2D and 3D share a voiceover but not backgrounds or body moves: keep what this one can show. */
export function timelineIn(space: '2d' | '3d', timeline: Timeline | null): Timeline | null {
  if (!timeline) return null;
  const { scenes, marks, ...rest } = timeline;
  if (space === '2d' && !scenes?.some(isRoom)) return timeline;
  const kept = scenes?.filter(cut => isRoom(cut) === (space === '3d'));
  return { ...rest, ...(kept?.length ? { scenes: kept } : {}),
    ...(marks ? { marks: space === '3d' ? { expressions: marks.expressions, actions: marks.actions } : marks } : {}) };
}

/** Scene changes edited in one space keep the other's. */
export const withScenes = (space: '2d' | '3d', timeline: Timeline, edited: SceneCut[]): Timeline =>
  ({ ...timeline, scenes: [...(timeline.scenes ?? []).filter(cut => isRoom(cut) !== (space === '3d')), ...edited] });

/** Someone breathing and blinking before there is a voiceover. */
export const IDLE_3D: Timeline = { durationMs: 600_000, cues: [], lines: [] };

export function studioScene(studio: Studio3D, timeline: Timeline | null, rooms: Room3D[] = []): Scene {
  const shot: Shot = { startMs: 0, name: studio.shot, zoom: SHOTS_3D.find(s => s.id === studio.shot)!.zoom, focusX: .5, focusY: .5 };
  const shown = timelineIn('3d', timeline) ?? IDLE_3D;
  return { space: '3d', title: studio.name, audioId: '', durationMs: shown.durationMs, background: studio.room, rooms, shots: [shot],
    ...(shown.scenes ? { scenes: shown.scenes } : {}),
    actors: [{ id: 'studio', character: studio.character, x: .5, groundY: .5, scale: 1, flip: false, idleOffsetMs: 0, timeline: shown }] };
}
