# Third-party files

The MIT license in `LICENSE` covers Mirror's own code. These bundled files belong to others and keep their own terms:

| File | Source |
|---|---|
| `web/public/avatars/facecap.glb` | Face Cap head model, taken from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf) |
| `web/public/basis/` | Basis Universal transcoder by Binomial, [Apache License 2.0](https://github.com/BinomialLLC/basis_universal/blob/master/LICENSE) |

`web/src/data/toneModel.ts` is Mirror's own model, trained on [THCHS-30](https://www.openslr.org/18/) (Dong Wang, Xuewei Zhang, Zhiyong Zhang, Tsinghua University; Apache License 2.0) with the timings of [changelinglab/thchs30-segment](https://huggingface.co/datasets/changelinglab/thchs30-segment). No recordings are included.

npm and Python packages are listed in `web/package.json` and `api/requirements.txt`.
