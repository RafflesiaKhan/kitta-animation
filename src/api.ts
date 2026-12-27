import type { Episode, EpisodeSceneInput, Project, ProjectCharacterInput, ProjectScene, ProjectScenePreview, ProjectStyle } from '../shared/projects';
import type { TtsProvider, VoiceStudioInfo } from '../shared/voices';
import type { PerformanceInput } from '../shared/performance';
import type { UsageReport } from '../shared/usage';
import type { AgeGroup } from '../shared/age';
import type { VectorJob } from '../shared/vector-job';
import type { RigJob, RigModel, RigProvider } from '../shared/svg-rig-job';
import type { SvgRigCharacter } from '../shared/svg-rig';
import type { Scene } from '../shared/scene';
import type { AnyCharacter, ArtCharacter, VectorCharacter, ArtPose, ImageProvider, Expression, ExportFormat, Gesture, Line, Marks, MouthCue, ScriptLineInput, Timeline, BackgroundRecord } from '../shared/types';
import type { KnownModel } from '../shared/prices';
import type { UsageHistory } from '../shared/usage';

export interface SettingsResponse { settings: Record<string, { configured: boolean; source: 'settings'|'env'|'default'|'unset'; value?: string }>; models: Record<string, { provider: string; model: string }>; defaults: { voice: string; image: string; vector: string }; catalog: KnownModel[]; auth: { configured: boolean; authenticated: boolean } }
export const getSettings = () => getJson<SettingsResponse>('/api/settings');
export const updateSettings = (patch: Record<string, string | null>) => post<SettingsResponse>('/api/settings', { ...projectJson(patch), method: 'PUT' });
export const testSettingProvider = (provider: string, key?: string) => post<{ ok: boolean; message: string }>(`/api/settings/test/${encodeURIComponent(provider)}`, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(key ? { key } : {}) });
export const authStatus = () => getJson<{ configured: boolean; authenticated: boolean }>('/api/auth/status');
export const setupPassword = (password: string) => post<{ authenticated: boolean }>('/api/auth/setup', projectJson({ password }));
export const login = (password: string) => post<{ authenticated: boolean }>('/api/auth/login', projectJson({ password }));
export const logout = () => post<void>('/api/auth/logout', {});
export const usageHistory = (days = 30) => getJson<UsageHistory>(`/api/usage/history?days=${days}`);

async function post<T>(url: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { method: 'POST', ...init });
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = typeof body.error === 'string' ? body.error : `Request failed (${res.status})`;
    throw Object.assign(new Error(message), { status: res.status });
  }
  return body as T;
}

export function uploadAudio(file: File): Promise<{ audioId: string; durationMs: number }> {
  const form = new FormData();
  form.append('file', file);
  return post('/api/audio', { body: form });
}

