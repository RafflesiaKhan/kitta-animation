# Kitta Animation

Turn a voice recording or script into a 2D or 3D cartoon video with characters that talk, gesture, walk and sit on cue.

![Ira walks across the market to greet Haru, who listens and reacts](docs/images/scene.gif)

## Make your first video

Install Node.js 26, npm and FFmpeg. From the repository folder, run

```sh
npm ci
npm run dev
```

Open [Kitta](http://localhost:5173). Pick a starter, upload up to three minutes of audio in **Voiceover**, then click **Wave** in **Animate**. Choose a colour background and **Export video** to download an MP4. Lip sync runs locally. This path costs **$0** and needs no API keys.

## Make it in 3D

Use the **2D / 3D** switch at the top of the page. It changes the whole app, and your 2D work is kept for when you switch back.

![A teacher waves and starts a Spanish lesson with a student in a 3D living room](docs/images/scene-3d.gif)

- **One person.** Follow the same steps as above. Pick someone, add a voiceover, choose a room and camera, then export.
- **Up to four people.** Open **Projects**, create a 3D project and fill in **New scene**: who is there, the background, the script and the sound. One recording can hold everyone's voice, and Kitta estimates who speaks when from the pauses.
- **Your own people.** Start from a ready-made person, then change their hair, clothes, body and voice in **Projects → Characters**.
- **Your own background.** **Living room** and **Park** are included. Select **+ New background** to describe another place, with a reference picture if you have one. AI builds it from simple 3D shapes, looks at the result and improves it.

![A podcast office that AI built in 3D from a photo and one sentence](docs/review/3d/reference-room.jpg)

This podcast office came from one photo and one sentence. It took under 3 minutes and cost about $0.58 with OpenAI. Yours may cost more or less, and Kitta shows an estimate first. With your own recording, everything else in this section is free.

- **People where you want them.** Drag someone beside the plant, or drop them on a chair and they sit. Name a spot, then write `[ac: walk to plant]`. They walk around the furniture to get there.
- **Your own people.** Select **+ From a photo or words** and AI picks the closest hair, clothes, colours and build that Kitta has. You can change everything afterwards.

![Nina walks from the plant to the desk and sits down while Milo waits in his chair](docs/images/walk-3d.gif)

3D people can walk, run, tiptoe, sit and stand. Jumps, turns and other full-body moves are 2D only for now. Your browser draws the 3D pictures, so it needs WebGL. See the [3D guide](docs/guide.md#3d-videos).

## Make matching rooms

These are for 2D scenes. Open **Animate → Picture** or **Projects → Assets**. Describe a theme once, edit the palette and floor line, then draft rooms by name. Approve a room to add it to the shared library. Projects keep their own copies. Uploads are free. AI drafts use the drawing model in Settings and show an estimate before you start. See the [room guide](docs/guide.md#matching-rooms).

## Pick a 2D character

| Type | Best for | Walk | Sit | Rough creation cost |
| --- | --- | --- | --- | --- |
| Starter | Trying a scene right away | Yes | Yes | Free |
| From reference (SVG) | A recurring character with full-body moves | Yes | Yes | Free sample or about 6–10 model calls for your drawing |
| Vector | Smooth upper-body gestures and facial animation | Moves across the stage | No | About $1.50–$2.50 per character |
| Painted | A particular illustration style | Moves across the stage | No | One image plus each extra pose and mouth lookup |

Vector and painted characters travel without a stepping gait. Prices depend on the provider, model and retries. Existing characters can perform again without paying to draw them again.

![The Character screen with Ira selected, starter choices and creation buttons](docs/images/choose.png)

**Age group** is available for all three creation methods. Auto follows the description or picture. The Person preset starts at Adult. Pick Child, Teen, Young adult, Adult or Older adult to direct the proportions and styling. For a reference, choosing an age requires a new full-body painting. Auto can also repaint a cropped picture or relax posed hands.

![The vector Person form with Adult selected for a park ranger](docs/images/age.png)

## Give the character a voice

In **Voiceover → Write script**, paste these lines and choose a voice. Kitta performs the directions in brackets and speaks the words around them.

```text
[ex: happy] [ac: wave] Hi, over here!
[ac: walk right] I saved you a seat.
[ac: sit] Can you see the stage from here?
```

![Voiceover script editor with a wave and a walk placed beside the spoken words](docs/images/script.png)

Connect a local VoiceStudio installation for speech without a cloud key. Hosted voices, character generation, automatic tagging and action generation can incur charges. Check **Settings** for connections and the usage panel for recorded costs.

## Adjust the performance

In [Animate](docs/images/animate.png), click a move to add it at the playhead. Drag an existing block along the timeline. Focus a body block and use **← / →** to move it, **Shift + ← / →** to resize it, or **Delete** to remove it. Select a walk to change its destination or a sit to toggle the stool. New body moves show the full character unless you choose Waist.

![Animate timeline with a walk followed by a selected jump and start and length controls](docs/images/timeline.png)

**+ New action** makes reusable moves for reference SVG characters. Describe the movement, choose Once, Loop or Hold, set its length and check the estimate. OpenAI or Claude drafts keyframes and reviews rendered frames, with up to four calls in total. Preview both characters before approving. The saved tag works again without another model call.

![New action form with a two-second signal, playback selector and cost estimate](docs/images/action.png)

## Direct a conversation or export a clip

[Projects](http://localhost:5173/?projects) is in **beta**. Build a cast, choose a set and put each speaker on a new line. Try a silent rehearsal before using a recording or generating the cast’s voices.

```text
[Ira] [ac: wave] Is this seat taken?
[Haru] [camera: wide] [ex: happy] It’s yours. [react: Ira, delighted]
```

![Two-character scene preview with Ira and Haru at the market](docs/images/two.png)

Use **Render scene** in Projects. In the single-character editor, choose **Export** for an MP4 or use a transparent background for WebM or ProRes 4444 MOV.

![Export screen showing a full-body preview and landscape MP4 settings](docs/images/export.png)

## Script tags

Use **+ Scene** in Character Studio or Projects to change the background when a line starts. Upload the pictures first, then put the tag before the spoken words.

```text
[scene: Meeting room] [ex: happy] [ac: wave] Good morning, everyone!
[scene: Personal desk] [ac: sit] Now, back to work.
```

The room stays until the next cut. Videos with scene changes use opaque MP4. See [changing rooms](docs/guide.md#changing-rooms) for timing and camera controls.

Use `[ex: happy]` or `[expression: happy]` for a face and `[ac: wave]` or `[action: wave]` for movement. Available poses depend on the character. The tag menu shows the options for your actor.

<details>
<summary>All expressions, gestures and body directions</summary>

- **Expressions** include `neutral`, `attentive`, `focused`, `thinking`, `curious`, `happy`, `content`, `excited`, `delighted`, `laughing`, `proud`, `affectionate`, `relieved`, `sad`, `crying`, `worried`, `scared`, `panicked`, `embarrassed`, `shy`, `disappointed`, `angry`, `furious`, `annoyed`, `disgusted`, `determined`, `suspicious`, `skeptical`, `smug`, `unimpressed`, `surprised`, `shocked`, `confused`, `sleepy`, `tired` and `wink`.
- **Gestures** include `wave`, `point`, `point-left`, `point-right`, `point-up`, `point-down`, `present-left`, `present-right`, `explain`, `shrug`, `palms-up`, `stop`, `beckon`, `thumbs-up`, `clap`, `folded-arms`, `hands-on-hips`, `think`, `hand-to-chest`, `namaste`, `salute`, `nod`, `shake-head`, `scratch-head`, `facepalm`, `lookDown` and `celebrate`. Use the saved tag for a custom SVG action, such as `[ac: signal]` after approving Signal.
- **Travel** (2D only) accepts `walk`, `run` or `tiptoe` followed by `left`, `right`, `to left`, `to center`, `to right` or a stage position such as `to 0.65`. Try `[ac: tiptoe to center]`.
- **Body** (2D only) supports `sit` and `stand`. Reference SVGs also support `turn`, `reach`, `crouch`, `jump`, `bow` and `recoil`. Each plays at its own speed. Use `[action: jump]` for a script you want to share across characters. Reference SVGs jump and other characters celebrate.

</details>

<details>
<summary>Voice cues and Projects tags</summary>

- **Single-character speech** accepts `[ac: pause 1s]`, `[pause 500ms]`, `[pause 1s]`, `<short pause>` and `<long pause>`. Timed pauses go up to ten seconds.
- **Delivery** accepts `[whisper]`, `[excited]`, `[happy]`, `[surprised]`, `[sad]`, `[calm]` and `[angry]`. Close a cue with its matching end tag, such as `[/happy]`. Voice support varies. OmniVoice also offers `[laughter]`, `[sigh]`, `[surprise-oh]`, `[surprise-wa]`, `[question-en]`, `[confirmation-en]` and `[dissatisfaction-hnn]`.
- **Projects** accepts `[Cast name]`, `[Narrator]`, `[react: Ira, happy]` or `[reaction: Ira, nod]`, `[camera: Ira]`, `[camera: wide]`, `[camera: group]` in 3D and recording starts such as `[at: 2.505]`. Add a percentage to a face, move or reaction to time it within a line, as in `[react: Ira, happy @55%]`. Use exact directions in Projects.

</details>

See the [detailed guide](docs/guide.md) for provider setup, local speech, timing, costs, transparent exports and the command-line scene example.
