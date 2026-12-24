import { encodedFrameMs } from './timeline';

export interface Picture { id: string; name: string }
export interface SceneCut extends Picture { startMs: number }

const key = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase().replace(/\.(png|jpe?g|webp|svg)$/, '').trim();

export function matchScene(name: string, pictures: Picture[]): Picture | string {
  const wanted = key(name);
  if (!wanted) return 'Add a background name inside [scene: …].';
  const matches = pictures.filter(p => key(p.name) === wanted);
  if (!matches.length) return 'Unknown background “' + name + '”.';
  if (matches.length > 1) return 'Multiple backgrounds match “' + name + '”. Rename one to make it unique.';
  const { id, name: label } = matches[0];
  return { id, name: label };
}

export function sceneAt(scenes: SceneCut[] | undefined, ms: number, durationMs: number) {
  const time = encodedFrameMs(ms, durationMs);
  for (let i = (scenes?.length ?? 0) - 1; i >= 0; i--) {
    if (scenes![i].startMs <= time) return scenes![i];
  }
}

export function studioScenes(texts: string[], pictures: Picture[], spans?: { startMs: number }[]) {
  const scenes: SceneCut[] = [];
  const warnings: string[] = [];
  texts.forEach((text, i) => {
    const tags = [...text.matchAll(/\[\s*scene\s*:\s*([^\]]*)\]/gi)];
    if (!tags.length) return;
    const prefix = text.slice(0, tags[0].index).replace(/\[[^\]]*\]|<[^>]*>/g, '').trim();
    const result = prefix || tags.length > 1 ? 'Put one scene tag before the spoken words.'
      : matchScene(tags[0][1].trim(), pictures);
    if (typeof result === 'string') warnings.push('Line ' + (i + 1) + ': ' + result + ' Keeping the previous background.');
    else if (spans) scenes.push({ ...result, startMs: i ? spans[i].startMs : 0 });
  });
  return { scenes, warnings };
}
