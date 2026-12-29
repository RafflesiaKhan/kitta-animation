import { actionsForLibrary, LEGACY_ACTION_IDS } from './actions';
import { SVG_RIG_EXPRESSIONS, SVG_RIG_GESTURES, type SvgRigExpression, type SvgRigGesture } from './svg-rig';
import { ART_ACTIONS, EXPRESSIONS, is3D, isArt, isSvgRig, isVector, type AnyCharacter, type Expression } from './types';

export type AnyExpression = SvgRigExpression;
export const ALL_EXPRESSIONS: readonly AnyExpression[] = SVG_RIG_EXPRESSIONS;
export const ALL_GESTURES: readonly string[] = [...SVG_RIG_GESTURES, 'point', 'lookDown', 'celebrate'];
export const RIG_MOVES = ['turn','reach','crouch','jump','bow','recoil'] as const;
export type RigMove = typeof RIG_MOVES[number];
export const isRigMove = (s:string):s is RigMove => RIG_MOVES.some(id=>s===id);
export const BODY_STATES = ['walk', 'run', 'tiptoe', 'sit', ...RIG_MOVES] as const;
export type BodyState = typeof BODY_STATES[number];

export function normalizeId(s: string): string {
  const id = s.trim().toLowerCase().replace(/[\s_]+/g, '-');
  return id === 'lookdown' ? 'lookDown' : id;
}

const faces: Record<AnyExpression, Expression> = {
  neutral: 'neutral', attentive: 'neutral', focused: 'neutral',
  thinking: 'thinking', curious: 'thinking', skeptical: 'thinking', suspicious: 'thinking',
  happy: 'happy', content: 'happy', proud: 'happy', affectionate: 'happy', relieved: 'happy', smug: 'happy',
  excited: 'excited', delighted: 'excited', laughing: 'excited',
  sad: 'sad', crying: 'sad', disappointed: 'sad', tired: 'sad',
  worried: 'worried', scared: 'worried', panicked: 'worried', embarrassed: 'worried', shy: 'worried',
  angry: 'angry', furious: 'angry', annoyed: 'angry', disgusted: 'angry', determined: 'angry', unimpressed: 'angry',
  surprised: 'surprised', shocked: 'surprised', confused: 'confused', sleepy: 'sleepy', wink: 'wink',
};
export function legacyExpression(e: AnyExpression): Expression { return faces[e]; }

const gestures: Record<SvgRigGesture, typeof LEGACY_ACTION_IDS[number]> = {
  wave: 'wave', 'point-left': 'point', 'point-right': 'point', 'point-up': 'point', 'point-down': 'point',
  'present-left': 'explain', 'present-right': 'explain', explain: 'explain', shrug: 'shrug', 'palms-up': 'shrug',
  stop: 'explain', beckon: 'explain', 'thumbs-up': 'celebrate', clap: 'celebrate', 'folded-arms': 'explain',
  'hands-on-hips': 'explain', think: 'think', 'hand-to-chest': 'explain', namaste: 'explain', salute: 'explain',
  nod: 'nod', 'shake-head': 'nod', 'scratch-head': 'think', facepalm: 'think',
};
export function legacyGesture(id: string): string | null {
  if (id === 'none' || id === 'starterWalk' || LEGACY_ACTION_IDS.some(name => name === id)) return id;
  return Object.hasOwn(gestures, id) ? gestures[id as SvgRigGesture] : null;
}

export function canDraw(c: AnyCharacter): { expressions: Set<string>; gestures: Set<string>; body: Set<BodyState> } {
  if (is3D(c)) return { expressions: new Set(ALL_EXPRESSIONS), gestures: new Set(ALL_GESTURES), body: new Set(BODY_STATES) };
  if (isSvgRig(c)) return { expressions: new Set(ALL_EXPRESSIONS), gestures: new Set([...ALL_GESTURES,...actionsForLibrary().filter(a=>a.supports.includes('svg-rig')).map(a=>a.name)]), body: new Set(BODY_STATES) };
  let drawable: readonly string[] = LEGACY_ACTION_IDS;
  if (isArt(c)) {
    // The painted renderer also nods and hops the whole image without an action picture.
    drawable = ['nod', ...ART_ACTIONS.filter(id => id === 'celebrate' || c.images[id])];
  } else if (isVector(c)) {
    const capabilities = new Set(c.capabilities);
    drawable = actionsForLibrary().filter(a => {
      if (!a.supports.includes('vector') || a.name === 'none' || a.name === 'starterWalk') return false;
      const fallback = legacyGesture(a.name);
      if (fallback) return fallback === a.name;
      return a.needs.every(need => capabilities.has(need));
    }).map(a => a.name);
  }
  return { expressions: new Set(EXPRESSIONS), gestures: new Set(drawable), body: new Set(isArt(c) || isVector(c) ? ['walk', 'run', 'tiptoe'] : ['walk','run','tiptoe','sit']) };
}
