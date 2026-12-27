import type { Scene } from '../../shared/scene';
import { STAGE_H, STAGE_W } from '../../shared/scene';
import { FPS } from '../../shared/timeline';
import { openScene } from './stage';

const GROUP = 12; // frames per request

async function send(url: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try { response = await fetch(url, { method: 'POST', ...init }); }
  catch { throw new Error('Could not reach the server. Is it running?'); }
  if (response.ok) return response;
  const body = await response.json().catch(() => ({}));
  throw new Error(typeof body.error === 'string' ? body.error : 'Render failed (' + response.status + ')');
}

/** Not canvas.toBlob: browsers wait for idle time to run it, which can stall for ever in a tab nobody is looking at. */
function jpegOf(canvas: HTMLCanvasElement): Uint8Array<ArrayBuffer> {
  const [type, data] = canvas.toDataURL('image/jpeg', .95).split(',');
  if (!type.includes('image/jpeg') || !data) throw new Error('Could not draw the video. Reload the page and try again.');
  const bytes = atob(data), out = new Uint8Array(bytes.length);
  for (let i = 0; i < out.length; i++) out[i] = bytes.charCodeAt(i);
  return out;
}

/** Draws a scene frame by frame here and lets the server join the frames with the sound. */
async function render({ id, total }: { id: string; total: number }, scene: Scene, width: number, height: number, onProgress: (share: number) => void): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const stage = openScene(canvas, scene, width, height);
  const url = '/api/projects/render3d/' + id;
  try {
    let sending: Promise<unknown> = Promise.resolve();
    for (let first = 0; first < total; first += GROUP) {
      const frames: Uint8Array<ArrayBuffer>[] = [];
      for (let i = first; i < Math.min(total, first + GROUP); i++) {
        stage.draw(i * 1000 / FPS);
        frames.push(jpegOf(canvas));
      }
      await sending; // one request at a time keeps the frames in order, while the next group is drawn
      sending = send(url + '/frames?first=' + first + '&sizes=' + frames.map(f => f.length).join(), { headers: { 'Content-Type': 'image/jpeg' }, body: new Blob(frames, { type: 'image/jpeg' }) });
      sending.catch(() => {}); // reported by the next await
      onProgress(Math.min(1, (first + GROUP) / total));
    }
    await sending;
    return await (await send(url + '/finish')).blob();
  } finally { stage.dispose(); }
}

export async function renderScene3D(projectId: string, episodeId: string, onProgress: (share: number) => void): Promise<Blob> {
  const { scene, ...job } = await (await send('/api/projects/' + projectId + '/episodes/' + episodeId + '/render3d')).json() as { id: string; total: number; scene: Scene };
  return render(job, scene, STAGE_W, STAGE_H, onProgress);
}

/** The home page's video: one person and an uploaded or generated voiceover. */
export async function renderStudio3D(scene: Scene, audioId: string, width: number, height: number, onProgress: (share: number) => void, circle?: 'webm' | 'mov'): Promise<Blob> {
  const job = await (await send('/api/export3d', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audioId, durationMs: scene.durationMs, circle }) })).json();
  return render(job, scene, width, height, onProgress);
}
