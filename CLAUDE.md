# Mirror

- [ROADMAP.md](ROADMAP.md) holds what is done, what is next and what is on hold. Read it first and keep it current.
- **On hold:** the model in the learner's own voice. It stays "not available yet" until the owner has an ElevenLabs plan that allows cloning; then `VOICE_CLONING=on` in Vercel opens it. Do not build or host our own cloning model, and do not delete the cloning code.
- Every number and claim on screen must be measured. What is missing is said plainly, never faked.
- The tone is serious: no points, stars, leagues or maps.
- Interface text lives in `web/src/i18n` in Uzbek, Russian and English; all three change together.
- Tests: `python3 -m unittest discover tests` and `npm --prefix web run test:e2e`.
