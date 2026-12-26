# Tone networks

`web/public/models/ear.bin` (1.2 MB) holds two small networks that run in the
browser. The first hears which sound is spoken in each hundredth of a second;
the known sentence is laid over that, which gives the time of every syllable.
The second sees only the pitch and loudness of those stretches and says which
tone was sung.

## Results

700 phrases of 3 to 12 syllables by 17 speakers no network was trained on, with
kinds of noise that were not in training either, measured with the packed
weights. "Before" is the earlier method on the THCHS-30 half of the phrases.

| | said right: good | unclear | wrongly off | before: good | before: unclear |
| --- | --- | --- | --- | --- | --- |
| studio | 90% | 7% | 3% | 67% | 30% |
| noise at 10 dB | 89% | 7% | 3% | 39% | 59% |
| noise at 5 dB | 86% | 10% | 4% | 17% | 82% |
| noise as loud as the voice | 80% | 16% | 4% | 5% | 94% |
| people talking nearby | 82% | 13% | 5% | 34% | 59% |
| far from the microphone | 87% | 10% | 3% | 9% | 90% |
| shouting, distorted | 90% | 7% | 4% | 66% | 31% |

The app also leaves syllables at the end unjudged when the sentence seems broken
off, which adds 1 to 2 points to "unclear".

On AISHELL-3, a second corpus with other microphones, "good" is 0 to 3 points lower.

Wrong tones were tested in two ways. A tone that does not belong to the
syllable is called off in 85% of cases and good in 4% (studio). In phrases
rebuilt with another tone's melody on one syllable (`swap.py`), it is called
off in 51% and good in 19%: a low third tone and a short fall sound alike in
quick speech.

All of this is native speech. No recordings of learners were available, so
nothing is known yet about them.

## Rebuilding

Data, all openly licensed: [THCHS-30](https://huggingface.co/datasets/changelinglab/thchs30-segment)
and [AISHELL-3](https://huggingface.co/datasets/AISHELL/AISHELL-3) (Apache 2.0),
noise from [MUSAN](https://www.openslr.org/17/) (CC BY 4.0) and
[DEMAND](https://zenodo.org/records/1227121) (CC BY 4.0).

Put 16 kHz mono recordings in `<work>/wav`, noise in `<work>/noise/musan` and
`<work>/noise/demand`, and AISHELL-3's transcripts in `<work>/aishell-train.txt`
and `aishell-test.txt`. Then, with `W=<work>`:

```bash
pip install numpy scipy jax optax pyarrow pyworld
python prepare.py <THCHS-30 parquet folder> $W
npx --prefix ../../web esbuild units.ts --bundle --platform=node --alias:@=../../web/src --outfile=$W/units.cjs && node $W/units.cjs $W
python make.py $W a 0 80000 $W/thchs.jsonl          # examples with noise, echo and distance
python train.py sounds $W a $W/s1.pkl 3
python line_up.py $W $W/s1.pkl <AISHELL .jsonl> $W/aishell.jsonl 0 1
python make.py $W b 0 160000 $W/thchs.jsonl $W/aishell.jsonl
python train.py tones $W b $W/t1.pkl 1
python resing.py $W 0 14000 $W/thchs.jsonl $W/aishell.jsonl    # voices with wrong tones
python make.py $W c 4 80000 $W/resung.0
python train.py tones $W "[bc]" $W/t2.pkl 2 128 $W/t1.pkl
python export.py $W/s1.pkl $W/t2.pkl ../../web/public/models/ear.bin
python exam.py $W 350 && python judge.py $W $W/s1.pkl $W/t2.pkl && python swap.py $W $W/s1.pkl $W/t2.pkl
```

`make.py`, `line_up.py` and `resing.py` take a part number, so several can run
at once. Training takes a few hours on four processor cores.

`front.py` and `web/src/lib/hearing.ts` must compute the same numbers;
`web/e2e/logic.spec.ts` checks one against the other.
