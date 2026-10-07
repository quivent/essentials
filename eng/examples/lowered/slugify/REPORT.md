# Report for `slugify.eng`

Lowered blind from `eng/INTERPRETER.md` and `slugify.eng` alone. 14 tests pass (`python3 -m unittest`): 8 examples, 4 for the two *must* sentences, 2 properties over 2,000 seeded titles. Signature chosen: `slugify(title: str, maximum: int = 60) -> str`.

**Decisions**
- Parameter named `maximum`, after the later references to "the maximum".
- *Choose* (first word alone too long): cut hard at the maximum, the only reading consistent with "70 a's give 60 a's".
- Accent folding: NFD, then drop combining marks. Not NFKD, which also rewrites non-accents (`²`→`2`, `ﬁ`→`fi`).
- Letters that don't decompose (`ß`, `ø`) separate words; no transliteration.
- Error messages invented: "maximum must be at least 1, got N" and "nothing left to slugify in '<title>'".
- Properties sampled with a seeded generator, mixing the default maximum with values 1–30.

**Deviations**
- none

**Conflicts**
- none ("cut it to the maximum" and "a cut must never end mid-word" were read together as "cut to at most the maximum").

**Coverage**
- Each example: one test in `Examples`.
- *must* separate words: `Musts.test_non_ascii_must_separate_words`.
- *must never* end mid-word: three tests in `Musts`, including 500 seeded random cases.
- Both properties: `Properties`.

## Compared with the Ess lowering

On 50,000 random titles drawn from ascii, accented letters, `ß`, `Ø`, dashes and `İ`, this implementation and `ess/examples/lowered/slugify.py` (lowered from `slugify.ess`) return identical results, refusals included. They differ only on Unicode compatibility characters (`²`, `ﬁ`, full-width `Ｆ`), which the Ess lowering folds (NFKD) and this one treats as separators (NFD). Neither source pins that down.

## Interpreter feedback
1. "with a maximum length of 60 unless given": the name ("maximum length" vs. "the maximum") and the optional-parameter reading are both implicit.
2. "(é becomes e.)" works like an example but parentheses are never requirements; it should be a *For example*. Which normalization form is meant is unstated.
3. "Any other character that isn't ascii": "other" than what? Read as "still present after folding".
4. "letters or digits": Unicode or ascii? Read as ascii, from the slug definition.
5. "cut it to the maximum" nearly conflicts with the *must* that follows; "cut it to at most the maximum" would be exact. The *choose* is forced by an example and could just be stated.
6. "70 a's give 60 a's." isn't in the reserved `"A" gives "B"` form; easy for people, not for a strict reader.
7. "A maximum of 0 is refused." names no title.
8. The idempotence property doesn't say which maximum the second call uses.
9. "one small function": does it forbid module-level constants?
10. "It" as the running value worked well throughout.
