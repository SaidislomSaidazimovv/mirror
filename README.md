# Mirror

Mandarin pronunciation practice for Russian and Uzbek speakers. Say a sentence, see which syllable was heard differently, then hear it set right in your own recording.

**[Try it live](https://mirroraii.vercel.app)**

## How it works

1. **Speak.** Read a sentence into the mic. Your pitch is drawn as ink while you talk.
2. **Diagnose.** Get one answer: which syllable to work on, or that no mistakes were found. Below it, each tone: good, off or unclear.
   **Fix.** Hear your own recording with the wrong tone set right, then say only that syllable again.
3. **Golden voice.** Hear the whole sentence from a model voice, with your pitch drawn over the model's.
4. **Mirror.** One syllable at a time, slowly: a 3D mouth beside your camera, and the tongue drawn from the side. You get a movement score, and with the microphone on it listens for whether you really say the syllable, and with which tone. The drawing follows textbook phonetics; it does not measure your tongue.

The model is a stock voice. Hearing it in a copy of your own voice is **not available yet**: the code is there, and opens with `VOICE_CLONING=on` once an ElevenLabs plan allows it ([roadmap](ROADMAP.md)). Setting a tone right needs no copy and happens in your browser. There are 48 sentences by topic and level, and you can add your own. Mirror remembers which tones give you trouble and picks sentences that practise them. Under **Change**, syllables that went wrong come back the next day and then after longer pauses, and you can hear yourself before and now. **Profile**, with your results and settings, opens after signing in; practice needs no account. The account keeps your results the same on every device ([what is open](ROADMAP.md)). The interface is in Uzbek, Russian and English.

## What it can and cannot tell you

Every number on screen is measured, and anything unmeasured shows a dash. Speech recognition guesses the likeliest sentence, so it can miss a weak tone; tones are therefore also measured from pitch, by small neural networks that run in your browser, also in noise, and say "unclear" when they cannot tell. Compared with teachers on 12 French learners, they find as many wrong tones as one teacher does, with somewhat more false alarms ([numbers](tools/train-tones/README.md)). A tone set right in your own recording is accepted by the same networks in 90% of cases, against 14% before; no listeners have judged yet how natural it sounds. This is practice, not an assessment.

## Privacy

The page learners see is [/privacy](https://mirroraii.vercel.app/privacy); its text is `privacy` in `web/src/i18n`. Keep both true when a service changes.

Mirror keeps no audio on a server. If you allow it, the syllables you find hard are kept on your own device, and you can delete them there. Recordings go to the speech services it uses: the browser's own recognition, OpenAI or Hugging Face, and, once cloning is open and you agree to it, ElevenLabs. A clone is deleted when you close the page, on a best-effort basis. Camera video never leaves your device, and neither does your voice in front of the camera: it is checked there, never recorded, stored or sent. Practice results stay on it too, unless you sign in: then your e-mail address and results are kept in a Supabase database in Frankfurt, where only you can reach them, and you can delete the account in the profile.

## Run it locally

You need Node.js 20+ and Python 3.12+.

```bash
git clone https://github.com/SaidislomSaidazimovv/mirror.git
cd mirror
cp .env.example .env        # add the keys you have
npm --prefix web install
npx vercel dev              # http://localhost:3000
```

For the interface alone, run `npm run dev` inside `web/`.

## Tests

```bash
python3 -m unittest discover tests
npm --prefix web run test:e2e
```

## Built with

React, TypeScript, Vite and Tailwind in `web/`; Python functions on Vercel in `api/`; ElevenLabs, OpenAI and MediaPipe.

## License

[MIT](LICENSE). Bundled third-party files are listed in [NOTICE.md](NOTICE.md).

Built in Tashkent.
