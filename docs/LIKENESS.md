# How close is the person to the photo?

`tools/evaluate/` gives every photo a percentage: how close the 3D person made from it comes to it. It is a yardstick for people who work on Photohuman. The app itself shows no score.

## What the percentage means

- **100 %**: as close as a second good photo of the same person would be.
- **0 %**: as far away as the average other person.

It is a place on a scale between these two points. It is **not** the chance that photo and person show the same human being, not a share of identical pixels, and not a verdict. 60 % does not mean that 40 % of the face is wrong. The number has not been checked against the judgement of people yet, so use it to compare versions and photos, not as a promise to visitors.

A perfect run would still stay below 100: the app takes frown lines, shine and most neck folds out on purpose, puts on its own clothes, and draws hair strand by strand instead of copying it.

## What it is made of

| Part | Weight | 100 % at | 0 % at | Measured as |
|---|---|---|---|---|
| **Face match** | 40 | see below | see below | mean of three standard face matching networks |
| Face shape | 10 | 0.6 mm | 2.07 mm | 729 face points laid over each other by shift, turn and size; typical distance |
| Eyes, brows, nose, mouth | 15 | 0.5 mm | 1.76 mm | the same for these four alone, after the whole face was laid over |
| Hair outline | 14 | 0.05 | 0.31 | share of the outline that differs, above the chin, without face, brows and beard |
| Hair colour | 6 | 4 | 28 | distance of the two colours in CIE Lab |
| Lines and pores | 7 | 0.12 | 0.55 | how much goes on in plain skin at three sizes, from 0.7 to 7 mm |

A part that cannot be measured is left out and shown as "-" (hair colour of a bald man). A part can go down to −60, so that something that is plainly wrong costs more than something that is only not right; the headline stays between 0 and 100.

**Face match.** SFace, AuraFace and dlib's face network each turn a face into a list of numbers; the closer two lists, the more alike the faces are to that network. The raw values mean different things for each network, so each gets its own scale:

| Network | 0 % | 100 % |
|---|---|---|
| SFace (cosine) | how alike this photo is on average to the 3D persons of other people | 0.65 |
| AuraFace (cosine) | the same | 0.59 |
| dlib (1 − distance) | the same | 0.55 |

The values for 100 % are what each network gives two different photos of the same real person on average, measured with the same five points (eyes, nose, corners of the mouth, found by YuNet) on pairs of the public LFW test set; only the values were kept. For 0 % the photo is compared with the 3D persons of the invented people in `tools/evaluate/cohort.json` (numbers only, no pictures); a person made from the same photo is left out. Three networks and not one, because they disagree about one and the same person by 18 points on average (standard deviation), and because a change that pleases only one of them is no progress.

**Why not face matching alone?** Because it sees far too little of the shape. The right skin and hair on the *average* head still get 45 % from the three networks, where the right head gets 62 %; the measured shape falls to 0. People notice a face that is too wide at once, the networks hardly do. The weights follow published work on what drives people's judgement of likeness (features, hair and face shape first, colours and skin texture after them). They and the end points in the table were fixed before the first run and have not been fitted to our results.

## How photo and person are made comparable

- **Pose, camera, expression, gaze:** the person is pictured exactly as in the photo. All of these come from the app's own fit. The photo is re-projected into the same camera, so both pictures can be laid over each other. When the drawn head does not stand where the fit has it, there is no score.
- **Light:** worked out by the tool itself from the head's shape and the plain skin in the photo, not by the app, so two versions of the app are judged in the same light. Brightness and tint are then set so that plain skin comes out as in the photo.
- **Because of that the score cannot say whether the skin is too light or too dark.** In one photo skin and light cannot be told apart. This has to be judged by eye or with a photo of known light.
- **Style:** pictures are drawn by the app's own renderer (512 x 512, 8 passes, 0.36 m across, no grain, no vignette, everything in focus, plain grey wall). For a small face the picture is softened to the photo's own resolution. Nothing else is done to make a render look like a photo: what a network dislikes about our skin and hair counts.

## How to run it

```bash
node tools/evaluate/models.mjs                            # once: fetches the face networks (111 MB, checked), 97 MB stay in models/face/
node tools/evaluate/check.mjs                             # is the ruler in order? one minute
node tools/evaluate/evaluate.mjs                          # the eight invented portraits that come with the repository
node tools/evaluate/evaluate.mjs me.jpg group.jpg#1 folder/      # your photos; #1 = the second largest face
node tools/evaluate/compare.mjs --before ../main --after . folder/      # two working copies on the same photos
```

The eight portraits in the repository are easy ones: shaved heads, even light, straight view. They average 75 %, everyday photos 64 %, so never compare results from different sets. It needs Node and Playwright, no Python. Results go to `models/evaluate/<name>/` (git ignores it): `report.html` (one file with all pictures, opens offline), `report.json`, and a folder with the pictures of each photo. Useful options: `--controls` and `--again` (below), `--root` (another working copy), `--out`, `--rescore` (measure again without drawing).

Drawing takes 20 to 60 seconds of one processor per person (hair is most of it), measuring 10 to 20 more. On a busy computer with four processors and without a graphics card that was 25 to 100 seconds per photo, about a minute in the middle. Making a person that is not in the cache comes on top; that is the app's own work, 40 to 180 seconds there. `--controls` adds a drawing for each control.

Finished people and pictures are kept and used again as long as photo, code, data and settings are the same, so a run that was interrupted goes on where it stopped.