export const listBackgrounds = () => getJson<{ backgrounds: BackgroundRecord[] }>('/api/backgrounds').then((body) => body.backgrounds);
export function uploadBackground(file: File): Promise<BackgroundRecord> {
  const form = new FormData();
  form.append('file', file);
  return post<{ background: BackgroundRecord }>('/api/backgrounds', { body: form }).then((body) => body.background);
}
export async function deleteBackground(id: string): Promise<void> {
  const res = await fetch(`/api/backgrounds/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok && res.status !== 404) throw new Error('Delete failed.');
}

export async function lipsync(audioId: string, dialog?: string): Promise<MouthCue[]> {
  const { cues } = await post<{ cues: MouthCue[] }>('/api/lipsync', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audioId, dialog }),
  });
  return cues;
}

export async function health(): Promise<{ rhubarb: boolean; gemini: boolean; imageProviders?: ImageProvider[]; ttsProviders?: TtsProvider[]; vectorDraw?: boolean; vectorDrawProvider?: 'anthropic' | 'openai' }> {
  const res = await fetch('/api/health');
  return res.json();
}

/** Script directions can return marks and a match source, or warnings on their own. */
export function tts(lines: ScriptLineInput[], provider?: TtsProvider, engine?: string, startX?: number, space?: '3d', /** Where a 3D person starts. */ stage?: { room: string } & Partial<import('../shared/floor3d').Place>): Promise<{ audioId: string; durationMs: number; lines: Line[]; cues: MouthCue[]; marks?: Marks; scenes?: Timeline["scenes"]; warnings?: string[]; directedBy?: 'exact' | 'gemini' | 'openai' | 'keywords' }> {
  return post('/api/tts', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines, provider, engine: engine || undefined, startX, space, stage }) });
}

/** Speaks one script line and returns its audio, for the per-line preview (no lip sync). */
export async function previewLine(line: ScriptLineInput, provider?: TtsProvider, engine?: string): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch('/api/tts/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ line, provider, engine: engine || undefined }) });
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  if (res.ok) return res.blob();
  const body = await res.json().catch(() => ({}));
  throw new Error(typeof body.error === 'string' ? body.error : `Request failed (${res.status})`);
}

/** Status, engines and voices of the local VoiceStudio; null if our server can't be reached. */
/** The voices built into this Mac; none on other computers. */
export const macVoices = () => getJson<{ voices?: { id: string; label: string }[] }>('/api/projects/mac-voices').then(b => b.voices ?? [], () => []);
/** The voices on the ElevenLabs account; null when they can't be loaded (no key, bad key, offline). */
export async function elevenVoices(): Promise<{ id: string; label: string; kind: 'default' }[] | null> {
  try {
    const res = await fetch('/api/elevenlabs/voices');
    return res.ok ? (await res.json()).voices : null;
  } catch {
    return null;
  }
}

export async function voiceStudio(): Promise<VoiceStudioInfo | null> {
  try {
    const res = await fetch('/api/voicestudio');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export function autoTag(texts: string[]): Promise<{ expression: Expression; gesture: Gesture }[]> {
  return post<{ tags: { expression: Expression; gesture: Gesture }[] }>('/api/autotag', {
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ texts }),
  }).then((r) => r.tags);
}

export function transcribe(audioId: string): Promise<{ text: string; startMs: number; endMs: number }[]> {
  return post<{ lines: { text: string; startMs: number; endMs: number }[] }>('/api/transcribe', {
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audioId }),
  }).then((r) => r.lines);
}

/** The saved AI characters; an empty list if the server can't be reached. */
export async function listCharacters(): Promise<ArtCharacter[]> {
  try {
    const res = await fetch('/api/characters');
    const body = res.ok ? await res.json() : null;
    return Array.isArray(body?.characters) ? body.characters : [];
  } catch {
    return [];
  }
}

/** The saved vector-avator characters; an empty list if the server can't be reached. */
export async function listVectorCharacters(): Promise<VectorCharacter[]> {
  try {
    const res = await fetch('/api/vector-characters');
    const body = res.ok ? await res.json() : null;
    return Array.isArray(body?.characters) ? body.characters : [];
  } catch {
    return [];
  }
}

/** Adds the bundled sample character (or returns the one already added). */
export function addVectorSample(): Promise<VectorCharacter> {
  return post<{ character: VectorCharacter }>('/api/vector-characters/sample', {}).then((r) => r.character);
}

export async function deleteVectorCharacter(id: string): Promise<void> {
  const res = await fetch(`/api/vector-characters/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Delete failed.');
}

export interface CreateCharacterInput { ageGroup?: AgeGroup; description: string; name: string; style: string; provider: ImageProvider; reference?: File }

export function createCharacter({ ageGroup = 'auto', description, name, style, provider, reference }: CreateCharacterInput): Promise<ArtCharacter> {
  const form = new FormData();
  form.append('provider', provider);
  form.append('description', description);
  form.append('ageGroup', ageGroup);
  form.append('name', name);
  form.append('style', style);
  if (reference) form.append('reference', reference);
  return post<{ character: ArtCharacter }>('/api/characters', { body: form }).then((r) => r.character);
}

export function generatePose(id: string, pose: ArtPose): Promise<ArtCharacter> {
  return post<{ character: ArtCharacter }>(`/api/characters/${id}/poses/${pose}`, {}).then((r) => r.character);
}

export function measureMouths(id: string): Promise<ArtCharacter> {
  return post<{ character: ArtCharacter }>(`/api/characters/${id}/mouths`, {}).then((r) => r.character);
}

export function setMouthPoint(id: string, x: number, y: number): Promise<ArtCharacter> {
  return post<{ character: ArtCharacter }>(`/api/characters/${id}/mouth-point`, { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ x, y }) }).then((r) => r.character);
}

