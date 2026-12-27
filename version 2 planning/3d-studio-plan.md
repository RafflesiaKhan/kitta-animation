# 3D in Kitta: characters, backgrounds and videos

**Status:** 27 December 2026. 3D people, two rooms, scripts, voices and export are built into Kitta behind a 2D / 3D switch (steps 2 to 4, without the AI parts). Making a character from a photo or description comes next. See [how to use it](../docs/guide.md#3d-videos).
**Reads with:** [avatar-studio-plan.md](avatar-studio-plan.md) and [background-plan.md](background-plan.md).

## 1. The goal

A person chooses **2D or 3D**, adds a photo or describes someone, and gets a character in Kitta's own style. They do the same for the background, write a script and export a video. They never choose from long lists of parts, and never need another website.

The character should be **recognisable, not identical**: grown-up, cartoonish and clearly from Kitta.

## 2. How it feels

```
3D character                                3D background
[ Add a photo ]  or  [ Describe someone ]   [ Describe a place ]
        |                                           |
   3D character appears                        3D room appears
        |                                           |
"Make him heavier, add glasses"             "Make it evening, add a plant"
        |                                           |
      Save                                        Save
```

Changes are made with a sentence. A few simple controls (body size, colours, glasses) sit under **Adjust** for anyone who wants them.

## 3. How it works

**One shared body.** The skeleton, hands, legs and movements are the same for everybody. A gesture fixed once is fixed for all characters.

**A short list makes each person.** For example:

```
name Walter, build heavy, grey short hair, moustache, glasses, red sweater, brown trousers
```

- The AI model already set up in Kitta reads the photo or sentence and fills in this list. It does **not** make a 3D model. That keeps the cost to one small request, needs no new paid service and always gives a character that can talk and move.
- Kitta checks the list and builds the character from it.
- New characters start with one neutral skin colour. It can be changed.
- Body size goes smoothly from skinny to heavy.
- If the photo has something Kitta cannot make yet, it picks the closest option and says so.

**Photos:** the photo goes to the chosen AI provider, so Kitta says that before sending it. Kitta does not keep the photo after the list is made, unless the person asks.

**Backgrounds** work the same way: a short list of furniture, colours and light, built from Kitta's own simple shapes. A theme keeps several backgrounds matching.

**Everything is Kitta's own.** The body, hair, clothes and room in the trial are drawn by code. There are no Mazat, VRoid or downloaded parts, so there is no licence question about them.

## 4. What the trial shows

| Question | Answer |
| --- | --- |
| Can Kitta's 2D characters become 3D? | Yes. All eight starters were made from short lists |
| Do they look grown-up? | Yes. Smaller heads, broader shoulders and longer faces than in 2D |
| Can one body be skinny or heavy? | Yes. Nina is skinny and Walter is heavy |
| Do Kitta's voice timing, lips and gestures work? | Yes. Three characters talk in one 3D room with camera changes |
| Is export fast enough? | About 50 frames a second for three characters at 1080p. The Mazat trial managed about 7 with one, using a slower drawing method |
| Does the same moment always give the same picture? | Yes |

**Not tested:** Kitta's AI filling in the list. In the trial, Claude wrote the lists by hand from the 2D pictures and from one-sentence descriptions. No photo has been tried.

## 5. Steps

| Step | What we do | Done when |
| --- | --- | --- |
| **1. Photo or words to character** | Connect the AI and try 10 varied photos and descriptions, in the trial | Most look like the right person at a glance, and you approve the style |
| **2. In Kitta** | 2D or 3D choice, "Add a photo", "Describe", change by sentence, save, and use in a talking video | Someone makes a 3D character and exports a clip without help |
| **3. 3D backgrounds** | "Describe a place", themes, and a few ready-made rooms | Two rooms in one theme clearly belong together |
| **4. More people in a scene** | Use the project script, cast and camera with 3D characters | A short 3D episode is made entirely in Kitta |
| **5. Movement** | Walk, sit and turn. Today these only work in 2D | A character walks in, sits down and talks |

More hairstyles, clothes and accessories are added along the way, starting with whatever step 1 shows is missing.

## 6. Risks

| Risk | What we do |
| --- | --- |
| Characters look too alike | Step 1 measures this with varied people. Add face shapes, noses, eyes and hairstyles where needed |
| People expect an exact likeness | Say "in Kitta's style" on the button and show an example |
| Photos of other people | Ask the person to confirm they may use the photo |
| Existing 2D projects break | Add 3D beside 2D. Do not change saved 2D characters |
| Export needs a browser | Decided: Kitta's own page draws the pictures and the server adds the sound. The page must stay open |
| The `wave` movement's licence is unconfirmed | Confirm or replace it before release. This affects 2D as well |

New free package: `three` (MIT).

## 7. Ideas we set aside

- **Mazat's or VRoid's parts inside Kitta.** Mazat's library includes VRoid Studio files, and [VRoid's terms](https://policies.pixiv.net/en.html) (articles 7(8) and 13(3)) do not allow its parts in another character maker without permission. Our reading, not legal advice.
- **A full character editor** with separate pickers for every part. Too many steps for the user.
- **AI services that turn a photo into a 3D model.** They cost extra, and the result would need fitting to a skeleton and mouth before it could talk.