**It fails loudly.** No face, a covered face, a face that is too small, a page that broke: such a photo gets no number, is named with its reason in the table and in the report, does not enter the average, and the command ends with 1.

**Comparing versions.** `compare.mjs` measures both versions with the same finder, segmenter, light and settings and refuses results that were not. For one photo a change counts only when it is larger than twice what a second copy of the same photo changes; an average counts when the 95 % interval of the paired differences leaves out zero. It also says whether the three networks agree about the direction.

## Can it be trusted?

Tested on 17 people in 15 everyday photos of invented adults (window light, hard sun, lamp, flash, laughing, glasses, turned by up to 49 degrees, a group, a small face in a holiday photo), with version `00aedfd`. On one of them the app made black skin, so 16 have a score.

**Is the right person always the best match?** Every photo was compared with every person, by the face networks alone:

| | right person is the best match | right person | others | highest other |
|---|---|---|---|---|
| SFace, raw | 16 of 16 | 0.40 | 0.11 | 0.46 |
| AuraFace, raw | 15 of 16 | 0.39 | 0.08 | 0.32 |
| dlib, raw | 16 of 16 | 0.49 | 0.18 | 0.43 |
| together, in % | 16 of 16 | 65 | −2 | 39 |

**Do wrong people score badly?** They were made and pictured in the same way (`--controls`):

| Instead of the right person | Likeness | right person | Face match | Shape | Eyes, brows, nose, mouth | lower in |
|---|---|---|---|---|---|---|
| Somebody else in the same pose, expression and light | **5 %** (highest 22) | 64 % | 4 | −22 | −23 | 15 of 15 |
| The right head with somebody else's skin | **45 %** (highest 59) | 63 % | 28 | 53 | 49 | 7 of 7 |
| The right skin and hair on the average head | **38 %** (highest 58) | 62 % | 45 | −4 | −1 | 8 of 8 |

The lowest score of a right person (50 %) is well above the highest of a stranger (22 %).

**Is the shape only measured with the app's own eyes?** The 729 points come from the network that also guides the fit, which could make our shapes look better than they are. So a second network (MediaPipe Face Landmarker, which has no part in the fit) measures the shape once more. It says the same: 1.5 mm for the right person, 2.3 mm for somebody else. It does not count in the score, because it is less steady on turned heads, and is shown beside each photo.

**How much is chance?** The same photo and the same code give the same picture, byte for byte; a version whose 17 people were made anew on another occasion got the same number everywhere. For that the tool stops the clock of one step: the app's search for the hair gives up after 24 seconds, so a busy computer would find other hair than a free one. But a second copy of the photo, a little smaller, cut at two sides and saved once more as a JPEG, gives a slightly different person: the likeness then moves by 3.5 points (typical size, 15 photos, at most 6.3), the face match by 6, shape and features by 8, hair outline by 10, lines by 13. So for one photo only a difference of more than 7 points means something. Over many photos much smaller changes can be seen.

**Does it notice real faults and real progress?** On the first run it named, without being told: the black skin of one woman (no score), black hair on a man whose white hair the app took for a hat (hair colour −60), snow-white hair on a woman with grey hair (−60), and skin that is too smooth on a 60-year-old man (lines −52). A later version that mends these things went from 64 to 69 % (95 % interval of the change: 2.0 to 9.4), all three networks agreed, five people got clearly better and none worse.

## What it cannot do

- **Too few test photos.** 17 people from one image model, which resemble each other more than real people do. The scale may sit differently for real photos.
- **No people were asked yet.** The weights follow published research, but nobody has compared our numbers with what people see. Ten people rating the same pairs would settle it.
- **100 % is borrowed.** It comes from real press photos, because there are no second photos of our invented people. For shape, hair and lines it is what careful measuring can reach.
- **Skin tone is not judged**, only whether it is broken (black).
- **Darker skin.** The five people with brown or dark skin score 58 % on average, the others 66 %. Much of that was the app: with a later version that mends hair and folds it was 67 % against 70 %. But part of it can be the networks, which are known to judge some groups less well, and five people cannot settle it. Do not compare groups of people with this number.
- **Turned heads** score lower on shape (−13 % at 49 degrees), because the points on the far side are guesses.
- **Lines and pores** is the weakest part: hard shadows and shine count as lines too.
- **It leans on the app's fit** for pose, camera and light. If the fit is wrong, picture and light are wrong with it, which costs points but does not say why.
- **Blurred or small photos** score lower without the person being less alike.
- **It can be gamed.** Whoever tunes the app until one network is pleased raises the number and not the likeness. Look at all three networks, the parts and the pictures.

## Privacy

The tool compares a photo with the person made from it and with nothing else. It looks nobody up, gives no name and no verdict, and guesses no age, sex or origin. What the networks make of a face is biometric data: it stays in memory and is never written down. Only `cohort.json` holds such numbers, of invented people. The reports contain the photos, so treat them like the photos.

## If the app should show it one day

Whether visitors see a score is the owner's decision; nothing in the app calls any of this. The parts are ready: `src/photo/likeness.js` finds the five points, aligns the face, runs a network with the ONNX Runtime the app already ships, and holds the scale. `check.mjs` proves that a browser gets the same answer as the tools. A page would load `yunet.onnx` (0.2 MB) and `sface16.onnx` (19.5 MB) only when somebody asks, and needs the SFace row of `cohort.json` for the zero. On this scale SFace alone is less sure than the three together, and the finished person has to be drawn in the photo's pose and light first (`tools/evaluate/page.js` and `light.js` show how).
