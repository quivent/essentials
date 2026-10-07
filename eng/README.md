# Eng

**Eng** is plain English written so that a program can be built from it without guessing. It is the spoken cousin of [Ess](../ess): the same idea, where every rule says how sure it is, but carried by ordinary words instead of symbols.

```eng
To slugify a title, with a maximum length of 60 unless given:
  Fold accents to plain letters, ideally through unicode normalization.
  Any other character that isn't ascii must separate words, like punctuation.
  Lowercase it.
  Replace each run of characters that aren't letters or digits with one hyphen.
  Choose what happens when the first word alone is too long.
  For example, "Héllo, World!" gives "hello-world".
```

## The idea in one table

| Write | Means |
|---|---|
| **must**, **never**, **always** | a hard rule, tested |
| a plain command | do this, choose how |
| **should**, **ideally**, **about** | a hint |
| **choose**, **either … or …** | undecided: pick and report |
| *(parentheses)* | a note for people |

A short list of reserved words (*means*, *at most*, *up to*, *before*, *each*, *unless*, *either … or*, *For example*…) always carries one meaning. Everything else is ordinary English. A sentence is finished when it has one reading, and should be cut until removing another word would add a second.

## Files

- [`SPEC.md`](SPEC.md): the language (v0.1), with open questions for v0.2.
- [`INTERPRETER.md`](INTERPRETER.md): the system prompt for an LLM interpreter. `python ess/tools/ess.py lower file.eng` uses it automatically.
- [`examples/`](examples): `slugify.eng` and `wc.eng`, the same programs as the Ess examples, sentence for sentence, so the two can be compared.
- [`examples/lowered/`](examples/lowered): blind lowerings of both, with their reports. Both match the code built from the Ess versions: slugify on 50,000 random titles (apart from Unicode compatibility characters, which neither source pins down), wc on stdout, stderr and exit code in 9 of 10 side-by-side runs.
- The site page `ess/site/eng.html` presents all of this.
