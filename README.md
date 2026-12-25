# Mirror

Hear yourself speak Mandarin.

Mirror is a single-screen Mandarin pronunciation tool aimed at Russian and Uzbek speakers. The app records your attempt, shows which syllable was heard differently and how, and plays the sentence in a clone of your own voice with both pitch lines drawn over each other.

- Live: https://mirroraii.vercel.app
- Repo: https://github.com/SaidislomSaidazimovv/mirror

## The Problem

Mainstream language apps grade Mandarin speakers with a green tick that says nothing. Russian and Uzbek learners get the same generic feedback as everyone else; their actual L1-driven articulation errors (palatalized retroflexes, missing /ü/) are never named. After months of practice, the same mistakes stay.

## The Loop

1. SPEAK: read a Mandarin sentence into the mic.
2. DIAGNOSE: the first syllable that was heard differently, and whether the tone, consonant or vowel changed.
3. MODEL VOICE: the sentence in your cloned voice (0.1×–2×), with your measured pitch over the model's.
4. MIRROR: follow a 3D mouth on camera and get a movement match score.

Before the first attempt, Step 0 records a short clip in your own language to seed the voice clone. It needs your explicit consent, and you can skip it and use a stock voice.

## Current Features

- Speech recognition: the browser's Web Speech API, then OpenAI transcription or HuggingFace Whisper on the server.
- Comparison by sound (`web/src/lib/pronunciation.ts`): transcript and target are turned into pinyin and aligned, so 他/她 match and 学/雪 is reported as a tone error.
- Pitch comparison (`web/src/lib/pitch.ts`): fundamental frequency measured from both recordings in the browser.
- AI tutor: words the measured difference in Uzbek, Russian or English (OpenAI, Gemini as backup, offline cues last).
- Voice cloning with ElevenLabs; the clone is deleted when the page closes (best effort).
- Movement match (`web/src/lib/movementMatch.ts`): correlation between your mouth opening and the avatar's. Holding one pose scores 0.
- Custom sentences in Russian, Uzbek or English, translated by OpenAI.

## Roadmap

- Per-syllable tone scoring (needs forced alignment, or a service such as Azure Pronunciation Assessment)
- A native speaker's recorded mouth instead of the rule-based avatar
- Adaptive practice from past mistakes

## Stack

| Layer | Choice |
|---|---|
| Frontend | Vite + React 19 + TypeScript + Tailwind v4 |
| State | Zustand (single global session, persist middleware for prefs) |
| Motion | Motion (formerly Framer Motion) |
| Audio capture | MediaRecorder + AnalyserNode (single mic stream) |
| ASR primary | Browser Web Speech API (zh-CN) |
| ASR fallback | OpenAI transcription, then HuggingFace Whisper Large V3, via /api/asr |
| Voice cloning | ElevenLabs Flash v2.5 + Instant Voice Cloning via /api/clone, /api/synth, /api/clone_delete |
| AI Tutor | OpenAI GPT-4o-mini, Gemini Flash as backup, via /api/explain |
| Face tracking | MediaPipe Tasks-Vision Face Landmarker |
| Backend | Vercel Python serverless functions (proxies that hide HF / ElevenLabs / Gemini keys) |
| Deploy | Vercel — one repo, frontend + serverless |

## Local Setup

Requires Node.js 20+ and Python 3.12+ for the serverless functions.

```bash
git clone https://github.com/SaidislomSaidazimovv/mirror.git
cd mirror/web
npm install
```

Create `.env` at the repository root with the keys you have (none of them are required to boot the app — missing keys degrade gracefully):

```env
OPENAI_API_KEY=your_openai_key_here

HF_TOKEN=your_huggingface_token_here
HF_ASR_ENDPOINT=https://router.huggingface.co/hf-inference/models/openai/whisper-large-v3

ELEVENLABS_API_KEY=your_elevenlabs_key_here
ELEVENLABS_MODEL=eleven_flash_v2_5

GEMINI_API_KEY=your_gemini_key_here
GEMINI_MODEL=gemini-3.6-flash

ALLOWED_ORIGINS=http://localhost:5173,http://localhost:3000
```

Run:

```bash
# Frontend only — ASR will use the browser engine and fall back gracefully
npm run dev                # http://localhost:5173

# Full stack — frontend + serverless functions on one port
npm i -g vercel
vercel dev                 # http://localhost:3000
```

## Tests

```bash
# API: origin, voice ownership, limits, malformed input (fake upstream)
python3 -m unittest discover tests

# Browser flow and sound comparison: production build, fake mic, mocked API
cd web && npm run test:e2e
```

## Why This Is Honest

- Nothing on the diagnosis card is scripted: it comes from the transcript and pinyin.
- Speech recognition guesses the likeliest sentence, so it can hide a weak tone or accent. The card says so, and the pitch lines are there to catch it.
- The learner picks their first language. The app does not detect it.
- Unmeasured values show a dash, and there is no combined score.

Where audio goes: the reference clip goes to ElevenLabs for cloning. Attempts go to the browser vendor's speech service, and to OpenAI or HuggingFace when that returns nothing. Mirror itself stores no audio.

## License

MIT. See `LICENSE`.

Built in Tashkent.
