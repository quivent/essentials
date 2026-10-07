# Ess

**Ess** is a pseudo-code language meant to be turned into real code by an LLM. It reads like notes, but every line says how sure it is, so the model knows what it must do, what it may choose, and what it has to decide and report.

```ess
ess 0.2
target python 3.12
use stdlib only

term Slug = lowercase ascii words joined by "-"

fn slugify(title: text, max_len?: int = 60) -> Slug
  fold accents to plain ascii ~ via unicode normalization
  lowercase
  replace every run of non-alphanumerics with "-"
  trim "-" from both ends
  if longer than max_len: cut, then trim again ! never cut inside a word ? unless one word is too long
  fail ValueError "nothing to slugify" if the result is empty
  eg "Héllo, World!" -> "hello-world"
  eg "!!!" fails ValueError

invariant for any text t that slugifies: slugify(slugify(t)) == slugify(t)
```

## The idea in five markers

| | | |
|---|---|---|
| `!` | **must** | Exact requirement. Becomes a check or a test. |
| *(none)* | **step** | Do this; choose how. |
| `~` | **roughly** | A hint. Can be improved on, with a note saying so. |
| `?` | **open** | Decide (optionally from `a \| b`), then report the decision. |
| `#` | **note** | For humans. |

Add `term` for shared vocabulary, `shape` for data, `fn` for behavior, `on` for entry points, and `eg` / `test` / `invariant` lines that always become tests. Everything else is prose.

The interpreter always returns code, tests, and a short report of its **Decisions**, **Deviations** and **Conflicts**, so nothing it fills in goes unnoticed.

## Files

- [`SPEC.md`](SPEC.md): the language.
- [`INTERPRETER.md`](INTERPRETER.md): the system prompt that turns an LLM into an Ess interpreter (lower, lift, check).
- [`examples/`](examples): `slugify.ess` (a function), `wc.ess` (a Go CLI), `shortener.ess` (a TypeScript web service), plus source-only `orders.ess` (Rust state machine), `ratelimit.ess` (Go), `digest.ess` (scheduled job) and `csvstats.ess` (CLI pipeline).
- [`examples/lowered/`](examples/lowered): each example lowered to real code, with tests and a report. `wc` (Go) and `shortener` (TypeScript) were lowered blind, by a model given only `INTERPRETER.md` and the `.ess` file. `slugify.lifted.ess` is a blind lift of the Python back into Ess.
- [`tools/ess.py`](tools/ess.py): a command-line interpreter that runs `lower`, `lift` and `check` through the Claude API.
- [`site/index.html`](site/index.html): the Ess landing page, with live line-by-line lowering demos.
- [`site/examples.html`](site/examples.html): every example with its full lowered files. Rebuild it with `python3 ess/site/build_examples.py` after changing anything in `examples/`.
- [`FINDINGS.md`](FINDINGS.md): what the blind runs got right, where they had to guess, and what changed in the language as a result.

## Using it

```sh
pip install anthropic                       # and set ANTHROPIC_API_KEY, or `ant auth login`
python ess/tools/ess.py lower ess/examples/wc.ess -o out/wc
python ess/tools/ess.py check ess/examples/shortener.ess
python ess/tools/ess.py lift src/*.py -o lifted.ess
```

Or give any LLM [`INTERPRETER.md`](INTERPRETER.md) as its instructions and send it an `.ess` file.

Read the report first. Every **Decision** you disagree with, and every one you agree with but want to keep, becomes a `!` or an `eg` in the source; then lower again. Each round, the source gets more precise exactly where readers were diverging, and nowhere else.

## Why it belongs here

Ess is the essentials format. **Lifting** code to the highest-altitude Ess that still pins its behavior is the *map* step of the reduction protocol; reducing the Ess and lowering it back is the *reduce* step. When lifting the lowered code gives back the same Ess, you have reached a fixed point.
