# Ess

**Ess** is a pseudo-code language meant to be turned into real code by an LLM. It reads like notes, but every line says how sure it is, so the model knows what it must do, what it may choose, and what it has to decide and report.

```ess
ess 0.1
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
- [`examples/`](examples): `slugify.ess` (a function), `wc.ess` (a Go CLI), `shortener.ess` (a TypeScript web service).
- [`examples/lowered/`](examples/lowered): `slugify.ess` lowered to Python, with tests and the report, as a reference for what an interpreter should produce.

## Using it

1. Give an LLM [`INTERPRETER.md`](INTERPRETER.md) as its instructions.
2. Send it an `.ess` file.
3. Read the report first. Every **Decision** you disagree with becomes a `!` or an `eg` in the source; then lower again.

## Why it belongs here

Ess is the essentials format. **Lifting** code to the highest-altitude Ess that still pins its behavior is the *map* step of the reduction protocol; reducing the Ess and lowering it back is the *reduce* step. When lifting the lowered code gives back the same Ess, you have reached a fixed point.
