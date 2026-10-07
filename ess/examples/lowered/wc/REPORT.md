# wc.ess lowered to Go

Files: `go.mod` (module `wc`, go 1.23), `main.go`, `wc_test.go`.

## Decisions

- **Target/deps**: Go 1.23, standard library only (`flag`, `io`, `os`, `fmt`, `strconv`); tests use `testing`.
- **File layout**: single `package main`; `count` is the `fn count`; the `on cli` entry point is `run(args, stdin, stdout, stderr) int`, called by `main` via `os.Exit`, so the CLI is testable without spawning a process.
- **`reader` type**: mapped to `io.Reader`. Return `(lines, words, bytes int, err error)`: the Ess signature has no error, but a reader can fail and the CLI must report unreadable files, so an `error` is appended (Go's normal error style).
- **Whitespace** (for "a word is a maximal run of non-whitespace"): the POSIX "C"-locale set, bytes ` \t\n\v\f\r`. Counting is byte-based, so multibyte UTF-8 (including U+00A0 NO-BREAK SPACE) is never whitespace. Matches GNU `wc` under `LC_ALL=C`.
- **Streaming/constant memory**: one fixed 64 KiB buffer per input, read in a loop; word state carries across chunk boundaries.
- **`...` usage text, flag parsing**: `flag` package with separate `-l`, `-w`, `-c` booleans (combined `-lw` is not supported, since the usage line shows separate flags). Output column order is always lines, words, bytes, whatever order the flags come in. A bad flag prints `usage: wc [-l] [-w] [-c] [file…]` to stderr and exits 2; `-h` prints the usage text and exits 0.
- **"right-aligned"**: every number is right-aligned to the width of the widest number that will be printed (counts and total), with columns separated by one space. With one column there is no padding. To know that width, per-file results are collected and printed after all inputs are counted. The results are only counts, so memory stays constant per file.
- **Unreadable files**: the error goes to stderr as `wc: <name>: <reason>` (for example `wc: x: no such file or directory`; updated after `wc.ess` pinned this format). No count line is printed for that file, and it adds nothing to the total. Exit code is 1. A directory opens but fails on read, and is handled the same way.
- **"more than one file"**: means more than one file *argument*, so a total line is printed even if some of those files failed.
- **stdin**: read only when there are no file arguments. With stdin the filename column is left off. `-` is *not* treated as stdin, since the source does not ask for that.

## Deviations

none (the source has no `~` lines). For reference, these are the differences from GNU coreutils `wc` 9.4 found by hand-testing; none of them breaks the source:
- When stdin is a pipe, GNU pads to width 7 (`      1       1       4`); this version pads to the widest number (`1 1 4`). When stdin is redirected from a regular file, and for named files, the output matched GNU byte for byte.
- The error reason is Go's lowercase text (`no such file or directory`) where GNU capitalizes it.
- Under a UTF-8 locale GNU also treats Unicode spaces as word separators. This version uses only the C locale's set.

## Conflicts

none

## Tests coverage map

- `eg "" -> (0,0,0)`, `eg "one two\nthree\n" -> (2,3,14)`, `eg "no newline" -> (0,2,10)`: `TestCountExamples`
- `! a word is a maximal run of non-whitespace`: `TestCountWordIsMaximalRunOfNonWhitespace`, `TestCountChunkBoundaries`
- `! a line is a "\n"; a final line without "\n" is not counted`: `TestCountLineIsNewline`
- `! constant memory`: `TestCountConstantMemory` (256 MiB of input, checks that total allocation stays under 1 MiB)
- `! exit 1 if any file could not be read, but still count the rest`: `TestCLIMissingFile` (missing file and directory)
- Steps (no flags means all counts, stdin, selected counts, total line, usage): `TestCLIStdinAllCounts`, `TestCLISelectedCounts`, `TestCLITotal`, `TestCLIBadFlag`, `TestCountReadError`

## Interpreter feedback

1. **`fn` signatures have no error channel.** `count(r: reader) -> (lines, words, bytes)` cannot fail according to the source, but a `reader` can, and the CLI's `! exit 1 if any file could not be read` depends on seeing read errors (a directory opens fine and only fails on read). I added an `error` return. INTERPRETER.md does not say whether a `fn` without `fail` may gain an error return, or whether doing so counts as "adding a parameter/feature". It would help to have guidance such as "a fn whose inputs can fail may return the target's error type", or a `fails` clause in signatures.
2. **`reader` is not an Ess type.** The type list (`text int num bool time duration bytes id list of …`) has no stream/reader type, yet the source uses one. I mapped it to `io.Reader` without trouble, but the type list should either include it or say that unknown types map to the closest idiomatic one.
3. **"right-aligned" is underspecified.** Aligned to what width: fixed 7 (GNU stdin), 8 (BSD), or the widest value? Two reasonable readers would produce different bytes on stdout. Given the `# matches POSIX wc` note, an `eg` for CLI output (or `? fixed width 7 | widest number`) would settle it. POSIX itself specifies `"%d %d %d %s\n"`, with no alignment at all, which pulls the other way.
4. **"whitespace" is undefined.** Does it mean ASCII/C locale, Unicode `IsSpace`, or locale-dependent? The `# matches POSIX wc` note suggests locale-dependent, which is out of reach with stdlib only. A `term whitespace` would remove the guess.
5. **The `#` note on the `!` line is ambiguous.** In `! a line is a "\n"; ... # matches POSIX wc`, I could not tell whether the note only explains the line rule or quietly requires POSIX compatibility everywhere (flag combining like `-lw`, `-` as stdin, the output format, the error message format). I read it narrowly. INTERPRETER.md says notes are "for humans", but a note that names a reference implementation strongly shapes choices.
6. **`each file (or stdin)` combined with "if more than one file".** It is unclear whether failed files count toward "more than one file". GNU counts them; I did too, but it is a guess.
7. **The `...` line is too short.** `...   # usage text, flag parsing` leaves open the usage-error exit code (I used 2), whether `-h` exists, and whether combined flags work. INTERPRETER.md says to report non-trivial `...` expansions as Decisions, which I did, but CLI exit codes are observable behavior. A `? exit 2 on bad usage` in the source would be better.
8. **What prints for a failed file is unstated.** The source says to "still count the rest" but not whether the failed file gets a line on stdout, or what the stderr message looks like. I printed nothing on stdout and a `wc: <error>` line on stderr.
9. **Where to test a `!` that sits after a clause is unclear.** In `count lines, words, bytes in one streaming pass ! constant memory`, the `!` lives in the `on cli` block, but the testable unit is `fn count`. INTERPRETER.md says "generate a runtime check or test where possible", but for memory bounds the test is heuristic (I bounded total allocation). Some guidance on testing resource constraints, or on when a `!` counts as "not testable", would help. The `check` mode mentions "`!` lines that cannot be tested", but lower mode never says what to do with them, for example whether to list them in the report.
10. **The report format has no place for a test coverage map or for differences from a reference implementation.** "Deviations" covers only `~` lines, so behavior differences against the `# matches POSIX wc` reference had no natural home. I put them under Deviations with a note.
11. **Lowering output order and form.** INTERPRETER.md asks for "one fenced block per file, each preceded by its path", which assumes chat output. When writing to disk, the code/tests/report order and the fenced-block format do not apply. A line saying how to adapt when files are written directly would help.
12. **Small mismatch in the target version.** The header says `target go 1.23`, which I used as the `go` directive. Nothing went wrong, but it is unclear whether `go 1.23` names a language version or a minimum toolchain (it matters for `min`/`max` builtins, which need 1.21 or later).
