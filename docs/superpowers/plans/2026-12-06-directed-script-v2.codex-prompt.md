# Codex prompt: execute Directed script v2, subagent-driven

Paste everything below the line into Codex, started in
`/Users/rafflesiakhan/Documents/ChatGPT/html-animated-vedio/slide/kitta-animation-talking-scene`.

---

You are the **controller** for implementing a written plan in this repository. You coordinate; fresh sub-agents do
the implementation and the reviews. Keep moving: do not pause to ask between tasks.

## Where and what

- Working tree: `/Users/rafflesiakhan/Documents/ChatGPT/html-animated-vedio/slide/kitta-animation-talking-scene`.
- Plan: `docs/superpowers/plans/2026-12-06-directed-script-v2.md` (7 tasks).
- Spec (binding authority; the plan argues from it): `version 2 planning/directed-script-v2.md`.
- Product goal in one line: a tagged paragraph (`[ex: happy]`, `[ac: wave]`, `[ac: walk right]`, `[ac: sit]`)
  becomes a finished one-character video that talks, emotes, gestures, walks and sits.
- Read the spec and the plan once yourself. Sub-agents get only their own task brief.

## Before Task 1

1. Branch: `git fetch origin && git switch -c directed-script-v2 origin/main`. The spec, plan and this prompt are
   untracked files in the tree and carry over. If the switch fails because of local changes, stop and report.
2. Commit exactly these three files first:
   `git add "version 2 planning/directed-script-v2.md" docs/superpowers/plans/2026-12-06-directed-script-v2.md docs/superpowers/plans/2026-12-06-directed-script-v2.codex-prompt.md && git commit -m "docs: plan directed script v2"`.
   Never commit `.env`, `data/`, `.codex-sdd/` or other files that were already untracked.
3. Baseline: `npx vitest run` and `npx tsc --noEmit -p .`. Record counts. Both must pass; if not, stop and report.
4. Ledger: `.codex-sdd/directed-script-v2/progress.md` (`.codex-sdd/` is already excluded locally; check
   `.git/info/exclude` and add it if missing). First line:
   `# SDD ledger — plan: docs/superpowers/plans/2026-12-06-directed-script-v2.md`.
   **If the ledger exists, you are resuming:** trust it and `git log`, continue from the first task without a
   `complete` line, never redo a completed task.
5. Pre-flight: check that names and types match across task Interfaces blocks and the spec (`AnyExpression`,
   `BodyTag`, `Exact`, `BodyMark`, `frameAt(t, ms, idleOffsetMs, startX)`, `canDraw`). Record conflicts and rulings.

## Per task (1–7, strictly in order, one at a time)

1. Record BASE (`git rev-parse HEAD`) in the ledger.
2. Brief: copy the task's full text (its heading to the next `### Task`) plus Global Constraints and Review Focus
   into `.codex-sdd/directed-script-v2/task-N-brief.md`.
3. Dispatch one fresh **implementer** with: one line on where the task fits; "Read the brief first — it is your
   requirements, with exact values to use verbatim"; interfaces earlier tasks actually produced (read from the code,
   not memory); your ruling on any ambiguity; report path `.codex-sdd/directed-script-v2/task-N-report.md`.
   Implementer contract:
   - TDD per the brief: failing test, see it fail, implement, see it pass, then `npx vitest run` and
     `npx tsc --noEmit -p .`.
   - Touch only what the task needs; match the existing style (short comments, dense TypeScript); no new
     dependencies, no refactors of unrelated code, no speculative options. Remove only what your change made unused.
   - No paid calls: mock TTS, the director and Rhubarb in tests. Never read or print `.env` values.
   - Do not start a dev server except in Task 6's browser check, and only if nothing listens on 5173/5175; stop it
     afterwards. Never kill a server you did not start.
   - Commit with the brief's message, staging only files you changed. Do not spawn sub-agents or reviewers.
   - Write the full report to the report file; reply only with status (DONE / DONE_WITH_CONCERNS / NEEDS_CONTEXT /
     BLOCKED), commit hashes, one-line test summary, concerns.
   Model: mid-tier for Tasks 1, 2, 6, 7; the most capable for Tasks 3, 4, 5 (timing logic, motion layering, route).
4. Handle the reply: NEEDS_CONTEXT → answer and resume the same implementer; BLOCKED or DONE_WITH_CONCERNS → decide
   and record a ruling.
5. Review package: `git log --oneline BASE..HEAD`, `git diff --stat BASE..HEAD`, `git diff -U10 BASE..HEAD` into
   `.codex-sdd/directed-script-v2/task-N-review.diff` (recorded BASE, never `HEAD~1`).
6. Dispatch a fresh **reviewer** (mid-tier at least) with the brief, report and diff paths and the Global
   Constraints verbatim. It returns: **spec compliance** ✅/❌ per requirement and test in the brief, and **quality**
   findings labelled Critical / Important / Minor, each with file:line and a concrete failure a person using Kitta
   would hit. Findings without a concrete user-facing failure (hypothetical races, defensive checks for states the
   code cannot reach, style) are Minor. Do not tell the reviewer what to ignore.
7. Fix loop for spec ❌ or Critical/Important: resume the same implementer with the findings, then a scoped
   re-review of only that fix range. **Cap: 2 rounds.** After the cap, rule on each open finding yourself
   (`Ruling: <decision> — <why> — <cost if wrong>`) and move on. Minor findings go to the ledger, never into the loop.
8. Append `Task N: complete (commits <base7>..<head7>, review clean | K parked)`.

## Stalls (important: last plan lost ~70 hours to silent sub-agents)

- If a dispatched sub-agent shows no new file change, commit or reply for **20 minutes**, cancel it and dispatch a
  fresh one with the same brief and a stronger model. Record `Stall: task N, <role>, redispatched`.
- If the second one also stalls for 20 minutes, split the task into its test step and its implementation step and
  dispatch them separately. If that stalls too, implement the remaining step yourself, record it, and continue.
- When you are idle waiting, check in on live sub-agents every 5–10 minutes; never wait open-ended.
- If the machine slept or Codex restarted, resume from the ledger; do not restart finished work.

## Decide, don't stop

Resolve ambiguity yourself (spec over plan; simplest behaviour a person would expect) and record the ruling. Stop
and ask only for: something irreversible or destructive, anything security-sensitive, paid model calls, or a plan
so broken that every path forward is a guess.

## After Task 7

1. Full suite and typecheck; compare with the baseline counts.
2. One final reviewer on the most capable model over the whole range (first BASE..HEAD) with the spec, plan and
   ledger. Ask for cross-task problems only: catalog/fallback consistency, old timelines unchanged, preview = export,
   tags → marks → frames end to end, UI warnings matching server warnings. Same severity rule as task reviews.
3. One fix wave for Critical/Important (one implementer, one scoped re-review), then the suite again. No second wave:
   rule on anything left.
4. Push and open a PR: `git push -u origin directed-script-v2`, then
   `gh pr create --base main --title "Directed script v2: tags, walking, sitting" --body-file <file>` where the body
   lists what changed, test counts before/after, the Task 7 acceptance results, rulings and parked findings. Do not
   merge.

## Final report to the person

PR link; tasks with commit ranges; test/typecheck counts before and after; every stall, ruling and parked finding;
the acceptance frames' paths and what they showed; what is not verified (real voice generation if no free provider
was available). Short and plain.
