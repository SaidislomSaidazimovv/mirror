# The films of the first page

Rendered with Blender (`pip install bpy`, 5.3) from what Mirror measured: the lines and spans in
`voice-line.json` (`e2e/logic.spec.ts` holds them to the recordings) and the pitch of `web/public/demo/tone/da1.wav` to `da4.wav`. Height is
pitch, thickness is loudness. Nothing in the strokes is invented; the head's lips follow the same
mouth shapes as the app's own (`web/src/lib/arkitVisemeMap.ts`).

1. `data/` holds what is taken from the app and is not committed: `head.json` (run Vite on port 4310,
   then `node extract.cjs data`), `da.json` (`pitchContour` of the four syllables as `{"1": [[t, st, amp], ...]}`,
   with half a second of silence before each) and `ma.ttf` (Ma Shan Zheng).
2. `python hero.py wide 0/1 all 16 90`, `python hero.py tall 0/1 all 16 100`, `python story.py 0/1 all 14 75`,
   `python tones.py 100`, `python pair.py 100`. Arguments: part/parts, frames, samples, percent of full size.
3. `sh enc.sh wide`, `tall`, `story` make the films and their first and last pictures; the stills are
   flattened on white and saved as WebP.

`enc.sh` puts a key frame at the start of each chapter; `CHAPTERS` in `web/src/components/Film.tsx` has the same times.
