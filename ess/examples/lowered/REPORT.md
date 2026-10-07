# Report for `slugify.ess`

**Decisions**
- `? unless the first word alone is too long`: chose yes. A single word longer than `max_len` is cut hard at `max_len` (required by `eg "a" * 70 -> "a" * 60`).
- Lowercase before decomposing, then drop combining marks, so "İ" folds to "i" rather than leaving a stray mark that would become a separator.
- Exposed `SLUG` (the `term Slug` pattern) as a module constant so the invariant tests can check against it.
- Invariants run over 2000 seeded random strings, since `use stdlib only` rules out Hypothesis.

**Deviations**
- `~ via unicode normalization`: followed (NFKD), but by dropping combining marks rather than encoding to ascii, because the `!` line needs leftover non-ascii characters to survive long enough to become separators.

**Conflicts**
- none
