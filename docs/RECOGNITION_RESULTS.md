# Handwriting results

Measured December 24, 2026 on Windows 11 with an RTX 5070 (12 GB), through the real app and real models.

- **Same characters:** the text matches after harmless LaTeX differences are removed.
- **Same mathematics:** the math engine also accepts it as equal.
- **Symbols wrong:** edits needed, divided by the length of the right answer.
- **Typical time:** the median for one line, with the model already loaded.

## Real human handwriting, 71 lines

From the public excerpt of Google's [MathWriting](https://github.com/google-research/google-research/tree/master/mathwriting) dataset (CC BY-NC-SA 4.0, used only for this test and not included here). It has much university-level notation, so it is harder than most school work.

| Reader | Same characters | Same mathematics | Symbols wrong | Failed | Time |
|---|---|---|---|---|---|
| gemma4:12b | 17% | **52%** | 12% | 0% | 0.35 s |
| Qwen3.5 (9B) | 30% | 39% | 14% | 0% | 0.47 s |
| Built-in reader | 30% | 34% | 20% | 4% | 0.81 s |
| qwen3-vl:4b | 10% | 27% | 22% | 1% | 0.57 s |

Same mathematics, by kind:

| Kind | Built-in | gemma4:12b | Qwen3.5 | qwen3-vl:4b |
|---|---|---|---|---|
| Fractions | 6 of 14 | 9 of 14 | 7 of 14 | 4 of 14 |
| Equations | 3 of 14 | 7 of 14 | 5 of 14 | 5 of 14 |
| Radicals | 5 of 11 | 4 of 11 | 3 of 11 | 3 of 11 |
| Exponents | 3 of 11 | 5 of 11 | 5 of 11 | 1 of 11 |
| Quadratics and polynomials | 1 of 4 | 2 of 4 | 2 of 4 | 1 of 4 |
| Decimals | 0 of 1 | 0 of 1 | 0 of 1 | 0 of 1 |
| Negatives | 0 of 1 | 0 of 1 | 0 of 1 | 0 of 1 |
| Other expressions | 6 of 15 | 10 of 15 | 6 of 15 | 5 of 15 |

Many misses confuse a capital with a small letter, such as C and c, which often can't be told apart in one line.

## Scripted writing, 30 lines

A program drew these from a fixed set of letter shapes with small wobbles. They show that the whole path works on simple school algebra. **They say little about real handwriting.** These figures come from an earlier run the same day, before the last cleanup rules were added.

| Setup | Same characters | Same mathematics | Symbols wrong | Failed | Backup used | Time |
|---|---|---|---|---|---|---|
| gemma4:12b with the built-in reader as backup | 70% | 87% | 4% | 0% | 0% | 0.75 s |
| gemma4:12b alone | 70% | 87% | 4% | 0% | n/a | 0.34 s |
| Built-in reader alone | 70% | 70% | 11% | 0% | n/a | 0.33 s |

## What we did with this

- gemma4:12b is the first local model suggested, then larger Qwen models. qwen3-vl:4b is never suggested.
- The built-in reader stays the default without a graphics card, because it is free, private and small.
- Before a step is called wrong, the app tries look-alike characters and asks if one of them fits.

## Limits

- 71 lines is a small sample. A few points between readers may be chance.
- The settings were tuned while looking at some of these lines, so expect slightly lower results on new ones.
- English sentences, work mixed with English, and whole pages were not measured with human writing.
- Memory: Ollama reported 5.4 GB for Qwen3.5. It reported 1.4 GB for gemma4:12b while the whole card had about 11 GB in use, so we don't trust that figure.
- Cloud models were not measured, because no keys were available.

## Run it yourself

Help, **Score handwriting readers on known writing**, or `scripts/benchmark/run.mjs`. Settings, Handwriting can save and export your own corrected samples. They stay on your device unless you share the file.
