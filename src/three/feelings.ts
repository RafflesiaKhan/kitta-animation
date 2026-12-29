import type { AnyExpression } from '../../shared/catalog';

export const REST_FACE = {
  aa: 0, ih: 0, ou: 0, ee: 0, oh: 0, blink: 0, blinkRight: 0,
  smile: 0, sad: 0, angry: 0, surprised: 0, relaxed: 0,
  brow: 0, arch: 0, gazeX: 0, gazeY: 0, slant: 0, jaw: 0, purse: 0,
  flush: 0, tears: 0, tilt: 0, pitch: 0,
};
export type FaceWeights = typeof REST_FACE;

// Brow height and asymmetry, gaze and mouth shape are independent of speech.
// Head angles are in radians. A positive pitch lowers the chin.
export const FEELING: Record<AnyExpression, Partial<FaceWeights>> = {
  neutral: {},
  attentive: { brow: .55, surprised: .42, pitch: .06 },
  focused: { relaxed: .42, angry: .46, brow: -.45, pitch: .12, gazeY: .32 },
  thinking: { gazeX: .8, gazeY: .85, arch: .86, purse: .55, tilt: -.14, pitch: -.11 },
  curious: { surprised: .45, arch: .7, smile: .3, tilt: .24 },
  happy: { smile: .86 },
  content: { smile: .53, relaxed: .75, pitch: -.05 },
  excited: { smile: 1, jaw: .44, surprised: .94, pitch: -.12 },
  delighted: { smile: 1, relaxed: 1.75, brow: .6, jaw: .4, flush: .5, tilt: -.12 },
  laughing: { smile: 1, relaxed: 2, jaw: .92, pitch: -.24 },
  proud: { smile: .62, pitch: -.24, gazeY: -.66, brow: .36, relaxed: .38 },
  affectionate: { smile: .75, sad: .32, relaxed: .56, tilt: .19, flush: .9 },
  relieved: { smile: .38, relaxed: 2, sad: .24, pitch: .13, jaw: .18 },
  sad: { sad: .9, pitch: .14, gazeY: -.6 },
  crying: { sad: 1, relaxed: 1.9, tears: 1, jaw: .48, pitch: .16 },
  worried: { sad: .78, brow: .78, gazeX: -.55, purse: .28, tilt: -.07 },
  scared: { sad: .85, surprised: .95, jaw: .45, pitch: -.09, purse: .36 },
  panicked: { sad: .75, surprised: 1, brow: .8, gazeX: .83, jaw: .85, tilt: -.17 },
  embarrassed: { smile: .34, slant: .52, gazeY: -.9, gazeX: -.7, pitch: .16, flush: 1 },
  shy: { smile: .51, gazeX: .92, gazeY: .6, pitch: .26, tilt: -.18, flush: .74 },
  disappointed: { sad: .66, relaxed: .87, gazeY: -.83, pitch: .28, brow: -.32 },
  angry: { angry: .94, pitch: .1, brow: -.22 },
  furious: { angry: 1.3, surprised: .6, pitch: .2, jaw: .43, flush: 1 },
  annoyed: { angry: .56, relaxed: .82, gazeX: .85, slant: -.5, tilt: .09 },
  disgusted: { angry: .62, arch: -.78, slant: .94, jaw: .2, pitch: -.14, tilt: -.2 },
  determined: { angry: .92, smile: .49, gazeY: .45, pitch: .22, relaxed: .32 },
  suspicious: { angry: .66, relaxed: 1, gazeX: -.97, arch: .36, tilt: -.11 },
  skeptical: { arch: 1, relaxed: .63, slant: -.55, tilt: .17, pitch: -.08 },
  smug: { smile: .56, slant: .83, arch: .83, relaxed: .77, pitch: -.19 },
  unimpressed: { relaxed: 1.14, brow: -.45, gazeY: .48, pitch: -.1 },
  surprised: { surprised: .93, jaw: .48, purse: .85 },
  shocked: { surprised: 1, brow: .82, jaw: .94, pitch: -.16, purse: .42 },
  confused: { arch: -.96, sad: .32, slant: .45, tilt: -.24, gazeX: .4 },
  sleepy: { relaxed: .68, pitch: .21, gazeY: -.5, jaw: .24, purse: .6 },
  tired: { relaxed: 1.23, sad: .44, pitch: .21, tilt: .16, brow: -.45 },
  wink: { smile: .85, arch: .46, tilt: -.15, slant: .3 },
};
