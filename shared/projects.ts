import type { SavedActor, SavedScene, Scene } from './scene';
import type { Expression, Gesture, MouthCue, Timeline } from './types';

import type { TtsProvider } from './voices';
import type { Performance, Span } from './performance';

export type ProjectStyle = 'svg' | 'ai' | '3d';

export interface MediaAsset {
  libraryBackgroundId?: string;
  id: string;
  name: string;
  kind: 'image' | 'svg' | 'audio';
  mime: string;
  location: string;
  provenance: 'imported' | 'first-scene' | 'performance';
  retry?: { episodeId: string; audioKey: string; durationMs: number; spans: Span[] };
}

export interface CharacterAsset {
  id: string;
  name: string;
  kind: 'character';
  characterId: string;
  provenance: 'saved-character';
}

export type ProjectAsset = MediaAsset | CharacterAsset;

export interface ProjectScene extends Omit<SavedScene, 'audioId' | 'background' | 'actors'> {
  performance?: Performance;
  id: string;
  audioAssetId: string;
  backgroundAssetId: string;
  actors: (Omit<SavedActor, 'timeline'> & { timeline: Omit<Timeline, 'cues'> & { cues: (MouthCue & { id: string })[] } })[];
}

export interface ProjectVoice {
  /** mac: the voices built into macOS (free, offline). */
  provider: TtsProvider | 'mac';
  voice: string;
  engine: string;
  speaker: string;
  variability: 'steady' | 'varied';
}

export interface ProjectCharacterInput {
  name: string;
  anchorY: number;
  voice: ProjectVoice;
  character: SavedActor['character'];
}

export interface ProjectCharacter extends ProjectCharacterInput {
  id: string;
}

export interface EpisodeSceneInput {
  characterId: string;
  backgroundAssetId: string;
  expression: Expression;
  gesture: Gesture;
  x: number;
  scale: number;
  groundY: number;
  /** Optional episode-local override; the project character default remains shared. */
  voice?: ProjectVoice;
}

export interface EpisodeScene extends EpisodeSceneInput {
  id: string;
}

export interface ProjectScenePreview {
  scene: Scene;
  audioUrl: string | null;
}

export interface Episode {
  id: string;
  title: string;
  projectScene?: ProjectScene | EpisodeScene;
}

export interface Project {
  themeId?: string;
  id: string;
  name: string;
  premise: string;
  style: ProjectStyle;
  createdAt?: string;
  assets: ProjectAsset[];
  characters?: ProjectCharacter[];
  episodes: Episode[];
}
