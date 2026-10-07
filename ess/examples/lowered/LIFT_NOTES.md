# Lift notes: slugify.py -> slugify.lifted.ess

## 1. Ambiguities in the lift instructions (INTERPRETER.md) and what I guessed

- **Concrete syntax is not given.** INTERPRETER.md names keywords and markers but never shows the header, `fn` signature, or `eg` argument syntax, and I was told not to read SPEC.md. Guessed:
  - Header as `target python` / `use stdlib only` (the phrase "use stdlib only" appears in the lowering rules, so that one is fairly safe; `target python` is a guess).
  - `fn name(param: type = default) -> type` borrowed from the `shape` field syntax.
  - Keyword arguments in `eg` as `"quick brown fox", max_len: 12`; repetition as `"a" * 70` (Python-ish; not sure Ess allows an expression there).
  - Error naming: `fail ValueError "nothing to slugify"` and `eg ... fails ValueError`. Unclear whether Ess error names should be target-neutral (e.g. `EmptySlug`) and map to ValueError on lowering. I kept ValueError because the test relies on that exact type.
- **"Highest altitude" vs. "determines observable behavior"** pull against each other for the truncation rule and the ascii fold. I spelled out the truncation sub-steps (the `max_len=12` example alone does not pin down the "no hyphen in the cut -> hard cut" or "cut lands exactly on a hyphen" cases) and named NFKD explicitly, since "strip accents" would let a lowerer use a different method that behaves differently on ß/Ø/ligatures.
- **Where invariants go.** Unclear whether `invariant` belongs inside the `fn` or at top level, and whether a `!` on an invariant is meaningful. I nested them under the fn and marked `!` on the two the tests check.
- **Unchecked but implied properties.** "result length <= max_len" holds by construction but no test checks it. The rules say `!` is for what tests/callers rely on, so I left it unmarked. A reader could argue it is the core contract and deserves `!`.
- **Exported `SLUG` pattern.** The rules do not say how to lift a module-level constant that only the tests use. I made it a `term` (the concept "slug") with a `!` line that it must be exported as `SLUG`, since test_slugify.py imports it by name.
- **Test sampling details** (random seed 0, 2000 samples, the extra alphabet) were dropped as test mechanics that the "invariant -> random samples when stdlib only" rule regenerates. The test alphabet contains ß, Ø, em/en dash, ellipsis, which hints that the original author cared about those chars, but I could not tell what they wanted.
- **The "#" comment on the word-boundary step** ("prefer whole words") is my inferred intent, not something stated in the code.

## 2. `?` items flagged

- **Non-decomposable chars vanish instead of separating.** `encode("ascii", "ignore")` deletes ß, Ø, em-dash, ellipsis, etc. outright. So "straße" -> "strae" and "a—b" -> "ab" (two words glued together), while "a-b" and "a b" become "a-b". This looks like a side effect of the chosen mechanism rather than an intended rule. A lowerer that transliterates (ß -> ss) or maps unknown chars to "-" would be arguably better but would differ observably.
- **`max_len` is unvalidated.** `max_len=0` makes every input fail with "nothing to slugify" (misleading message). Negative values hit Python negative indexing (`slug[:-1]`, `slug[-1]`), giving output that is neither intentional nor documented. Probably should be `! max_len >= 1` or a distinct error. Left as `?` since it is a behavior change either way.
