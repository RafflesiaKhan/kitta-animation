export interface ThemeDraft {
  name: string;
  description: string;
  palette: { name: string; hex: string }[];
  style: string;
  lighting: string;
  cameraHeight: string;
  floorLine: number;
  items: string[];
}

export interface Theme extends ThemeDraft {
  id: string;
}

export interface RoomJob {
  id: string;
  name: string;
  description: string;
  provider: 'openai' | 'anthropic';
  model: string;
  theme?: Theme;
  rounds: number;
  cost: number;
  unpriced?: boolean;
  status: 'running' | 'failed' | 'paused' | 'cancelled' | 'preview';
  error?: string;
  corrected?: string[];
  hasImage?: boolean;
  resumeOffer?: RoomLibrary['offer'];
}
export interface RoomLibrary {
  themes: Theme[];
  jobs: RoomJob[];
  offer: { available: boolean; provider: string; model: string; room: number | null; theme: number | null };
  draft?: { theme: ThemeDraft; cost: number | null };
  saved?: Theme;
  approved?: import('./types').BackgroundRecord;
}
