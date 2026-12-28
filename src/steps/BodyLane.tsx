import { createPortal } from 'react-dom';
import { useState, type PointerEvent } from 'react';
import { BODY_STATES, canDraw, isRigMove, type BodyState } from '../../shared/catalog';
import { clampStageX, is3D, type AnyCharacter, type BodyMark, type Marks } from '../../shared/types';

export function placeBody(marks: BodyMark[], startX: number) {
  let x = startX;
  return marks.map((mark) => {
    const fromX = x;
    if (mark.state !== 'sit' && !isRigMove(mark.state))
      x = mark.by === undefined ? mark.toX : clampStageX(fromX + mark.by);
    return { ...mark, fromX, toX: x };
  });
}
const minimum = (m: BodyMark) => (m.state === 'sit' ? 2400 : 300);
function retime(marks: BodyMark[], i: number, ms: number, resize: boolean, total: number) {
  const mark = marks[i],
    duration = mark.endMs - mark.startMs;
  const lo = marks[i - 1]?.endMs ?? 0,
    hi = marks[i + 1]?.startMs ?? total;
  const startMs = resize ? mark.startMs : Math.max(lo, Math.min(hi - duration, Math.round(ms)));
  const endMs = resize ? Math.min(hi, Math.max(startMs + minimum(mark), Math.round(ms))) : startMs + duration;
  const moved = { ...mark, startMs, endMs };
  if (endMs !== total || resize) delete moved.standStartMs;
  return marks.map((m, j) => (j === i ? moved : m));
}

