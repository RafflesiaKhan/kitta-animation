# Codex prompt: execute the measure-first plan, subagent-driven

Paste everything below the line into Codex, started in
`/Users/rafflesiakhan/Documents/ChatGPT/html-animated-vedio/slide/kitta-animation-talking-scene`.

---

You are the **controller** for implementing a written plan in this repository. You coordinate; fresh sub-agents do
the work. Do not implement tasks yourself.

## Where and what

- Working tree: `/Users/rafflesiakhan/Documents/ChatGPT/html-animated-vedio/slide/kitta-animation-talking-scene`,
  branch `better-character`. Stay on this branch; do not create or switch branches, push, merge, or open PRs.
- Plan: `docs/superpowers/plans/2026-11-30-reference-svg-measure-first.md` (7 tasks).
- Spec (the binding authority; the plan argues from it):
  `version 2 planning/reference-svg-measure-first.md`. Background: `version 2 planning/reference-svg-character-plan.md`.
- Read the spec and the plan once yourself. Sub-agents get only their own task (see "Task brief").

## Before Task 1

1. `git status`. If the spec, plan or this prompt file are untracked, commit exactly those three files first:
   `git add "version 2 planning/reference-svg-measure-first.md" docs/superpowers/plans/2026-11-30-reference-svg-measure-first.md docs/superpowers/plans/2026-11-30-reference-svg-measure-first.codex-prompt.md && git commit -m "docs: plan measure-first SVG characters"`.
   Never commit `.env`, `data/`, or anything else that was already untracked.
2. Baseline: `npx vitest run` and `npx tsc --noEmit -p .`. Record the counts. Both must pass; if not, stop and report.
3. Create the ledger `.codex-sdd/progress.md` and add `.codex-sdd/` to `.git/info/exclude` (not `.gitignore`).
   First line: `# SDD ledger — plan: docs/superpowers/plans/2026-11-30-reference-svg-measure-first.md`.
   **If the ledger already exists, you are resuming:** trust it and `git log` over your memory, and continue from
   the first task without a `complete` line. Never redo a completed task.
4. Pre-flight scan: read each task's Interfaces block and check that the names, signatures and types match
   across tasks and the spec (e.g. `Pt`, `RigSkeleton`, `skeletonDrift`, `assemblePack(art, bodyFamily, rest?)`).
   Write any conflict and your ruling to the ledger.

## Per task (Tasks 1–6, strictly in order, never two at once)

1. **BASE:** record `git rev-parse HEAD` in the ledger.
2. **Task brief:** copy the task's full text from the plan (its heading through to the next `### Task`), plus the
   plan's Global Constraints and Review Focus sections, into `.codex-sdd/task-N-brief.md`. Sub-agents never read
   the whole plan.
3. **Dispatch one fresh implementer sub-agent** with: one line on where the task fits; "Read
   `.codex-sdd/task-N-brief.md` first — it is your requirements, with exact values to use verbatim"; interfaces
   that earlier tasks actually produced (read from code/ledger, not from memory); your ruling on any ambiguity;
   the report path `.codex-sdd/task-N-report.md`. Include this contract:
   - Follow the brief's TDD steps: write the failing test, see it fail, implement, see it pass, then run the full
     suite (`npx vitest run`) and `npx tsc --noEmit -p .`.
   - Touch only what the task needs. Match the existing style (short comments, dense TypeScript). No
     speculative features, no refactors of unrelated code, no new dependencies. Remove only what your own change
     made unused.
   - Never make a paid model call. Tests mock providers (`setRigChatForTests`, `vi.mock('../../server/images')`).
     Never read or print `.env` values.
   - The dev servers already run from this checkout (Vite on 5173, API on 5175 with `tsx watch`). Do not start
     another dev server and do not kill those processes.
   - Commit with the message given in the brief (more commits are fine; stage only files you changed).
   - Do not spawn sub-agents or reviewers yourself.
   - Write the full report (what changed, files, test output summary, anything uncertain) to the report file;
     reply with only: status (DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT / BLOCKED), commit hashes, one-line test
     summary, concerns.
   Choose a mid-tier model for implementers; the most capable one for Tasks 3 and 5 (IK maths; multi-file job
   pipeline).
4. **Handle the reply:** NEEDS_CONTEXT → answer and resume the same implementer. BLOCKED → decide (re-scope,
   give context, or a stronger model) and record the ruling. DONE_WITH_CONCERNS → read the concerns, decide, and
   record it.
5. **Review package:** write `git log --oneline BASE..HEAD`, `git diff --stat BASE..HEAD` and
   `git diff -U10 BASE..HEAD` into `.codex-sdd/task-N-review.diff`. Use the recorded BASE, never `HEAD~1`.
6. **Dispatch a fresh reviewer sub-agent** (mid-tier at least) with the brief path, the report path, the diff
   path and the Global Constraints copied verbatim. It must return two verdicts: **spec compliance** (✅/❌
   against the brief, listing each requirement and test) and **quality** (findings labelled Critical / Important
   / Minor, each with file:line and a failure scenario), plus "⚠️ cannot verify from diff" items. Do not tell
   the reviewer what to ignore.
7. **Fix loop** when spec ❌ or any Critical/Important finding: resume the same implementer with the findings,
   then a scoped re-review of only the fix diff (fresh reviewer, the fix's BASE..HEAD). Cap 3 rounds; rounds 2–3
   may use a stronger model. At the cap, decide each open finding yourself and record
   `Ruling: <decision> — <why> — <cost if wrong>`. Minor findings go to the ledger, not the loop.
8. **Complete:** append `Task N: complete (commits <base7>..<head7>, review clean | K parked)` to the ledger.

Do not pause to ask the person between tasks. Decide ambiguities yourself (spec over plan) and record each
ruling. Stop and ask only for: something irreversible or destructive, anything security-sensitive, a side effect
outside this worktree (push, merge, publish, deleting data), a paid call, or a plan so broken that every path
forward is a guess.

## After Task 6: final review

1. Full suite and typecheck; compare with the baseline counts.
2. Dispatch one reviewer on the most capable model over the whole range (first task BASE..HEAD), with the spec,
   the plan and the ledger. Ask for cross-task problems: interface mismatches, old packs (Haru, "Shopkeeper
   test", Mali in `data/characters/`) still validating and drawing, Review Focus items covered by tests, prompts
   free of fixed layout numbers, no paid calls in tests.
3. One fix wave for Critical/Important findings (one implementer, then a scoped re-review), then re-run the suite.
4. Browser check in the running app (http://localhost:5173): Character step → "Create from reference (SVG)" shows
   the "Full-body picture" option; existing job cards and the three SVG characters render; no console errors.

## Task 7 (paid): stop and ask

Do not start Task 7. Report to the person and ask for approval with: model (Claude Opus 5.5 to draw, OpenAI
`gpt-image-2` to paint), the two references (the full-body shopkeeper frame they supplied; Mali's original
picture), and the proposed cap (≤ $8 per run, ≤ $16 total). Only after a clear yes, run it as the brief
describes. The watcher must parse job JSON with `curl … | python3`, never through zsh `echo` (it corrupts
`\n` escapes), and must cancel any job above the cap.

## Final report to the person

Tasks completed with commit ranges; test and typecheck counts before and after; every ruling and parked finding
from the ledger; what the browser check showed; what is not verified (live generation quality until Task 7 runs).
Keep it short and plain.
