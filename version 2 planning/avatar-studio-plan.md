# Avatar Studio plan: make Kitta ready for any avatar video

**Status:** Proposal, 24 December 2026. Nothing in this plan is built yet unless the text says so.
**Base:** `main` at `7c95794` (PR 34).
**Reads with:** [product-plan.md](product-plan.md), [implementation-plan.md](implementation-plan.md), [action-library-plan.md](action-library-plan.md), [background-plan.md](background-plan.md), [asset-sources.md](asset-sources.md) and the [guide](../docs/guide.md).

This document stands on its own. A person or a coding agent who has never seen Kitta should be able to start from here. If you are about to build, read sections 1 to 4, then go to [How to start](#11-how-to-start).

## 1. The goal

Someone downloads Kitta, chooses or makes a character, gives it words or a recording, and gets a finished talking video. They should not need another tool for the common cases:

- a cartoon presenter in the corner of a tutorial;
- a presenter at a desk or in a studio, for news and explainers;
- two or more characters talking in a scene;
- a realistic person made from a photo;
- a character on a transparent background, to place in any video editor.

Kitta stays about **characters**. It is not a general video editor: long timelines, footage cutting and heavy effects belong in an editor. Kitta should hand its work to one cleanly.

Kitta is open source under Apache 2.0. Everything added must be safe to share under that licence, or be an optional download with its own clear terms.

## 2. How Kitta got here

| When | Pull requests | What was added |
| --- | --- | --- |
| October 2026 | 1–6 | First app: a cartoon character, text to speech, settings for each line, automatic mouth movement |
| Late October to November | 7–13 | Animate step with a timeline, an AI director that tags a script with expressions and gestures, the current look |
| 20 November | 14–18 | Vector characters, Character Studio, cost tracking, ElevenLabs voices, Projects beta |
| November to December | 19–24 | Apache 2.0 licence, settings and admin sign-in, first step of the action library |
| December | 25–28 | Studio backgrounds, transparent MOV export, starter characters, the talking scene |
| December | 29–31 | Characters drawn from a reference picture, directed script version 2, a mouth-timing fix |
| December | 32–34 | Episodes with several characters, ages, full-body movement, reusable actions, motion and export fixes |

Two branches hold work that is not merged at the time of writing: `feat/themed-backgrounds` (themes and approved backgrounds) and `feat/scene-tag` (changing the background partway through a scene). **Check their state first.** This plan expects them to land and does not repeat them.

### Why this plan exists

We tried [BaoCut](https://github.com/JimLiu/baocut), an AI video app with 19 ready-made talking hosts, and compared it with Kitta. Kitta is ahead on full-body acting: walking, sitting, gestures, ages and several characters in a scene. BaoCut is ahead on the things that make a host quick to use: ready-made hosts, livelier heads and hair, mouth shapes taken from the words, and automatic checks. This plan closes those gaps and adds realistic people.

## 3. What Kitta has today

Read from the code on `main`.

| Area | Today | Where |
| --- | --- | --- |
| Characters | Starters, characters drawn from a reference picture, vector and painted characters | `shared/character/`, `server/svg-rig-*.ts`, `server/vector-*.ts` |
| Acting | About 36 expressions and 27 gestures; walk, run, tiptoe, sit, stand, turn, reach, crouch, jump, bow | `shared/catalog.ts`, `shared/motion.ts`, `shared/gait.ts` |
| New actions | AI-made actions, checked and approved by the user before use | `server/actions.ts`, `server/action-jobs.ts` |
| Voices | Gemini, OpenAI, ElevenLabs, VoiceStudio, or an uploaded recording | `server/speech.ts`, `server/elevenlabs.ts` |
| Mouth movement | Rhubarb, from the sound. Nine mouth shapes | `server/rhubarb.ts`, `shared/character/mouth.ts` |
| Scenes | Up to 12 characters, one set per episode, camera and reaction tags | `shared/performance.ts`, `shared/scene.ts` |
| Backgrounds | Transparent, a colour, or a picture, for one character | `server/backgrounds.ts` |
| Length | 3 minutes at most (`MAX_AUDIO_MS` is 180,000) | `server/audio.ts` |
| Export, one character | MP4, transparent WebM (VP9), transparent MOV (ProRes 4444); 16:9, 9:16, 1:1, circle | `server/render.ts` |
| Export, scenes | **MP4 only, 16:9 only, never transparent** | `renderScene` in `server/render.ts` |
| Command line | `npm run scene`, MP4 only | `server/scene-cli.ts` |
| Costs | A usage record for paid calls | `server/usage.ts` |

The existing transparent export tests for a single character were run for this plan and passed.

### What is missing

1. Ready-made hosts that a new user can pick in one click.
2. Head turns with depth, moving hair, and natural idle movement on illustrated characters.
3. Mouth shapes that follow the words as well as the sound.
4. Presenter layouts: corner host, desk, studio, beside a screen recording.
5. Transparent and vertical export for scenes with several characters.
6. Realistic people.
7. Captions, and simple music and sound effects.
8. Videos longer than 3 minutes.
9. A way for other tools and agents to use Kitta.
10. Automatic checks that catch a bad take before the user sees it.

## 4. What we borrow, and the licence rule

**Borrow BaoCut's ideas. Do not copy its code.** The BaoCut Community License lets people use the app and sell videos made with it, but not sell, host or build its code into a commercial product. Kitta's Apache 2.0 licence promises its users that they can do those things. The two cannot mix.

**Its 19 hosts are different.** BaoCut lists the host character files under the MIT licence, separately from the app, in `stickers/LICENSES/baocut.txt` and `stickers/hosts/provenance.json`. Kitta may include them if the MIT notice travels with them. The record says each portrait was made with an AI image tool from a written description. Save the commit and file checksums we took them from (`16cda45` was read for this plan), and read the notice again before shipping.

For the code that moves a host, there is a better route than BaoCut. Its own documents say its host format came from two open projects, and Kitta can use those directly:

| Source | Licence | What we use it for |
| --- | --- | --- |
| [LivLiv Player](https://github.com/livliv-dev/player) | Apache 2.0 | A small web player for layered characters: breathing, blinking, head turns, hair, lip sync |
| [Mesh Avatar Studio](https://github.com/shinshin86/mesh-avatar-studio) | MIT | Turning one illustration into a layered character that moves |
| [Rhubarb](https://github.com/DanielSWolf/rhubarb-lip-sync) | MIT, with third-party notices | Mouth shapes from sound, already used |
| [talkinghead](https://github.com/Ampixa/talkinghead) | Apache 2.0 | A realistic talking face on the user's own computer |
| [InfiniteTalk](https://github.com/MeiGen-AI/InfiniteTalk) | Apache 2.0 | Realistic video on a strong graphics card, optional |
| [LongCat-Video-Avatar](https://github.com/meituan-longcat/LongCat-Video) | MIT | Same, optional |
| [BaoCut host files](https://github.com/JimLiu/baocut/tree/main/stickers/hosts) | MIT | 19 ready-made half-body hosts, with the notice |
| [BaoCut app and code](https://github.com/JimLiu/baocut) | BaoCut Community License | **Ideas only** |

Code licences do not always cover sample characters or model files. LivLiv's sample characters, for example, have their own licence. Check those separately before bundling anything, and record the answer in [asset-sources.md](asset-sources.md).

### Ideas worth taking from BaoCut

| Idea | How BaoCut does it | What Kitta should do |
| --- | --- | --- |
| Ready-made hosts | 19 half-body hosts, each with 5 expressions, shown as pictures to choose from | Bring in the 19 hosts and add our own (section 5.1) |
| Host and movement kept apart | The character is one file and the movement is another, so either can change alone | Save the performance as its own file (5.2) |
| Words decide the mouth shape | Letters such as M, B and P always close the lips; loudness decides how far the mouth opens | Add words to our existing sound-based method (5.3) |
| Always a little alive | Blinks, breaths, small head movement and hair that follows | Add to illustrated hosts (5.1) |
| Two hosts never move in step | Each host gets its own random seed | Give every actor a seed (5.2) |
| Pose sheet | One picture shows every expression and mouth shape before animating | Add to character review (5.8) |
| Arm check and jump scan | Arms are checked for impossible bends; the finished video is scanned for sudden jumps | Add both to our checks (5.8) |
| Room for the host | Layouts keep the host's space free of text | Part of presenter layouts (5.4) |
| One list of tools | The app, command line and agents share the same tools | Section 5.9 |

## 5. What to build

### 5.1 Ready-made hosts and livelier illustrated characters

Add a **Hosts** row at the top of the character picker. One click selects a host with a suggested voice.

- Bring in BaoCut's 19 MIT hosts first. They have five expressions: smile, shy, angry, sad and surprised. Map these to Kitta's names and hide the ones a host cannot do.
- They are all anime or chibi in style, so add original hosts for what they miss: other art styles, ages, skin tones and clothing. Aim for 8.
- Half-body hosts use a layered format. Full-body characters keep the current SVG system, which already walks and gestures.
- The host files (`.bcpuppet`) follow LivLiv's model format with a different header. Write our own small converter from the published format description, and draw them with LivLiv Player. If it cannot render exact frames for export, try Mesh Avatar Studio's format. Do not invent a new format unless both fail.
- "Make a host from my picture" follows the same steps, shows the expected cost first, and ends in a pose sheet for approval.

**The main risk is export.** Kitta draws every frame at an exact time so that preview and export match. A web player normally runs in real time, with hair that depends on the previous frame. The trial in phase 1 must prove that the same time always gives the same picture, as the vector characters already do by stepping frames in order.

### 5.2 A performance file

Save what the character does separately from who the character is: mouth, expression, gaze, head, gestures and travel over time, plus a version number and a seed.

This gives us three things. A user can swap the character and keep the acting. A voice line can be redone without rebuilding the scene. Another tool can read the timing.

Build it on the existing `Timeline` type in `shared/types.ts`. Do not start a second timeline system.

### 5.3 Better mouth movement

Keep Rhubarb for the timing. Add the words when we have them, which is always true for generated speech:

1. Get the time of each word from the voice provider, or from the transcription Kitta already has.
2. Turn each word into sounds.
3. Force closed lips on M, B and P, teeth on lip for F and V, and round lips for O, U and W.
4. Use loudness for how far the mouth opens, and close it in silence.
5. If words are missing or the language is not supported, use today's method.

Show the result as a simple table of word, sound and mouth shape, so a wrong name or acronym can be corrected once and remembered.

Start with English. Add languages one at a time, each with a sample checked by a speaker of that language.

### 5.4 Presenter layouts

A new user should choose a kind of video, not place items by hand. Six layouts to start:

| Layout | What it looks like |
| --- | --- |
| Corner host | Small host over a full-screen picture or recording |
| Side by side | Host on one side, slide or recording on the other |
| News desk | Host behind a desk, a picture panel beside them, name bar below |
| Studio | Host standing or seated with a set behind |
| Conversation | Two hosts, camera moving to the speaker |
| Full screen | Host only, close or medium |

Each layout works in 16:9, 9:16 and 1:1, and marks where the host, media and captions go so that they never cover each other. The user can add a picture, a slide or a screen recording as the media. Recording the screen itself can wait; uploading a recording is enough.

Desks need layers in front of and behind the character. Check how the current sets and the work on `feat/themed-backgrounds` handle this before adding anything.

### 5.5 Scenes that export everywhere

- Transparent WebM and MOV for scenes with several characters, with the set removed.
- 9:16 and 1:1 for scenes, using camera framing and not a plain crop.
- An option to export each character as its own transparent file, all the same length and starting at zero.
- Raise the 3-minute limit by rendering in parts and joining them. Test 10 minutes first. Memory, disk space and mouth timing at the joins are the risks.

### 5.6 Realistic people

Add a third kind of character, **Realistic**, behind one small interface: a picture and a sound file go in, a video comes out. Everything else in Kitta stays the same.

| Option | Good for | Limits |
| --- | --- | --- |
| **On this computer:** talkinghead | Free, private, no internet once the model is saved. A download of about 173 MB. The authors report real-time speed on Apple silicon | Face and head only. Weak on small faces, side views and drawn faces |
| **Hosted service** | Upper body, hands, stronger acting | Costs money per second and uploads the photo and voice. Prices differ a lot between sources, so check them on the day |
| **Own graphics card or rented one:** InfiniteTalk, LongCat | Open models with more movement | Hard to set up; not for most users |

None of these has been tested by us yet. **Do a one-face trial before choosing:** the same photo and the same 15 seconds of speech through each option, compared for likeness, mouth timing, hands, speed and cost.

A realistic video usually comes back with a background, so a transparent presenter needs background removal. Test hair edges and moving hands, not only the face. If the edges are poor, use a real set in the source picture instead.

**Rules for real faces.** These are part of the feature, not an extra:

- Before a photo is used, the user confirms that it shows them or someone who agreed.
- The upload screen says plainly where the picture and voice are sent.
- Exports carry a note in the file that the presenter is AI-generated, and the export screen suggests a visible label.
- No ready-made realistic host may resemble a known person.

### 5.7 Captions, music and sound

Keep these small:

- Captions from the words we already have, in three clear styles, burned in or saved as an SRT file.
- One music track that gets quieter when someone speaks.
- A short set of sound effects tied to actions, such as footsteps and a knock. Only CC0 files or files with clear permission.

Anything more belongs in a video editor.

### 5.8 Checks before the user sees a take

Run these on every render and show plain results:

1. **Pose sheet** after a character is made: every expression and mouth shape in one picture.
2. **Arms and legs:** no impossible bends, no hand detached, no foot sliding while planted.
3. **Jumps:** sudden changes between frames that are not planned cuts.
4. **Picture:** no black frames, no character outside the frame, no long freeze.
5. **Sound:** mouth closed in silence, speech not cut at the end, sensible loudness.
6. **Transparency:** the empty area really is empty, with no coloured edge.

A failed check names the time and offers one fix. It never blocks the user from exporting.

### 5.9 Use from other tools and agents

Kitta's server already does the work through local web addresses. Add one shared list of actions on top, and use it for both a command line and an MCP server:

`list_characters` · `list_voices` · `create_performance` · `render` · `render_status` · `get_result` · `check_result`

- Paid steps return an estimate first and need approval.
- Long work returns a job number at once.
- The server stays on `127.0.0.1` by default.
- The app itself uses the same functions, so there is one set of rules.

Letting Kitta's AI director use a Claude Code or Codex sign-in in place of an API key would lower the barrier for new users. Check each provider's current terms before building it.

### 5.10 Handing work to a video editor

Kitta should plug into editors such as OpenCut without either one depending on the other's code. The handoff is a folder:

```text
handoff/
  manifest.json
  scene.webm            transparent video for the editor
  scene.mov             optional, larger, for professional editors
  voice.wav
  performance.json      words, mouth, gestures and who is speaking
  poster.png
```

`manifest.json` needs at least:

```json
{
  "format": "kitta-handoff",
  "version": 1,
  "jobId": "example",
  "fps": 30,
  "durationMs": 12400,
  "width": 1920,
  "height": 1080,
  "transparent": true,
  "audioInVideo": false,
  "anchor": { "x": 0.5, "y": 1 },
  "characters": [{ "id": "host-1", "name": "Host" }],
  "files": { "video": "scene.webm", "voice": "voice.wav", "performance": "performance.json", "poster": "poster.png" },
  "aiGenerated": true
}
```

Rules:

- Sound is in one place only. If the voice is separate, the video is silent.
- Time zero is the same in every file.
- The job number lets an editor ask Kitta for a new version and replace the clip in place.
- Readers reject a `version` they do not know.

Kitta draws at 30 frames per second today (`FPS` in `shared/timeline.ts`).

## 6. How the pieces fit

```text
Script or recording
        │
   voice and words ──► performance file ──► checks
        │                     │
   character ─────────────────┤
     SVG full body            │
     layered half body        ├──► layout and set ──► export
     realistic person         │                        ├─ MP4
                              │                        ├─ transparent WebM or MOV
   set and media ─────────────┘                        └─ handoff folder
```

Two rules keep this simple:

- **One performance, several kinds of character.** Each character type draws the same instructions as well as it can and says what it cannot do. A half-body host cannot walk, so the app hides walking.
- **Preview and export use the same drawing code.** Never add an effect that appears in only one of them.

## 7. Clean up before promoting the project

The repository is already public, so these come first:

- [ ] **Sample vector character.** `shared/vector-avator/ASSETS_LICENSE.md` lets individuals use it freely but asks companies to contact the author first. That is narrower than Apache 2.0. Replace it with an original character, or make it an optional download with its terms shown.
- [ ] **Wave gesture.** It uses movement from NVIDIA MotionBricks, and we have not confirmed its terms. Confirm them or redraw the gesture.
- [ ] One `THIRD_PARTY_NOTICES.md` listing code, characters, movement, fonts and sounds.
- [ ] README: a 30-second demo, a three-step start, what works offline, what costs money and what leaves the computer.
- [ ] A start command that checks Node, Chromium and FFmpeg, and explains what is missing.
- [ ] A check that no key, private recording or personal character is in the repository or its history.
- [ ] A short contribution guide, including how to submit a host and prove its rights.

## 8. Order of work

Each phase is useful on its own and gets its own pull request.

| Phase | Work | Done when |
| --- | --- | --- |
| **0. Safe to share** | Section 7 | Every bundled file has a known licence and a new user can start from the README alone |
| **1. Host trial** | Convert one of the 19 hosts and draw it with LivLiv Player; try Mesh Avatar Studio's format if needed | The same frame drawn twice is identical, preview matches export, and transparent edges are clean |
| **2. Better talking** | Performance file (5.2), words in mouth movement (5.3), checks (5.8) | On a fixed set of test lines, lips close on every M, B and P; old projects still open and look the same |
| **3. Hosts and layouts** | The 19 hosts and 8 originals (5.1), six layouts (5.4), captions (5.7) | A new user makes a 30-second presenter video in under 5 minutes, without editing a timeline |
| **4. Export everywhere** | Scenes in all shapes and transparent (5.5), handoff folder (5.10) | A two-character scene opens in an editor with clean edges, correct timing and one copy of the voice |
| **5. Tools and agents** | Command line and MCP (5.9) | An agent makes and checks a video without opening the app, and cannot spend money without approval |
| **6. Realistic people** | One-face trial, then the best option (5.6) | The trial is written up with real costs; consent and labels work; cartoon characters are unchanged |
| **7. Longer and richer** | Longer videos, music and sounds, more hosts and languages | A 10-minute video exports with mouths in time from start to finish |

Phase 6 can move earlier if realistic presenters matter most. Its trial needs nothing from phases 1 to 5.

## 9. How we test

- Keep the existing tests passing. Add a test that fails first for each new behaviour.
- Keep a small fixed set of samples: quiet speech, fast speech, a name, a long pause, two speakers, and one line in each supported language.
- Compare the same moments in preview and export.
- For transparency, place the export over black, white and bright green, and look at hair and hands.
- Tests never call paid services. Use saved replies.
- Look at the finished video with sound before calling a phase done. Passing tests do not prove that acting looks right.

## 10. Decisions still open

1. Layered format for hosts: decided by the phase 1 trial.
2. Default realistic option: decided by the phase 6 trial. The suggestion is on-this-computer first and a hosted service as an option.
3. Who draws the 8 original hosts, and under which licence. CC0 or CC BY 4.0 is suggested.
4. Which languages follow English.
5. Whether to offer an installer. A one-command start may be enough at first.

### Not in this plan

General video editing, a marketplace, user accounts in the cloud, training our own models, live streaming, and copying a real person's voice.

## 11. How to start

1. Read [guide.md](../docs/guide.md), then run the app and make one short video.
2. Check whether `feat/themed-backgrounds` and `feat/scene-tag` have merged. If not, avoid the files they change.
3. Run the type check and the tests, and write down the result before changing anything.
4. Take **one phase**. Write a short step plan in `docs/superpowers/plans/`, as earlier work did.
5. Branch from the latest `main`, keep to that phase, and include screenshots or a short video in the pull request.
6. Update this file's status line and tick the finished items.

A prompt that works for a coding agent:

> Read `version 2 planning/avatar-studio-plan.md` in full. Build phase N only. First check the code against section 3 and tell me what has changed. Follow the licence rule in section 4: do not open or copy BaoCut source code; only its MIT host files and their format description may be used. Write failing tests first, make no paid calls, and stop with a pull request that shows the result.
