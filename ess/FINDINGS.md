# Findings from the first blind runs

To test whether Ess can really be interpreted from [`INTERPRETER.md`](INTERPRETER.md) alone, three separate model runs were given only that prompt and one input each, with no access to the spec or to each other's work:

| Run | Input | Output | Result |
|---|---|---|---|
| lower | `wc.ess` (v0.1) | Go CLI, 11 tests | `go vet` clean, all tests pass. Output matches GNU `wc` byte for byte on files, totals, flags, a missing file (exit 1) and input with no trailing newline. |
| lower | `shortener.ess` (v0.1) | TypeScript + Hono service, 22 tests | `tsc` clean, all tests pass, including 50 concurrent hits. Create, redirect, stats, 404 and 400 checked by hand with curl. |
| lift | `lowered/slugify.py` + tests | `slugify.lifted.ess` | Recovered every example and both invariants, and flagged two real defects in the reference code as `?`. |

## What worked

- **The markers did their job.** Every `!` was implemented and tested; every `?` was resolved and reported; the single `~` that wasn't followed literally was reported as a deviation.
- **Examples carried the most weight.** Where an `eg` existed, there was no disagreement. Nearly every guess happened where there was no example.
- **Lifting found bugs.** The blind lift marked as accidental that characters with no ASCII form were deleted rather than separating words (`"a—b"` became `"ab"`), and that `max_len` was never validated (0 always failed with a misleading message; negative values sliced from the end). Both were real. They are now pinned in `slugify.ess` and fixed in the reference. This is the reduction protocol working: map (lift), notice what isn't essential or isn't intended, fix, lower again.

## Where interpreters had to guess

Together the three runs reported nearly 40 points of friction. Grouped:

1. **No concrete syntax in the prompt.** The lifter had to invent the header, `fn` signatures and `eg` argument syntax.
2. **Inline markers were inconsistent.** The v0.1 spec said an inline marker applied to the clause *before* it, but its own examples used both directions (`retry ~ 3 times` vs. `timeout after 5s !`). Field modifiers (`!unique`) and constraints inside types (`int ! > 0`) weren't covered.
3. **Notes carrying requirements.** `# map errors once, in one place` and `# unreadable files still count` were real requirements written as notes, which the prompt says are for humans.
4. **Header scope.** Does a `?` option extend `use`? Does a framework bring its runtime adapter? Does `use` limit dev tooling? Is the target version a minimum?
5. **Missing vocabulary.** No `reader` type; no way to say a function can fail; `whitespace`, `right-aligned`, `before now`, `retry 5 times` and `{origin}` each split readers.
6. **Unspecified observable behavior.** Error message wording, error bodies, time formats, stats for an expired link, and exit codes for bad usage were all invented.
7. **Report shape.** There was nowhere to record which test covers which `!`, or how an untestable `!` is satisfied, and the file output format assumed a chat reply.

## What changed in v0.2

| Friction | Change |
|---|---|
| 1 | `INTERPRETER.md` opens with a complete example covering every construct. |
| 2 | One rule everywhere: a marker governs the text **after** it, up to the next marker or `#`. Fields, parameters and terms use the same rule. |
| 3 | Notes never carry requirements; *check* mode flags notes that look like them. Both examples fixed. |
| 4 | `target` version is a minimum; frameworks imply their adapter; `?` options extend `use`; dev tooling is free but reported. |
| 5 | Added `reader`/`writer`; `fail` in a body makes the function fallible; unknown types map to the nearest idiom; a table of phrasings that commonly fork, with the precise alternative. |
| 6 | Unmentioned observable behavior follows target conventions and is always listed under *Decisions*. The examples now pin what the runs had to guess. |
| 7 | The report gains a **Coverage** section; the file output format is defined and matches what `tools/ess.py` extracts. |

The lowered `wc` and `shortener` were written against v0.1. Their decisions are what v0.2 now pins in the sources, so they still conform; the one place they didn't (`wc`'s error lines read `wc: open x: …`), the code was updated to the pinned `wc: x: …` format.

## Next

- Re-run all three blind against v0.2 and count the remaining guesses. The aim is fewer each round, not zero: a `?` that an interpreter resolves and reports is working as designed.
- Lift `wc` and `shortener` back to Ess and compare with their sources, to test whether lift(lower(x)) reaches a fixed point.
