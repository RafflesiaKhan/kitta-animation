import type { AnyExpression } from '../../shared/catalog';
import type { Character3D, Gesture } from '../../shared/types';
import { openPortrait } from './stage';

export interface Look { expression?: AnyExpression; gesture?: Gesture }
const SIZE = 168;
let stage: ReturnType<typeof openPortrait> | undefined;
const made = new Map<string, string>();

/** Small still pictures of a 3D person, one per look. One hidden canvas draws them all. */
export function thumbs(character: Character3D, looks: Look[]): string[] {
  return looks.map(look => {
    const key = JSON.stringify([character.person, look]);
    let url = made.get(key);
    if (!url) {
      const canvas = (stage ??= openPortrait(document.createElement('canvas'), SIZE, SIZE)).canvas;
      stage.draw(character, 0, look);
      url = canvas.toDataURL('image/jpeg', .9);
      if (made.size > 300) made.clear();
      made.set(key, url);
    }
    return url;
  });
}
