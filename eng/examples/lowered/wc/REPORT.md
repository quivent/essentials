# Report for `wc.eng`

Lowered blind from `eng/INTERPRETER.md` and `wc.eng` alone. `gofmt`, `go vet` clean; `go test` passes (16 tests).

**Decisions**
- *Choose* combined flags: allowed (`-lw`); each letter must be l, w or c. Flags are recognized anywhere in the arguments.
- `-` and `--` are not special: `-` is a file name, `--` an unknown flag.
- Usage line: `usage: wc [-l] [-w] [-c] [file…]`, from the *When run as* line.
- One width for all columns, computed over every printed number including the total, so output waits until all files are counted (memory grows with the number of files, not their size).
- Total line named `total`; sums readable files only; printed whenever more than one file is named.
- Reason text is Go's errno text with the operation and path removed. A failed stdin read prints `wc: standard input: <reason>`.
- Exit codes: 0, 1 for any unreadable file, 2 for an unknown flag.

**Deviations**
- none (the text has no *should*).

**Conflicts**
- none.

**Coverage**
- Examples: `TestCountExamples`; words across read boundaries: `TestCountWordAcrossReads`.
- Read errors: `TestCountRefusesOnReadError`, `TestDirectoryFailsOnRead`.
- *Memory must stay constant*: `TestCountConstantMemory` (allocations equal for 64 MiB and 1 KiB); guaranteed by a fixed buffer.
- *Right-aligned to the widest*: `TestRightAlignedToWidest`, `TestStdinAllCounts`, `TestRestStillCountedAndTotal`.
- *Unreadable file message*: `TestUnreadableFile`, `TestDirectoryFailsOnRead`.
- *Rest still counted, exit 1*: `TestRestStillCountedAndTotal`, `TestTotalEvenIfNoneReadable`.
- *Unknown flag*: `TestUnknownFlag`.

## Compared with the Ess lowering

Run side by side with `ess/examples/lowered/wc` on single and multiple files, `-l`, `-w -c`, 200 KB of random bytes, a missing file, a directory, and stdin: stdout, stderr and exit code are identical. The only difference is an unknown flag, where both print the usage line and exit 2, and the Ess lowering also prints Go's own `flag provided but not defined` line first.

## Interpreter feedback
1. "right-aligned to the width of the widest one printed": does the total count, and is the width per column or shared? It also forces buffering all output, which sits uneasily with "memory use must stay constant".
2. "Memory use must stay constant": constant in what? Read as file size.
3. "readable or not" could attach to "named" or "print"; the total's contents and label are unstated.
4. `<reason>`: strerror text or the runtime's?
5. Standard input has no display name, and `-` isn't addressed.
6. "the usage line" is used without being defined.
7. Whether flags may follow files is unstated.
8. "A line means a newline character; a last line without one isn't counted": a definition and a consequence in one sentence.
9. "(C locale; no unicode spaces.)" reads like a requirement inside a note.
10. Word definition followed literally; it differs from GNU 9.x, which requires a printable character.
11. "a read error" isn't a named type like `BadRequest`.
12. No column separator given.
