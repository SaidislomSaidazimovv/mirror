# Tone networks

`web/public/models/ear.bin` (1.9 MB) holds three small networks that run in the
browser. The first hears which sound is spoken in each hundredth of a second;
the known sentence is laid over that, which gives the time of every syllable.
The other two see only the pitch and loudness of those stretches and say which
tone was sung. One of them was also taught by learners; their odds are averaged.

## Results on learners

Twelve French learners from [OMPAL](https://github.com/phantomhsieh/OMPAL-corpus)
whom no network was trained on, marked by three teachers (`teachers.py`, 3,910
syllables with a clear or majority verdict against them):

| teachers | called good | unclear | called off |
| --- | --- | --- | --- |
| all say right | 82% | 12% | 6% |
| most say wrong | 17% | 26% | 57% |
| all say wrong | 11% | 25% | 64% |

Before learners were in the training, 15% of right tones were called off and
72% good; 84% of the wrong ones were found. The limits were moved to blame less.
They were chosen on six other
learners, per tone, so that each tone is blamed wrongly about equally often. An
unclear tone is shown with the tone it came closest to, so 89% of the tones that
all teachers call wrong are pointed out in one way or the other.

Training on learners twice more, with fresh noise, and averaging up to four
networks did not find more: the area under the curve stayed at 0.85 on the six.
More learners would help, not more training.

Teachers disagree too. Marked by the other two, one teacher finds 58% of the
wrong tones and calls 5% of the right ones wrong; the networks find 58% and
call 7% wrong. Fourth tones are the weakest: 50% of the wrong ones are found.

The learners all speak French and read the same 84 sentences, some of which
were in the training by other people. Other first languages are untested. To add
recordings, put them in the format of `ompal.json` (see `learners.py`).

## Results in noise

700 phrases of 3 to 12 syllables by 17 native speakers no network was trained
on, with kinds of noise that were not in training either, measured with the
packed weights. "Before" is the earlier method on the THCHS-30 half.

| | said right: good | unclear | wrongly off | before: good | before: unclear |
| --- | --- | --- | --- | --- | --- |
| studio | 95% | 4% | 1% | 67% | 30% |
| noise at 10 dB | 94% | 5% | 2% | 39% | 59% |
| noise at 5 dB | 92% | 6% | 2% | 17% | 82% |
| noise as loud as the voice | 89% | 9% | 1% | 5% | 94% |
| people talking nearby | 90% | 8% | 2% | 34% | 59% |
| far from the microphone | 93% | 6% | 2% | 9% | 90% |
| shouting, distorted | 94% | 5% | 2% | 66% | 31% |

On AISHELL-3, a second corpus with other microphones, "good" is 1 to 3 points lower.
The app also leaves syllables at the end unjudged when the sentence seems broken
off, which adds 1 to 2 points to "unclear".

`swap.py` rebuilds native phrases with a wrong melody on one syllable. A textbook
tone is called off in 49% of cases and good in 20%; a melody cut from quick
speech in 33% and 32%. A low third tone and a short fall are the hardest pair.

## Rebuilding

Data, all openly licensed: [THCHS-30](https://huggingface.co/datasets/changelinglab/thchs30-segment)
and [AISHELL-3](https://huggingface.co/datasets/AISHELL/AISHELL-3) (Apache 2.0),
learners from [OMPAL](https://github.com/phantomhsieh/OMPAL-corpus) (CC BY 4.0),
noise from [MUSAN](https://www.openslr.org/17/) (CC BY 4.0) and
[DEMAND](https://zenodo.org/records/1227121) (CC BY 4.0).

Put 16 kHz mono recordings in `<work>/wav`, noise in `<work>/noise/musan` and
`<work>/noise/demand`, and AISHELL-3's transcripts in `<work>/aishell-train.txt`
and `aishell-test.txt`. Then, with `W=<work>`:

```bash
pip install numpy scipy jax optax pyarrow pyworld opencc-python-reimplemented
python learners.py <OMPAL folder> $W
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
python resing.py $W 10 11800 $W/thchs.jsonl $W/aishell.jsonl
python make.py $W d 20 120000 $W/resung.10
python train.py tones $W "[bcd]" $W/t3.pkl 2 128 $W/t2.pkl
python line_up.py $W $W/s1.pkl $W/learners.jsonl $W/lea 0 1
python make.py $W o 0 64000 $W/lea.0
# $W/m_*: links to o and to a part of b, c and d (40,000, 20,000 and 30,000 examples)
python train.py tones $W m $W/t4.pkl 2 128 $W/t3.pkl    # keep what it saves after the first pass
python export.py $W/s1.pkl $W/t3.pkl $W/t4.pkl ../../web/public/models/ear.bin
python teachers.py $W $W/lea.0 $W/t3.pkl $W/t4.pkl
python exam.py $W 350
python judge.py $W $W/s1.pkl $W/t3.pkl $W/t4.pkl
python swap.py $W $W/s1.pkl $W/t3.pkl $W/t4.pkl
```

## Setting a tone right, and one syllable said again

`web/src/lib/voice.ts` on recordings of the 12 held-out learners, where most
teachers called the syllable wrong. The networks judge both, so this shows that
the tone changed as meant, not how natural it sounds; that needs listeners.

| | share |
|---|---|
| wrong syllables that could be changed (184 of 200) | 92% |
| accepted as right before / after | 14% / 90% |

`scoreTake` in `web/src/lib/toneScore.ts`, with the same syllable cut out and
judged as a take of its own: 76% of 127 right ones are accepted and 4% called
wrong; of 47 wrong ones 19% are accepted and 43% called wrong.

## The lines and the slices that are played

`pitchTrack` against Praat on 120 recordings each of learners and natives: 97%
of the moments both call voiced lie within a semitone; 1.7% (learners) and 0.6%
(natives) are more than three semitones off. In 107 sentences joined from slow
native syllables, the edge of a syllable is typically 0.01 s from the true one
(0.28 s before `widen`), but in one of ten cases more than 0.2 s.

`make.py`, `line_up.py` and `resing.py` take a part number, so several can run
at once. Training takes a few hours on four processor cores.

`front.py` and `web/src/lib/hearing.ts` must compute the same numbers;
`web/e2e/logic.spec.ts` checks one against the other.
