import { expect, it } from 'vitest';
import { ALL_EXPRESSIONS } from '../../shared/catalog';
import { frameAt } from '../../shared/timeline';
import { faceWeights } from '../../src/three/map';

const still = { durationMs: 3000, cues: [], lines: [] };
it('gives each expression a distinct face and preserves blinks and speech closures', () => {
  const sample = (ms: number) => frameAt(still, ms);
  const faces = ALL_EXPRESSIONS.map(expression => {
    const weights = faceWeights(t => ({ ...sample(t), expression, blink: true, mouth: 'A' }), 500);
    expect(weights.blink).toBeCloseTo(1);
    expect(weights.aa + weights.jaw).toBe(0);
    return JSON.stringify(faceWeights(t => ({ ...sample(t), expression }), 500));
  });
  expect(new Set(faces).size).toBe(36);
});


it('blends expression and gaze without muting phonemes', () => {
  const face = (blend: number) => faceWeights(t => ({
    ...frameAt(still, t), mouth: 'D', expression: 'thinking', fromExpression: 'neutral', blend,
  }), 650);
  expect(face(.5).gazeY).toBeCloseTo(face(1).gazeY / 2);
  expect(face(.5).aa).toBeCloseTo(1);
  expect(face(1).gazeY).toBeGreaterThan(.6);
});
