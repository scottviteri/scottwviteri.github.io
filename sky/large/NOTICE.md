# MusicAr-L weights

The nine files named `notes-*.bin` contain a four-bit adaptation of [Dmytro Hilei’s MusicAr-L](https://huggingface.co/Dimitri-206265/musicar-L/tree/5bf3c1f8e855cb403a6ec189d5db7bb02ebf698b), from [*musicar: autoregressive symbolic music models*](https://github.com/DmytroHilei/Music_generative_model) (2026). The weights here are licensed under [Creative Commons Attribution–NonCommercial–ShareAlike 4.0 International](https://creativecommons.org/licenses/by-nc-sa/4.0/). This is a separate license from the website code. See the [legal code](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en) for the full terms and disclaimer of warranties.

For this browser adaptation, we converted the BF16 checkpoint to signed four-bit projection matrices with a separate scale per 64 weights and floating-point embedding and normalization tables. We repacked the results in a different layout and split them into nine checksummed files. There was no fine-tuning. No endorsement by the original creator is implied.

The [model card](https://huggingface.co/Dimitri-206265/musicar-L/blob/5bf3c1f8e855cb403a6ec189d5db7bb02ebf698b/README.md) credits [GigaMIDI](https://huggingface.co/datasets/Metacreation/GigaMIDI) ([paper](https://arxiv.org/abs/2502.17726)), [Aria-MIDI](https://huggingface.co/datasets/loubb/aria-midi) ([paper](https://arxiv.org/abs/2504.15071)) and [Discover MIDI](https://huggingface.co/datasets/projectlosangeles/Discover-MIDI-Dataset). See the sources for their respective terms.

[Rebuild instructions and tests](https://github.com/scottviteri/scottwviteri.github.io/tree/main/_studio/sky-model/large)
