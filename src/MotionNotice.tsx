import { actionFor, isDeletedAction } from '../shared/actions';
import { canDraw, legacyExpression, legacyGesture } from '../shared/catalog';
import { marksOf } from '../shared/marks';
import { is3D, isStarter, type AnyCharacter, type Timeline } from '../shared/types';

function changes(character: AnyCharacter, timeline: Timeline) {
  const { expressions, gestures, body } = canDraw(character), marks = marksOf(timeline);
  const differences = new Set<string>();
  for (const { expression } of marks.expressions) {
    if (!expressions.has(expression)) differences.add(expression + ' → ' + legacyExpression(expression));
  }
  for (const { gesture } of marks.actions) {
    if (gestures.has(gesture) || isDeletedAction(gesture) || (isStarter(character) && gesture === 'starterWalk')) continue;
    if (is3D(character) && gesture !== 'starterWalk' && actionFor(gesture)?.supports.includes('vector')) continue;
    const fallback = legacyGesture(gesture);
    differences.add(gesture + ' → ' + (fallback && gestures.has(fallback) ? fallback : 'skipped'));
  }
  for (const mark of marks.body ?? []) {
    if (!body.has(mark.state)) differences.add(mark.state + ' → ' + (mark.fallback ?? 'skipped'));
  }
  return [...differences];
}

/** Warn before a switch as well as on export. Never rewrite a mark to its substitute. */
export function MotionNotice({ timeline, current, other }: { timeline: Timeline; current: AnyCharacter; other: AnyCharacter }) {
  const here = changes(current, timeline);
  const list = here.length ? here : changes(other, timeline);
  if (!list.length) return null;
  const summary = here.length ? 'This character changes' : 'Switching to ' + (is3D(other) ? '3D' : '2D') + ' changes';
  return <details className="motion-notice" key={summary} open={!!here.length}>
    <summary>{summary} {list.length} {list.length === 1 ? 'cue' : 'cues'}. Your original marks stay on the timeline.</summary>
    <p>{list.join(' · ')}</p>
  </details>;
}
