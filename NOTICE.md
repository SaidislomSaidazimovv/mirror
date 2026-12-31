# Third-party files

The MIT license in `LICENSE` covers Mirror's own code. These bundled files belong to others and keep their own terms:

| File | Source |
|---|---|
| `web/public/avatars/facecap.glb` | Face Cap head model, taken from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) |
| `web/public/basis/` | Basis Universal transcoder by Binomial, [Apache License 2.0](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE) |

`web/public/models/ear.bin` is Mirror's own model. It was trained on:

- [THCHS-30](https://www.openslr.org/18/) by Dong Wang, Xuewei Zhang and Zhiyong Zhang, Tsinghua University (Apache License 2.0), with the timings of [changelinglab/thchs30-segment](https://huggingface.co/datasets/changelinglab/thchs30-segment)
- [AISHELL-3](https://www.openslr.org/93/) by Beijing Shell Shell Technology (Apache License 2.0)
- the [OMPAL corpus](https://github.com/phantomhsieh/OMPAL-corpus) of French learners of Mandarin (CC BY 4.0), [Interspeech 2025](https://www.isca-archive.org/interspeech_2025/hsieh25b_interspeech.html)
- noise from [MUSAN](https://www.openslr.org/17/) by David Snyder, Guoguo Chen and Daniel Povey (CC BY 4.0) and [DEMAND](https://zenodo.org/records/1227121) by Joachim Thiemann, Nobutaka Ito and Emmanuel Vincent (CC BY 4.0)

It contains no recordings. The three test voices in `web/e2e/voices/` and the examples in `web/public/demo/tone/` are cut from THCHS-30; Mirror changed the tone of one syllable in `wrong.wav` and of the single syllables `da1.wav` to `da4.wav`.

The films and pictures in `web/public/film/` were rendered with Blender by `tools/landing-film`. They show the Face Cap head model named above and characters in [Ma Shan Zheng](https://fonts.google.com/specimen/Ma+Shan+Zheng) (SIL Open Font License 1.1).

npm and Python packages are listed in `web/package.json` and `api/requirements.txt`.
