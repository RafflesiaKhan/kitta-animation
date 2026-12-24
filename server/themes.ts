import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Theme, ThemeDraft } from '../shared/rooms';
import { withMetadataLock } from './backgrounds';

export class RoomError extends Error {}

export function shortText(s: unknown, limit = 600) {
  if (typeof s !== 'string' || !s.trim() || s.length > limit || /[\u0000-\u0008\u000b-\u001f]/.test(s))
    throw new RoomError('Enter non-empty text up to ' + limit + ' characters.');
  return s.trim();
}

export function themeDraft(data: unknown): ThemeDraft {
  if (
    !data ||
    typeof data !== 'object' ||
    Object.keys(data).some(
      (k) => !['name', 'description', 'palette', 'style', 'lighting', 'cameraHeight', 'floorLine', 'items'].includes(k),
    )
  )
    throw new RoomError('Invalid theme fields.');
  const { name, description, palette, style, lighting, cameraHeight, floorLine, items } = data as ThemeDraft;
  if (!Number.isInteger(floorLine) || floorLine < 800 || floorLine > 1040)
    throw new RoomError('Choose a floor line between 800 and 1040 px.');
  if (!Array.isArray(items) || items.length < 1 || items.length > 12)
    throw new RoomError('Include 1–12 recurring items.');
  if (!Array.isArray(palette) || palette.length < 8 || palette.length > 14)
    throw new RoomError('Include 8–14 named colours.');
  const colors = palette.map((c) => {
    if (!c || Object.keys(c).length !== 2 || typeof c.hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(c.hex))
      throw new RoomError('Use named six-digit hex colours.');
    return { name: shortText(c.name, 60), hex: c.hex.toLowerCase() };
  });
  if (
    new Set(colors.map((c) => c.name.toLowerCase())).size !== colors.length ||
    new Set(colors.map((c) => c.hex)).size !== colors.length
  )
    throw new RoomError('Give each colour a different name and value.');
  return {
    name: shortText(name, 100),
    description: shortText(description),
    palette: colors,
    style: shortText(style),
    lighting: shortText(lighting),
    cameraHeight: shortText(cameraHeight),
    floorLine,
    items: items.map((item) => shortText(item, 120)),
  };
}

export async function listThemes(root: string): Promise<Theme[]> {
  try {
    const data = JSON.parse(await readFile(join(root, 'themes.json'), 'utf8'));
    if (!Array.isArray(data)) throw Error();
    return data.map(({ id, ...draft }) => {
      if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw Error();
      return { id, ...themeDraft(draft) };
    });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new RoomError('Theme storage is unreadable.');
  }
}

export function saveTheme(root: string, input: ThemeDraft & { id?: string }) {
  const { id, ...draft } = input;
  const theme = { id: id ?? randomUUID(), ...themeDraft(draft) };
  return withMetadataLock(root, async () => {
    const themes = await listThemes(root);
    if (id !== undefined && !themes.some((t) => t.id === id)) throw new RoomError('Theme not found.');
    if (themes.some((t) => t.id !== id && t.name.toLowerCase() === theme.name.toLowerCase()))
      throw new RoomError('Choose a different theme name.');
    await mkdir(root, { recursive: true });
    const file = join(root, 'themes.json'),
      temp = file + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temp, JSON.stringify([...themes.filter((t) => t.id !== id), theme], null, 2), { flag: 'wx' });
      await rename(temp, file);
    } finally {
      await rm(temp, { force: true });
    }
    return theme;
  });
}
