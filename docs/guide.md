# Kitta guide

[Quick start and script tag reference](../README.md) · [Voices](#voices) · [Directed scripts](#directed-scripts) · [Usage and cost](#usage-and-cost) · [Vector characters](#vector-characters)

## Direct a conversation

Open **Projects → Characters** to save the cast and their voices. In **Assets**, import a background and optionally a dialogue recording. Create a new episode under **Episodes**. Existing single-character scenes keep their original editor.

Choose the actors and set. Type or import a UTF-8 text file with one speech per line. Use the script toolbar to insert directions at the cursor. For example, with Mina and Rafi in the cast, try

```text
[Mina] [ac: wave] Rafi, did you [react: Rafi, thinking] try the mango?
[Rafi] [camera: Rafi] Oh my God, this is [ex: happy] [ac: celebrate] very good!
[Mina] [camera: wide] So that is where [react: Rafi, worried @55%] the last one went.
[Narrator] And the mystery was solved.
```

- **Silent rehearsal** estimates line lengths without generating speech. **Project recording** uses one audio track. Add a start in seconds such as `[Rafi] [at: 2.505] Hello!` for precise speaker changes. Kitta estimates unmarked starts from the pauses in the recording and the length of each line. Only the active actor lip-syncs. Narration leaves the cast silent.
- **Cast voices** sends the spoken lines to the characters’ configured providers and may incur costs. Visual edits can reuse the previous generated dialogue. A change to spoken text or voice settings regenerates the dialogue.
- Directions follow relative text position, not measured word times. **Adjust cue timing** overrides a cue with a percentage of the line. **Auto** restores its text position. A cue after the last word or at 100% of the final line extends the rehearsal or generated audio. Recordings have a fixed length, so move that cue earlier. Use `[ac: walk right]` for movement. The camera widens when the actor in close-up crosses the stage. Available poses depend on the character.
- Save to see the scene, click a line to jump to it, then **Render scene → Download MP4**. Each episode currently supports up to 12 actors, 50 spoken lines and three minutes.

## 3D videos

Use the **2D / 3D** switch at the top of the page. It changes the whole app, and Kitta remembers it.

**One person, in Character Studio.** The steps are the same as in 2D. Choose someone, add a voiceover, then pick the room, camera, expressions and actions in **Animate** and export an MP4. Drag them in the **Place** picture to choose where they start. Your 2D characters and backgrounds are kept for when you switch back. **Circle** has see-through corners and saves as WebM or MOV. A see-through video of only the character is 2D only.

**Acting in 3D.** All ten starters share 36 expressions, 27 built-in gestures and 10 body moves. Try `[ex: thinking]` for the eyes and head, and `[ac: think]` for the hand on the chin. Point directions refer to the screen when the actor faces the camera. Use **Full body** for a jump or bow. When a switch would change or skip a cue, expand the notice below the header for the list. The original marks stay on the timeline. Custom SVG tracks still need an SVG character.

**Make a person from a photo or words.** Wherever you choose a 3D person, select **+ From a photo or words**, describe them or add a photo, and check the estimated cost. AI fills in Kitta's own choices (build, height, skin, hair, beard, glasses, clothes and colours), so it is a cartoon in the same style, not an exact likeness. If Kitta has no match, such as a hat, it uses the closest choice and tells you. Change anything afterwards under **Customize**. The photo is sent to OpenAI or Anthropic and Kitta doesn't save it. Use photos of people who are happy with that.

**Make your own background.** In **Animate**, or in a 3D project's **Assets**, select **+ New background**, name it and describe the place. You can also add a **Reference picture**: AI follows its furniture, colours and light in Kitta's simple cartoon style, so it won't be an exact copy. The picture is sent to OpenAI or Anthropic with your request, and Kitta doesn't save it. AI builds the place from simple 3D shapes with your OpenAI or Anthropic key, then looks at a picture of it and improves it, up to 4 tries in total. Kitta shows the estimated cost of each try first. Keep Kitta open while it works, because the open page draws the picture AI looks at. When it is ready, it appears next to **Living room** and **Park** in Character Studio and every 3D project. **Change** makes a changed copy and keeps the old one. **Delete** removes it from the list; saved scenes that use it keep it.

**Several people, in Projects:**

1. Switch to **3D** and create a project. It opens on **New scene**.
2. Choose how many people there are, pick each one and name them.
3. Choose a background: **Living room**, **Park** or one you made. The picture beside the page shows everyone in it. Drag people to where they start; see [Place, walk and sit](#place-walk-and-sit-in-3d).
4. Write one speech per line, select **Import .txt** to load it from a file, or with two people select **Use the Spanish lesson sample**. For example:

```
[Milo] [camera: wide] [ex: happy] [ac: wave] Hey everyone! We just moved into three D.
[Ira] [camera: Ira] [ex: happy] [ac: explain] Same style, same us. Just a little more grown up.
[Walter] [camera: Walter] [ex: surprised] And I was made from one sentence!
[Milo] [camera: group] [ex: happy] [ac: explain] So, who should we make next?
```

5. Choose the sound. **Upload a voiceover** takes one recording with everyone in it; write the script in the same words and order. **Give each person a voice** makes the speech for you. On a Mac, **Mac voices** are free, and ElevenLabs voices are listed by name when its key is in Settings.
6. Select **Make the scene** and watch the preview. A minute of speech takes about 20 seconds. If someone starts too early or late, add `[at: 12.9]` to that line and select **Save & preview**.
7. Select **Render scene**, then **Download MP4**. Keep the page open while it renders.

Change someone's hair, clothes, body or voice in **Characters**. The scene stays in **Episodes**, where you can edit the script again.

![New scene page](review/3d/scene-setup.jpg)

`[camera: group]` shows everyone a little closer than `wide`. `[scene: Park]` changes the room. 3D actors can also `turn`, `reach`, `crouch`, `jump`, `bow` and `recoil` in place. Try `[ac: jump]` in a wide shot.

### Place, walk and sit in 3D

- **Place people.** Drag a person, or their name, in the picture. You can also select the name and use the arrow keys. Someone dropped into furniture moves to the nearest free floor. In a saved scene, select **Place people** first.
- **Start sitting.** Drop someone on a chair, sofa or bench, or tick **starts sitting**. Without a seat nearby they get a stool.
- **Name a spot.** In a project, select **+ Spot to walk to**, name it (for example `plant`) and drag it into place. Then write `[ac: walk to plant]`, `[ac: run to plant]` or `[ac: tiptoe to plant]`. Renaming a spot also changes the script.
- **Walk without a spot.** `[ac: walk left]`, `[ac: walk right]` and `[ac: walk to 0.7]` work as in 2D. People walk around furniture at a natural pace, so a long walk can last longer than its line.
- **Sit and stand.** `[ac: sit]` uses a seat within about a step, otherwise a stool. `[ac: stand]` gets up again. A walk also stands them up first.

The camera shows everyone while the person in a close-up is moving, and waits for someone walking past before it moves in. In Character Studio, add the same moves under **Body moves** in **Animate**.

Your browser draws the 3D pictures, so it needs WebGL (hardware acceleration).

## Setup

```
npm ci
# Optional for providers, if you have no .env yet
cp -n .env.example .env
npm run dev
```

Open http://localhost:5173: the Character Studio is the home page. Projects (in beta) is behind the **Projects · Beta** button, at http://localhost:5173/?projects. Lip sync uses Rhubarb, which is bundled as a WASM package, so there is nothing else to install (no `npm run setup`). Use Node.js 26 (tested with 26.8.1) and put `ffmpeg` on your PATH.

Which keys turn on what (all in `.env`, server only, never sent to the browser):

| Key | Turns on |
|---|---|
| `GEMINI_API_KEY` | Gemini voices, auto-tagging, transcription, AI pictures |
| `OPENAI_API_KEY` | OpenAI voices and pictures, and drawing **vector characters** (default model `gpt-6.2-astra`) |
| `ELEVENLABS_API_KEY` | ElevenLabs voices, with the voices on your account |
| `ANTHROPIC_API_KEY` | Claude as the vector drawing model instead of OpenAI (`VECTOR_DRAW_PROVIDER=anthropic`) |
| `VOICESTUDIO_URL` | VoiceStudio, a free local voice app |

Without any key you can still pick a starter, upload audio, lip-sync, animate and export.

## How to use

1. **Character**: pick a starter and customise it, add the SVG sample, create an SVG character from a reference, choose **Create with AI** (a painted picture character, see below), or **Create vector character** (a character drawn as parts on a skeleton, see [Vector characters](#vector-characters)).
2. **Voiceover**: either upload audio (up to 3 minutes), or write a script and click "Generate voice". "Add expressions" (after an upload) and "Auto-tag expressions" (in the script) let Gemini pick the expression and gesture per line; you can change any of them afterwards, for uploads too (each line of an uploaded clip is listed under the upload button).
   The basic 2D starters offer neutral, happy, sad, surprised, angry, excited, thinking, confused, worried, wink, sleepy. Open **Animate** for the selected character’s full list.
3. **Animate**: fine-tune the performance on a timeline under the voiceover. Drag an expression or action from the palette onto the timeline (or click it to add it at the playhead). An expression lasts until the next one, unless you drag its right edge to end it sooner: then the expression before it shows again. An action plays once, loops or holds according to its playback setting. Drag blocks to move them, drag a clip's right edge to make it longer or shorter, and select a block and press Delete (or ×) to remove it. The timeline starts from the expressions and gestures chosen in the Voiceover step. Once you edit it here, it drives the video, and the per-line pickers in the Voiceover step no longer do. New audio, or "Add expressions" again, starts it over.
4. **Export**: choose Landscape, Vertical, Square or Circle. A colour or picture background produces MP4. Circle uses transparency unless the timeline has scene changes. Transparent videos can be WebM or ProRes 4444 MOV for Premiere, Final Cut and After Effects.

Upload, lip sync and export work without any key. Voice generation needs one of the voice providers (see [Voices](#voices)). Gemini can tag lines automatically. With VoiceStudio running, Add expressions can transcribe an upload locally and leave the lines ready for manual tagging. Gemini has a free tier with rate limits; if it is hit, the app shows "Free Gemini limit reached, try again later".

## Matching rooms

Open **Animate → Picture** or **Projects → Assets**. Use **Upload picture** for an existing PNG, JPEG or SVG. To draw rooms, choose OpenAI or Claude and add that provider’s API key in Settings.

1. Choose **New theme**, describe a place such as “Modern office, warm and bright”, check the estimate and click **Draft theme**. This sends your description to the provider once. Edit the named colours, style, light, camera height, floor line and recurring objects before saving. A colour named Floor sets the clear strip under the character.
2. Select the theme and enter **Meeting room**. Add details if needed, then choose **Create room**. For a standalone picture, choose **No theme**. Each draft can use up to four calls. Estimates vary with model usage. Cancel stops further work, though calls already sent may cost money.
3. Check the preview and recorded cost. Kitta sends a render with a starter to the drawing provider for scale and contrast. The starter stays out of the saved artwork. Kitta maps stray colours to the nearest palette entry. Check the crop and look for unwanted figures or lettering, especially if review stopped early. Approve, discard, or describe a change to start a separately priced draft.
4. Approve or discard the first drawing before starting another room in that theme. Create **Personal desk**. Kitta sends the first approved room as a visual reference alongside the theme. Choose **Use as reference** on another room to switch it. Editing the theme leaves existing pictures unchanged.

Studio remembers the last theme in this browser tab, including **No theme**. Projects use their own default. If a review stops after a drawing is saved, inspect the unchecked preview. You can approve or discard it right away, request a separately priced change, or resume if calls remain.

Approving a room fills an empty picture selection in Studio and leaves an existing selection alone. Full-body characters align to the room floor when selected. Drag to adjust placement. In Projects, choose a default theme and use **Add to project** to copy a PNG into Assets. Choose that copy as the episode set. Deleting a library image can affect Studio work, but project copies survive.

Adding the same library picture again reuses the project copy. For older duplicates, choose **Rename** on the image or SVG under **Project assets**. Update any script tags using the old name before saving edits. Previously saved scenes can still play and export.

Use distinct names without brackets or line breaks. Extra spaces, capitalisation and a final image extension do not distinguish names. For example, “Meeting Room.png” and “meeting room” refer to the same name.

## Voices

The "Write script" tab can speak with four providers ("Voice by" appears when more than one is set up):

- **Gemini TTS** (`GEMINI_API_KEY`): the default. A neutral line with no delivery note is sent as just its text; otherwise the expression and note go in separate director's notes, so they shape the delivery without being read out.
- **OpenAI** (`OPENAI_API_KEY`, `OPENAI_TTS_MODEL`, default `gpt-4o-mini-tts`): the line's expression and delivery note become speaking instructions.
- **ElevenLabs** (`ELEVENLABS_API_KEY`, `ELEVENLABS_MODEL`, default `eleven_multilingual_v2`): the voice picker lists the voices on your ElevenLabs account, including cloned and designed ones. It speaks the words only: the expression, delivery note, language and cues are not sent, while pitch and speed are applied afterwards like the others. Billed per character ($0.08 per 1,000 for multilingual v2 and v3, $0.04 for Flash).
- **VoiceStudio (local, free)**: [VoiceStudio](https://github.com/debpalash/VoiceStudio) runs open voice models on your own machine (voice cloning, 600+ languages). Install it, then set `VOICESTUDIO_URL=http://localhost:3900`. You don't need to start it yourself: when "Voice by" is VoiceStudio and it isn't running, Kitta opens the app in the background (macOS, `/Applications/VoiceStudio.app`, or set `VOICESTUDIO_APP`) and waits until its models are loaded. The script tab then shows whether it is running, an **Engine** picker (the engines installed in VoiceStudio, e.g. OmniVoice, KittenTTS, MLX-Audio), your saved and cloned voices by name, and VoiceStudio's personas (designed voices such as Narrator or Storyteller, shown with their icon). Clone or design new voices in VoiceStudio itself; they appear here automatically. The engine's default voice has no speaker of its own (without one, every line could sound like a different person), so it comes with a **Speaker** choice (Man, Woman, Boy, Girl, Older man, Older woman) that every line uses. With VoiceStudio running, "Add expressions" on an upload transcribes locally (free, offline); without a Gemini key the lines arrive untagged, ready to tag by hand.

Each line has its own voice controls, like Murf's blocks:

| Control | VoiceStudio | OpenAI / Gemini |
|---|---|---|
| Voice | saved/cloned voice, persona, or the engine's default | the provider's voices |
| Language | its `language`; English accents (US, UK, AU, CA, India) as a voice attribute | spoken direction ("with a British accent", "in French") |
| Style | Whisper is real (its only delivery style) | spoken direction |
| Pitch % (±25) | shifted afterwards with ffmpeg, length kept, so it also works on cloned voices | same |
| Speed % (±50) | its own `speed` | ffmpeg afterwards |
| Variability | Steady (one seed per voice: the same take every time) or Varied (a new take each time) | n/a |
| Play | plays just that line, no lip sync | same |

**Add pause** puts `[pause 0.5s]`, `[pause 1s]` or `[pause 2s]` at the cursor (any `[pause Ns]` / `[pause Nms]` up to 10 s works, as do Gemini-style `<short pause>` / `<long pause>`). The app splits the line there and inserts real silence, because VoiceStudio's speech endpoint reads timed pause tags out loud. **Cue** adds a delivery cue at the cursor, or around the selected words: `[whisper]`, `[excited]`, `[happy]`, `[surprised]`, `[sad]`, `[calm]`, `[angry]`. A cue lasts until its closing tag (`[/excited]`), the next cue or the end of the line. OpenAI and Gemini perform cues as direction. VoiceStudio's default engine has no emotions (only whisper), so it *approximates* the others with a small speed and pitch change on those words. On OmniVoice the menu also offers its reaction sounds: `[laughter]`, `[sigh]`, `[surprise-oh]`, `[surprise-wa]`, `[question-en]`, `[confirmation-en]`, `[dissatisfaction-hnn]`. Other engines would read these out loud, so the app drops them there. A delivery note containing "whisper" still whispers.

Not possible with the VoiceStudio engines installed by default: real emotional styles (Conversational, Promo, Angry…), emphasis on a word, and breaths. VoiceStudio's opt-in engines can do some of this (IndexTTS2 for emotion, CosyVoice 3 for `[breath]` and emphasis), but the app doesn't use them yet. Each pause or cue means one more call to the voice provider for that line.

## Changing rooms

In Character Studio, upload pictures in **Animate → Background**, then open **Voiceover → Write script**. In Projects, import pictures into that project’s **Assets**. Use **+ Scene** to insert a name before the spoken words. In a conversation, keep the speaker first.

```text
[Mina] [scene: Meeting room] [camera: Mina] Ready for the tour?
[Rafi] [scene: Personal desk] [ac: sit] Here’s where I work.
```

The first line cuts at the start of the video. A later tag cuts when its line starts. A first cut at zero needs no separate starting picture. For a later cut, choose a starting picture or colour for the opening. If you delete a room in use, the preview identifies the missing room immediately. Characters keep their positions and poses across cuts. Projects starts each room wide unless you specify a camera or enable follow speaker. Movement can still force a wide shot.

`Meeting Room.png` matches `[scene: meeting room]`. Capitalization, extra spaces and a final PNG, JPG, JPEG, WebP or SVG extension are ignored. If two pictures match, give them distinct names. Studio warns before voice generation and keeps the previous background for an invalid tag. Projects requires a correction before saving. Changing only a room in Projects reuses generated dialogue.

In **Animate → Scenes**, move a cut by dragging or using the arrow keys. Select a different picture to replace it, or remove the cut to keep the preceding background. Saved cuts refer to pictures by ID. If a picture is missing, replace its cut before exporting. A timeline with cuts exports as an opaque MP4, including Circle.

## Directed scripts

Put stage directions in a script and the video animates itself: `[expression: warm smile]`, `[action: waves hand gently]`, in any wording. **Paste script** (Write script tab) takes a whole script and makes one line per sentence, each direction kept with the words after it; directions typed into a line work too. They are never spoken.

When the voice is generated, an AI director matches each wording to what the character can do (e.g. "curious, raised eyebrows" → thinking, "opens hands" → explain): Gemini, or OpenAI (`OPENAI_TEXT_MODEL`, default `gpt-5-mini`) when there is no Gemini key or Gemini is busy, else a built-in word list. An action nothing fits (leaning forward, a hand over the heart) is left out and the natural movement carries on. Pause actions ("pauses for two seconds", "pauses briefly") become real silence. A direction at the start of a line starts with that line; one inside a line is placed by how far into the line it is. The result lands on the Animate timeline, ready to fine-tune.

### Body moves and reusable actions

The [tag list](../README.md#script-tags) covers exact directions. A left or right move travels 30% of the stage. Named destinations are 20%, 50% and 80% across the stage. Use the Body lane to change a destination, edit a block in 100 ms increments or toggle the stool. One-off moves use their clip length or stop at the next body command. In Projects, a seated speaker can have a close-up once the sit is complete. Travel, standing up and full-body moves use a wide shot. The studio restores the timeline after a reload in the same tab. Save a project for persistent episodes.

For a new SVG character, the reference workflow supports people and two-legged animals. Auto keeps the apparent age. A selected age requires a full-body repaint, even when it happens to match the original. Give Kitta a clear standing front with relaxed hands if you want to avoid extra painting. Select Never only if the picture is ready to rig. If a painting comes back cropped, **Resume** uses the saved design and requests another painting. That can incur another image charge. A measurement interruption keeps the painting.

In **Animate → + New action**, choose 0.5 to 15 seconds. The estimated range uses two to four calls at the displayed token allowance. Actual cost depends on usage. The model supplies numeric tracks, and Kitta renders check frames for review. Cancel stops further rounds. Resume can use the remaining rounds after an interruption. **Retry in form** starts a separate draft when you submit it. At the four-call limit you can inspect the last valid draft. If the AI could not finish checking it, the preview says so. Only approved actions appear in the library. Rename changes the display label and leaves the script tag intact. If you delete an action, Kitta remembers its tag. Preview and export skip the missing action and show its name. In Animate, select the unavailable block and press **Delete** to remove it. Reusing the tag for another approved action will make old scripts play that action.

Approved files live in `data/motions/`. Earlier files with no `supports` field still target vector characters. An SVG action uses `supports: ["svg-rig"]` and part tracks. During a simultaneous body move, that move controls the hips and legs.

## Natural movement

In the 2D studio, pausing or scrubbing a voiceover shows the matching export frame. An automatic phrase blink only starts if the eyes have time to reopen before the cut.

For a reference SVG or 3D character, choose **Animate → Actions → point-up**. The small triangle marks the first frame with the finger fully raised. Select the block, pause on a word using the waveform, then choose **Set peak at playhead**. The lift changes speed while the block and its return stay in place. If the word is outside the available range, drag or resize the block first. **Reset peak** restores the original timing.

While the character talks it nods slightly and moves its hands on stressed syllables, lifts its brows at the start of a phrase, tilts and sways a little, and blinks at uneven intervals and at the end of phrases. The amount follows the expression (sad slumps and moves less, excited bounces, confused tilts, worried clasps the hands). Gestures: wave, nod, look down, celebrate, shrug, think (hand on chin), point and explain (open palms). All of it comes from the lip-sync timing, so it works with every voice source and the exported video matches the preview.

When a provider is overloaded or rate-limited, each line is retried for about 25 seconds before giving up; the error then suggests the other providers you have set up. The server terminal logs the provider's own error message for every failure.

## First scene

A two-character scene lives in `samples/first-scene` (`scene.json` plus its `set.svg`). Export it with VoiceStudio running:

```bash
npm run scene -- samples/first-scene --rebuild
npm run scene -- samples/first-scene --rebuild --art <characterId>
```

The first uses the two SVG starters; the second swaps the first actor for a saved AI character. Output lands in `data/scenes/`. Open `?scene=first-scene` on the dev server to preview it.

## Usage and cost

The usage button in the header shows this session's tokens and cost (for example "12k tokens · $0.45"); click it for a breakdown per provider and model (calls, input, output, total, cost), all-time totals and the latest calls. It covers Gemini, OpenAI, Claude and ElevenLabs. Token counts are the ones each provider reports; ElevenLabs bills by characters, shown as its input. OpenAI speech and VoiceStudio report none, so they show as calls only.

Cost is worked out when each call is made, from the providers' published standard prices in `shared/prices.ts` (with their cache and image rates, and dated price changes), so later price changes don't rewrite past costs. Calls recorded before costs were tracked are estimated from input and output alone and marked ≈. A model missing from the table shows "n/a". Your provider's bill is the final word; update `shared/prices.ts` when prices change.

Every call is also logged in the server terminal (`[usage] gemini gemini-3.8-flash-tts voice: 42 in + 1210 out = 1252 tokens, $0.0109`) and kept in `data/usage.jsonl`. "Reset" clears it.

## Vector characters

A vector character is drawn as parts (head, eyes, mouths, hands, ears, tail...) on a 3D skeleton, so its arms bend, its head moves, its ears and tail swing, and it lip-syncs with real mouth shapes, in the preview and the export alike. The renderer is [vector-avator](https://github.com/grmchn/vector-avator) (MIT), copied into `shared/vector-avator/` (see its `SOURCE.md`).

**Create vector character** (Character step) makes one from a description:

1. Start from a preset (Person, Animal, Robot, Mascot) and replace the words in [brackets], or write your own; a reference picture of your own character works too.
2. The picture model (OpenAI or Gemini) paints a front standing picture and a face sheet (eyes, mouths, expressions).
3. The drawing model (OpenAI `gpt-6.2-astra` by default, or Claude) draws every part as vector shapes. Kitta checks the result and draws a check picture with the real renderer; the model fixes what's wrong, for up to 4 rounds.

It usually takes 5 to 10 minutes and costs about $1.50 to $2.50, shown before you start. It runs in the background: a card shows its progress and cost, you can keep working or close Kitta, and **Resume** carries on without paying again for finished pictures. **Cancel** stops it. Work files are kept in `data/characters/<id>/work/`.

Selecting a vector character shows how it was made (the pictures, the model, the cost), its 11 expressions (it has 4 drawn faces, and each expression notes which one it uses), a talking preview, and its gestures (hover to play).

Settings in `.env`: `OPENAI_DRAW_MODEL` (default `gpt-6.2-astra`), `VECTOR_DRAW_PROVIDER=anthropic` with `ANTHROPIC_API_KEY` and `ANTHROPIC_MODEL` to draw with Claude. From the command line, `npm run vector:draw -- --front front.png --face sheet_face.png --name Fox --out work/fox` runs the drawing step on your own pictures.

Notes:
- The bundled vector sample has separate licensing. It is free for individuals; companies must ask its author first (`shared/vector-avator/ASSETS_LICENSE.md`).
- The **wave** gesture of vector characters uses an AI-made motion (NVIDIA MotionBricks) whose terms have not been checked.
- Gemini pictures and the Claude drawing model work but were tested less than OpenAI.

## Creating characters with AI

These are painted picture characters (for characters that move smoothly, see [Vector characters](#vector-characters)). Works like [Masko](https://masko.ai/): describe a character (or upload a reference picture to redraw), pick a style, and Gemini paints it. Then press "Draw all missing poses" (or draw them one by one) to get its expressions, a blink frame and its actions (wave, look down, celebrate, shrug). Each pose is an edit of the first picture, so it stays the same character. Poses are saved as they arrive in `data/characters/`, so a failure halfway keeps what was drawn.

- The image model draws on a magenta backdrop, which ffmpeg removes to make transparent PNGs (needed for transparent export).
- Lip sync: Gemini (or OpenAI, if Gemini fails) gives a rough mouth box for the neutral picture; the app then measures the painted mouth in the pixels near it (the stroke that stands out from the skin and is wider than tall) and measures every other pose around that spot, with no further AI calls. While the character talks, a patch of the sampled skin colour covers the painted mouth and the app's cartoon mouth shapes are drawn over it. Pictures stay mouth-closed, and the prompts ask for a simple, clearly drawn mouth so it can be measured. If a mouth can't be measured (e.g. a soft 3D face without an outlined mouth), the AI's box is used. During "look down" the face is turned away and the mouth stays still. Characters made before this, or with a missing mouth, show "Find mouths again" on the character sheet.
- Animation: expressions crossfade, the blink frame is shown during blinks, action poses fade in for the line's gesture; nod and the breathing bob move the whole picture. An expression that isn't drawn yet shows the neutral picture.
- Providers: Gemini (`GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL`) or OpenAI (`OPENAI_API_KEY`, `OPENAI_IMAGE_MODEL`, default `gpt-image-2`); see `.env.example`. Set either or both. With both, the Create form has a "Drawn by" choice, and each character keeps drawing its poses with the provider that painted it. The mouth lookup uses Gemini when its key is set, otherwise an OpenAI vision model (`OPENAI_VISION_MODEL`).
- Image generation is usually paid (Gemini's free tier may not include it); a full set is 16 pictures plus one mouth lookup each. Voice and transcription have separate settings.

## How expressions work

Each expression is a preset of face parameters (brows, eyelids, smile squint, pupil direction, blush, mouth mood) in `shared/character/expressions.ts`, not a separate drawing, so every starter and every customisation gets the full set. When a new line starts, the face morphs from the previous line's expression over 250 ms. Between lines the character idles: it blinks, breathes and now and then glances to the side. To add an expression, add one entry to `FACES` and `TONES` and to `EXPRESSIONS` in `shared/types.ts`; validation, auto-tag and the dropdowns pick it up from there.

## Gemini features (optional)

When Gemini is selected, the "Write script" tab uses Gemini TTS. Auto-tagging and cloud transcription use the text model. Upload, lip sync and export work without it.

1. Get a key from Google AI Studio and put it in `.env` (see `.env.example`): `GEMINI_API_KEY=...`
2. Models come from env: `GEMINI_TTS_MODEL` (default `gemini-3.8-flash-tts`, 24 kHz 16-bit mono audio) and `GEMINI_TEXT_MODEL` (`gemini-3.8-flash`).
3. Prebuilt voices offered: Kore, Puck, Charon, Zephyr, Fenrir, Leda, Aoede, Orus (Gemini has 30 in total).
4. Free tier: the Gemini API has a free tier with rate limits; the docs do not state TTS free-tier limits, check https://ai.google.dev/gemini-api/docs/rate-limits. When the limit is hit the app shows "Free Gemini limit reached, try again later".

Docs: https://ai.google.dev/gemini-api/docs/speech-generation