interface Props {
  palette: HTMLDivElement | null;
  character: AnyCharacter;
  body: BodyMark[];
  total: number;
  startX: number;
  onMarks: (fn: (marks: Marks) => Marks) => void;
  seek: (e: { currentTarget: Element; clientX: number }) => void;
  at: () => number;
}
export function BodyLane({ palette, character, body, total, startX, onMarks, seek, at }: Props) {
  const [selected, select] = useState(-1);
  const [note, setNote] = useState('');
  const allowed = canDraw(character).body;
  const save = (next: BodyMark[]) => onMarks((m) => ({ ...m, body: placeBody(next, startX) }));
  const add = (state: BodyState) => {
    const startMs = Math.round(at());
    const i = body.filter((m) => m.startMs <= startMs).length;
    const endMs = Math.min(startMs + (state === 'sit' ? 4000 : 1800), body[i]?.startMs ?? total);
    const next: BodyMark = { state, startMs, endMs, fromX: startX, toX: startX };
    if (startMs < (body[i - 1]?.endMs ?? 0) || endMs - startMs < minimum(next)) {
      setNote('Move the playhead to a free gap of at least ' + minimum(next) / 1000 + ' seconds.');
      return;
    }
    if (!isRigMove(state) && state !== 'sit') next.by = (body[i - 1]?.toX ?? startX) >= 0.8 ? -0.3 : 0.3;
    save([...body.slice(0, i), next, ...body.slice(i)]);
    setNote('');
    select(i);
  };
  const drag = (i: number, resize: boolean) => (event: PointerEvent<HTMLElement>) => {
    event.stopPropagation();
    select(i);
    const x = event.clientX,
      width = event.currentTarget.closest('.lane')!.getBoundingClientRect().width || 1;
    const base = resize ? body[i].endMs : body[i].startMs;
    const move = (e: globalThis.PointerEvent) =>
      save(retime(body, i, base + ((e.clientX - x) * total) / width, resize, total));
    const stop = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  };
  const current = body[selected];

  const buttons = (
    <div className="body-tools">
      {BODY_STATES.filter((id) => !is3D(character) || allowed.has(id)).map((id) => (
        <button key={id} className="mini" aria-label={'Add ' + id} disabled={!allowed.has(id)} onClick={() => add(id)}>
          + {id}
        </button>
      ))}
      {!allowed.has('jump') && !is3D(character) && <small>Turn through recoil need a reference SVG character.</small>}
    </div>
  );
  const edit = (patch: Partial<BodyMark>) => save(body.map((m, i) => (i === selected ? { ...m, ...patch } : m)));
  return (
    <>
      <div className="track">
        <span className="track-label">Body</span>
        <div className="lane" data-testid="row-body" onClick={seek}>
          {body.map((m, i) => {
            const label =
              m.state === 'sit' || isRigMove(m.state) ? m.state : m.state + ' → ' + Number(m.toX.toFixed(3));
            const remove = () => {
              onMarks((prev) => ({
                ...prev,
                body: placeBody(
                  (prev.body ?? []).filter((move) => move.startMs !== m.startMs),
                  startX,
                ),
              }));
              select(-1);
            };
            return (
              <div
                key={i}
                data-mark
                className={'mark action' + (selected === i ? ' selected' : '')}
                style={{ left: (Math.max(0, m.startMs) / total) * 100 + '%', width: ((m.endMs - Math.max(0, m.startMs)) / total) * 100 + '%' }}
              >
                <button
                  className="mark-body"
                  title={label}
                  onPointerDown={drag(i, false)}
                  onClick={(e) => {
                    e.stopPropagation();
                    select(i);
                  }}
                  onFocus={() => select(i)}
                  onKeyDown={(e) => {
                    if (e.key === 'Delete' || e.key === 'Backspace') {
                      e.preventDefault();
                      remove();
                    }
                    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      save(
                        retime(
                          body,
                          i,
                          (e.shiftKey ? m.endMs : m.startMs) + (e.key === 'ArrowLeft' ? -100 : 100),
                          e.shiftKey,
                          total,
                        ),
                      );
                    }
                  }}
                >
                  {label}
                </button>
                <button
                  className="mark-x"
                  aria-label={'Remove ' + label}
                  onClick={(e) => {
                    e.stopPropagation();
                    remove();
                  }}
                >
                  ×
                </button>
                <span
                  className="mark-grip"
                  title="Drag to resize"
                  onPointerDown={drag(i, true)}
                  onClick={(e) => e.stopPropagation()}
                />
              </div>
            );
          })}
        </div>
      </div>
      <div className="body-tools">
        {palette ? createPortal(buttons, palette) : buttons}
        {!!body.length && (
          <label>
            Selected body move{' '}
            <select
              aria-label="Selected body move"
              value={current ? selected : -1}
              onChange={(e) => select(Number(e.target.value))}
            >
              <option value={-1}>Choose a move</option>
              {body.map((m, i) => (
                <option key={i} value={i}>
                  {m.state} at {(m.startMs / 1000).toFixed(1)}s
                </option>
              ))}
            </select>
          </label>
        )}
        {current && (
          <>
            {[false, true].map((resize) => (
              <span key={String(resize)}>
                {resize ? 'Length' : 'Start'}{' '}
                {((resize ? current.endMs - current.startMs : current.startMs) / 1000).toFixed(1)}s
                {[-100, 100].map((step) => (
                  <button
                    key={step}
                    className="mini"
                    aria-label={(resize ? 'Length' : 'Start') + (step < 0 ? ' decrease' : ' increase')}
                    onClick={() =>
                      save(retime(body, selected, (resize ? current.endMs : current.startMs) + step, resize, total))
                    }
                  >
                    {step < 0 ? '−' : '+'}
                  </button>
                ))}
              </span>
            ))}
            <button
              className="mini"
              onClick={() => {
                save(body.filter((_, i) => i !== selected));
                select(-1);
              }}
            >
              Delete move
            </button>
          </>
        )}
        {body.some((m) => !allowed.has(m.state) && !m.fallback) && (
          <strong role="alert">Some body moves are unavailable for this character.</strong>
        )}
        {current &&
          (current.state === 'sit' ? !is3D(character) && (
            <label>
              <input
                type="checkbox"
                checked={current.stool !== false}
                onChange={(e) => edit({ stool: e.target.checked })}
              />{' '}
              Stool
            </label>
          ) : (
            !isRigMove(current.state) && (
              <>
                <label>
                  Destination{' '}
                  <select
                    value={current.by === undefined ? 'target' : current.by < 0 ? 'left' : 'right'}
                    onChange={(e) =>
                      edit({ by: e.target.value === 'target' ? undefined : e.target.value === 'left' ? -0.3 : 0.3 })
                    }
                  >
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                    <option value="target">Stage position</option>
                  </select>
                </label>
                {current.by === undefined && (
                  <label>
                    Stage position {Math.round(current.toX * 100)}%
                    <input
                      type="range"
                      min="10"
                      max="90"
                      value={current.toX * 100}
                      onChange={(e) => edit({ toX: Number(e.target.value) / 100 })}
                    />
                  </label>
                )}
              </>
            )
          ))}
        <small>Drag a block or use ← → to move it. Shift + arrow resizes. Delete removes.</small>
        {note && <span role="alert">{note}</span>}
      </div>
    </>
  );
}