export async function deleteCharacter(id: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api/characters/${id}`, { method: 'DELETE' });
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  if (!res.ok && res.status !== 404) throw new Error('Delete failed.');
}

export interface ExportBody { character: AnyCharacter; timeline: Timeline; audioId: string; format: ExportFormat; composition?: import('../shared/types').StudioComposition }

/** Starts an export and resolves with the download URL, reporting 0..1 progress from the NDJSON stream. */
export async function exportVideo(body: ExportBody, onProgress: (p: number) => void): Promise<string> {
  let res: Response;
  try {
    res = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  if (!res.ok || !res.body) {
    const err = await res.json().catch(() => ({}));
    throw new Error(typeof err.error === 'string' ? err.error : `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let url: string | null = null;
  const handle = (line: string) => {
    if (!line.trim()) return;
    const msg = JSON.parse(line);
    if (typeof msg.error === 'string') throw new Error(msg.error);
    if (msg.done && typeof msg.url === 'string') url = msg.url;
    else if (typeof msg.progress === 'number') onProgress(msg.progress);
  };
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    lines.forEach(handle);
  }
  handle(buffer);
  if (!url) throw new Error('Export failed. Please try again.');
  return url;
}

/** A saved scene, built by `npm run scene`. */
export async function getScene(name: string): Promise<Scene> {
  let res: Response;
  try {
    res = await fetch(`/api/scenes/${encodeURIComponent(name)}`);
  } catch {
    throw new Error('Could not reach the server. Is it running?');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(typeof body.error === 'string' ? body.error : `Request failed (${res.status})`);
  return body as Scene;
}

/** Token telemetry from the server; null if it can't be reached. */
export async function usage(): Promise<UsageReport | null> {
  try {
    const res = await fetch('/api/usage');
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

export async function resetUsage(): Promise<void> {
  await fetch('/api/usage', { method: 'DELETE' }).catch(() => {});
}

const projectsUrl = '/api/projects';
const projectUrl = (id: string) => projectsUrl + '/' + id;
const episodeUrl = (projectId: string, id: string) => projectUrl(projectId) + '/episodes/' + id;

async function getJson<T>(url: string): Promise<T> {
  let response: Response;
  try { response = await fetch(url); }
  catch { throw new Error('Could not reach the server. Is it running?'); }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body.error === 'string' ? body.error : 'Request failed (' + response.status + ')');
  return body as T;
}

function projectJson(body: object): RequestInit {
  return { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

export const listProjectCharacters = () => getJson<{ characters: ArtCharacter[] }>('/api/characters').then(body => body.characters);
export const listProjects = () => getJson<Project[]>(projectsUrl);
export const getProject = (id: string) => getJson<Project>(projectUrl(id));
export const createProject = (body: { name: string; premise: string; style: ProjectStyle }) => post<Project>(projectsUrl, projectJson(body));
export const importProjectAsset = (id: string, body: FormData) => post<Project>(projectUrl(id) + '/assets', { body });
export const createEpisode = (id: string, title: string) => post<Episode>(projectUrl(id) + '/episodes', projectJson({ title }));
export const saveFirstScene = (projectId: string, id: string) => post<ProjectScene>(episodeUrl(projectId, id) + '/sample', {});
export const getEpisodeScene = (projectId: string, id: string) => getJson<ProjectScenePreview>(episodeUrl(projectId, id) + '/scene');

export const saveProjectCharacter = (id: string, character: ProjectCharacterInput, characterId?: string) =>
  post<Project>(projectUrl(id) + '/characters' + (characterId ? '/' + characterId : ''), { ...projectJson(character), method: characterId ? 'PATCH' : 'POST' });
export const savePerformance = (projectId: string, id: string, input: PerformanceInput, revision: string | null) =>
  post<Project>(episodeUrl(projectId, id) + '/performance', { ...projectJson({ input, revision }), method: 'PUT' });

export const saveEpisodeScene = (projectId: string, episodeId: string, input: EpisodeSceneInput) =>
  post<Episode>(episodeUrl(projectId, episodeId) + '/scene', { ...projectJson(input), method: 'PUT' });

export async function renderEpisodeScene(projectId: string, id: string): Promise<Blob> {
  let response: Response;
  try { response = await fetch(episodeUrl(projectId, id) + '/render', { method: 'POST' }); }
  catch { throw new Error('Could not reach the server. Is it running?'); }
  if (response.ok) return response.blob();
  const body = await response.json().catch(() => ({}));
  throw new Error(typeof body.error === 'string' ? body.error : 'Render failed (' + response.status + ')');
}

// ---------- vector characters created in the background ----------
export interface CreateVectorInput { ageGroup?: AgeGroup; description: string; name: string; provider: ImageProvider; reference?: File }

export const listVectorJobs = () => getJson<{ jobs: VectorJob[] }>('/api/vector-jobs').then((b) => b.jobs);
export const getVectorJob = (id: string) => getJson<{ job: VectorJob }>(`/api/vector-jobs/${id}`).then((b) => b.job);
export const cancelVectorJob = (id: string) => post<{ job: VectorJob }>(`/api/vector-jobs/${id}/cancel`, {}).then((b) => b.job);
export const resumeVectorJob = (id: string) => post<{ job: VectorJob }>(`/api/vector-jobs/${id}/resume`, {}).then((b) => b.job);
export async function discardVectorJob(id: string): Promise<void> {
  const res = await fetch(`/api/vector-jobs/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Could not discard it.');
}
export function startVectorJob({ ageGroup = 'auto', description, name, provider, reference }: CreateVectorInput): Promise<VectorJob> {
  const form = new FormData();
  form.append('provider', provider);
  form.append('description', description);
  form.append('ageGroup', ageGroup);
  form.append('name', name);
  if (reference) form.append('reference', reference);
  return post<{ job: VectorJob }>('/api/vector-jobs', { body: form }).then((b) => b.job);
}

// ---------- reference-made SVG characters (server/svg-rig-storage.ts, server/svg-rig-create.ts) ----------
export interface CreateRigInput { ageGroup?: AgeGroup;
  description: string;
  name: string;
  provider: RigProvider;
  model: string;
  reference: File;
  paintFront: RigJob['paintFront'];
  painter?: ImageProvider;
}

export const listRigCharacters = () => getJson<{ characters: SvgRigCharacter[] }>('/api/rig-characters').then((b) => b.characters);
export const addRigSample = () => post<{ character: SvgRigCharacter }>('/api/rig-characters/sample', {}).then((b) => b.character);
export async function deleteRigCharacter(id: string): Promise<void> {
  const res = await fetch(`/api/characters/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Delete failed.');
}
export const listRigModels = () => getJson<{ models: RigModel[]; painters: ImageProvider[] }>('/api/rig-models');
export const listRigJobs = () => getJson<{ jobs: RigJob[] }>('/api/rig-jobs').then((b) => b.jobs);
export const getRigJob = (id: string) => getJson<{ job: RigJob }>(`/api/rig-jobs/${id}`).then((b) => b.job);
export const cancelRigJob = (id: string) => post<{ job: RigJob }>(`/api/rig-jobs/${id}/cancel`, {}).then((b) => b.job);
export const resumeRigJob = (id: string) => post<{ job: RigJob }>(`/api/rig-jobs/${id}/resume`, {}).then((b) => b.job);
export async function discardRigJob(id: string): Promise<void> {
  const res = await fetch(`/api/rig-jobs/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Could not discard it.');
}
export function startRigJob({ ageGroup = 'auto', description, name, provider, model, reference, paintFront, painter }: CreateRigInput): Promise<RigJob> {
  const form = new FormData();
  form.append('provider', provider);
  form.append('model', model);
  form.append('description', description);
  form.append('ageGroup', ageGroup);
  form.append('name', name);
  form.append('reference', reference);
  form.append('paintFront', paintFront);
  if (painter) form.append('painter', painter);
  return post<{ job: RigJob }>('/api/rig-jobs', { body: form }).then((b) => b.job);
}

export const roomLibrary = () => getJson<import('../shared/rooms').RoomLibrary>('/api/rooms');
export interface PersonOffer { provider: string; model: string; available: boolean; room: number | null }
export const personOffer = () => getJson<PersonOffer>('/api/people3d');
export const describePerson = (body: object) => post<{ character: import('../shared/types').Character3D; note: string }>('/api/people3d', projectJson(body));
export const rooms3D = () => getJson<import('../shared/rooms3d').RoomLibrary3D>('/api/rooms3d');
export const updateRooms3D = (body: object) => post<import('../shared/rooms3d').RoomLibrary3D & { started?: string }>('/api/rooms3d', projectJson(body));
export const roomUpdate = (body: object) => post<import('../shared/rooms').RoomLibrary>('/api/rooms', projectJson(body));
export const renameProjectPicture = (id: string, assetId: string, name: string) =>
  post<Project>(projectUrl(id) + '/assets/' + encodeURIComponent(assetId) + '/rename', projectJson({ name }));
export const projectRoom = (id: string, operation: 'theme' | 'background', body: object) =>
  post<Project & { alreadyAdded?: boolean }>(projectUrl(id) + '/' + operation, projectJson(body));
