# Tone model

`web/src/data/toneModel.ts` is a 31-32-5 network that says which tone a
syllable's pitch line looks like. These scripts rebuild it from
[THCHS-30](https://huggingface.co/datasets/changelinglab/thchs30-segment)
(Apache 2.0): 60 native speakers, many reading the same texts, with the time of
every sound.

Put some of the dataset's `.parquet` files in a folder, then:

```bash
pip install numpy pyarrow scikit-learn
python prepare.py <parquet folder> <work folder>
npx --prefix ../../web esbuild features.ts --bundle --platform=node --alias:@=../../web/src --outfile=<work folder>/features.cjs
for p in 0 1 2 3; do node <work folder>/features.cjs <work folder> $p 4 & done; wait
python train.py <work folder> ../../web/src/data/toneModel.ts
```

`features.ts` runs the app's own code (`align`, `pitchTrack`, `toneFeatures`),
so the network learns from exactly what it will see in the browser: a phrase
cut from one speaker, lined up with another speaker's reading of it.

Result on ten speakers it never heard (24,745 syllables measured of 29,060):

| | good | unclear | off |
| --- | --- | --- | --- |
| tone said correctly | 82% | 15% | 3% |
| another tone said | 8% | 26% | 66% |

"Another tone" is simulated by scoring a real syllable against a tone that was
not meant. No recordings of learners were available, so these numbers are for
native voices.
