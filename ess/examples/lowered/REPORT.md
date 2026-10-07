# Report for `slugify.ess`

**Decisions**
- `? unless the first word alone is too long`: chose yes. A single word longer than `max_len` is cut hard at `max_len` (required by `eg "a" * 70 -> "a" * 60`).
- Exposed `SLUG` (the `term Slug` pattern) as a module constant so the invariant test can check against it.
- Invariants run over 2000 seeded random strings, since `use stdlib only` rules out Hypothesis.

**Deviations**
- none (`~ via unicode normalization` followed as written: NFKD, then drop non-ascii).

**Conflicts**
- none
