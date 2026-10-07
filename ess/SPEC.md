# Ess language specification (v0.2)

Ess is a pseudo-code language written for two readers at once: a person, who should be able to read it like notes, and an LLM, which should be able to turn it into working code in a real language without guessing what was meant.

Ordinary pseudo-code fails the second reader in one specific way: it never says **how sure it is**. "Sort the users" might mean "any order is fine as long as it's stable", "exactly by `created_at` descending", or "I haven't thought about it". An interpreter has to guess, and guesses drift.

Ess fixes that with one idea: **every line carries a certainty**. A small set of markers says whether a line is a hard requirement, a normal instruction, a loose suggestion, or an open question. Everything else is plain prose with indentation.

---

## 1. Design principles

1. **Prose first.** A line of Ess is a sentence about what the code does. Keywords exist only where structure helps the reader.
2. **Certainty is explicit.** Markers (`!`, `~`, `?`) say how much freedom the interpreter has. Unmarked lines sit in the middle.
3. **Examples are tests.** Every `eg` line becomes an executable check in the target code.
4. **Any altitude is valid.** One line can stand for a whole function; twenty lines can pin down every step. More detail means less freedom, never a different language.
5. **Decisions are reported.** When the interpreter fills a gap, it must say what it chose. Nothing is decided silently.
6. **Names are kept.** Identifiers written in Ess survive into the generated code, adapted only to the target's case conventions.

---

## 2. File layout

An Ess file (`.ess`) is a header followed by declarations. Indentation (two spaces recommended) defines blocks. Blank lines are ignored.

```ess
ess 0.2
target python 3.12
use stdlib only
style small pure functions, type hints, no classes unless a shape needs behavior

# declarations follow
```

### 2.1 Header

| Line | Meaning |
|---|---|
| `ess <version>` | Required first line. Pins the spec version. |
| `target <language> [version] [· runtime] [· framework]` | What to generate. The version is the *minimum* language version the code may assume. A framework implies its own runtime adapter (`hono` on `node` brings `@hono/node-server`). May be repeated inside a `module` to override. If omitted, the interpreter states its choice as a decision. |
| `use <dependency>[, …]` | Allowed runtime dependencies. `use stdlib only` forbids third-party packages. A dependency named as an option of a `?` is also allowed if that option is chosen. Dev tooling (compilers, test runners, type packages) is not restricted, but the interpreter lists what it added. |
| `style <prose>` | Global coding preferences. Treated as `~`: followed unless it conflicts with something stronger, and reported under *Deviations* when not followed. |

---

## 3. Certainty markers

These are the core of the language. A marker goes at the start of a line, after indentation.

| Marker | Name | The interpreter must… |
|---|---|---|
| `!` | **must** | Satisfy it exactly. Where it can be checked at runtime or in a test, generate that check. Never trade it away for anything else. |
| *(none)* | **step** | Implement what the line says. It may choose the mechanism (loop vs. comprehension, library call vs. hand-written) as long as the described behavior holds. |
| `~` | **roughly** | Treat it as a hint. It may substitute something better and must note the substitution if behavior differs. |
| `?` | **open** | Make a choice, implement it, and list it under *Decisions* in its report. A `?` may offer options: `? store in sqlite | postgres`. |
| `#` | **note** | A comment for humans. Not generated as code. May be carried over as a code comment if it explains *why*. |

Markers can also appear mid-line. **A marker governs the text after it, up to the next marker or `#`.** Text before the first marker on a line is a plain step.

```ess
retry the request ~ 3 times with backoff     # step "retry the request", hint "3 times with backoff"
call the API ! timeout after 5s              # step, plus the hard requirement "timeout after 5s"
cache the result ? in memory | on disk       # step, plus an open choice between two options
```

The same rule applies everywhere a marker can appear: in a `term` (the text before the first marker is the definition), after a field's type (`email: text ! unique`), and after a parameter's type (`ttl_seconds?: int ! > 0`).

`#` notes never carry requirements. They are context: they may explain why, or give an example of what a nearby line means, but an interpreter is free to ignore them. If something must hold, write it as a step or a `!`. (*Check* mode flags notes that read like requirements.)

### Words that commonly fork

Some phrasings reliably split readers. Prefer the unambiguous form:

| Instead of | Write |
|---|---|
| retry 5 times | try up to 5 times *(attempts, including the first)* |
| before / after a time | strictly before, or at or before, or an `eg` at the boundary |
| right-aligned | right-aligned to *what*: a fixed width, or the widest value |
| whitespace, letters, words | a `term` that lists them |
| a `duration` crossing a boundary (JSON, CLI, env) | the unit in the name: `ttl_seconds` |

### 3.1 Precedence

When lines conflict, the higher one wins and the interpreter reports the conflict:

```
!  >  eg  >  step  >  ~  >  style
```

A `?` never conflicts with anything; it is resolved in whatever way satisfies everything above it.

---

## 4. Declarations

### 4.1 `term`: shared vocabulary

A `term` gives a precise meaning to a word, so that every later use of it means the same thing. Terms are how Ess stays short without staying vague.

```ess
term Slug = lowercase ascii words joined by "-", matching [a-z0-9]+(-[a-z0-9]+)*
term active user = a user whose last_seen is within 30 days
```

A term may become a type, a predicate function, a constant, or nothing at all (if it is only used in prose). The interpreter decides; the meaning must be preserved wherever the word is used as a type or as a noun in prose. An identifier that happens to share the word (a field or parameter called `code`) is just a name; give it the term as its type to connect them: `code: code`.

Markers inside a term follow §3: the definition comes first, then constraints and hints.

```ess
term code = 7 characters from [A-Za-z0-9] ! unguessable ~ use a crypto random source
```

### 4.2 `shape`: data

```ess
shape User
  id: id                       # interpreter picks the id type for the target
  email: text ! unique, valid email
  name: text
  age?: int ~ 0..150           # trailing ? on the name = optional field
  roles: list of Role = []     # default value
  created: time = now
```

Field syntax: `name[?]: type [= default] [! constraint] [~ hint] [# note]`.

Built-in type words are deliberately loose and map to target idioms:

| Ess | Meaning |
|---|---|
| `text` | string |
| `int`, `num` | integer, any number |
| `bool` | boolean |
| `time`, `duration` | timestamp, time span |
| `bytes` | binary data |
| `reader`, `writer` | a byte stream to read from or write to |
| `id` | opaque identifier |
| `list of T`, `set of T`, `map of K to V` | collections |
| `T or U` | union |
| `maybe T` | optional value |
| `one of a | b | c` | enum |

Any other word is a reference to a `shape`, `term`, or a type the target already has. A word that is none of these maps to the closest idiomatic type, reported as a decision.

Times and durations map to the target's native types. Where they cross a boundary (JSON, CLI flags, files), say the format or unit: `created: time # ISO 8601 in JSON` is only context; `! created is ISO 8601 in JSON` is a rule.

### 4.3 `fn`: behavior

```ess
fn name(param: type, other?: type = default) -> return type
  body lines…
```

The signature may be as loose as `fn dedupe(xs)`. Missing types are inferred from use and examples.

A function whose body contains `fail` can fail, and its signature becomes fallible in the target's idiom (an exception, an `error` return, a `Result`). That is not an added feature, even though the Ess signature doesn't spell it out.

Inside a body, lines are steps. A few keywords give structure where prose would be ambiguous:

| Keyword | Use |
|---|---|
| `let x = …` | Name an intermediate value. |
| `each x in xs` | Iterate. Body indented. |
| `if … / else if … / else` | Branch. |
| `when x is … ` | Match on a value or shape. Each case is an indented `is <pattern>` line. |
| `give …` | Return a value. (`return` is accepted too.) |
| `fail <Error> "message" if …` | Raise or return an error, in the target's idiom. |
| `try … / recover <Error> …` | Handle errors. |
| `a |> b |> c` | Pipeline: output of each step feeds the next. |
| `` `literal` `` | Target-language code, emitted verbatim. An escape hatch. |
| `...` | "The obvious rest." Interpreter completes by convention and reports what it wrote if more than trivial. |

Everything else is prose. `lowercase it`, `drop empty lines`, `sum the prices` are all valid steps.

### 4.4 `eg`: examples

```ess
eg slugify("Héllo, World!") -> "hello-world"
eg slugify("") fails ValueError
eg dedupe([3, 1, 3, 2, 1]) -> [3, 1, 2]
```

Arguments are written like a call: `eg (12, base=16) -> "c"`. Simple expressions are allowed on either side (`"a" * 70`, `[1, 2] + [3]`); write them the way most languages would, and the interpreter translates.

Inside a `fn` block, the function name may be left out:

```ess
fn slugify(title: text) -> Slug
  eg "Héllo, World!" -> "hello-world"
```

Every `eg` must appear in the generated tests. An `eg` outranks plain steps: if the steps and an example disagree, the example is right and the conflict is reported.

### 4.5 `module`: grouping

```ess
module storage
  target python 3.12 · sqlite3
  # declarations…
```

A module becomes whatever the target uses for grouping (a file, a package, a namespace). Modules may override `target`, `use` and `style`.

Observable behavior the source doesn't mention (unlisted routes, error message wording, output padding, exit codes for bad usage) follows the target's or framework's conventions. Whatever the interpreter had to invent there is listed under *Decisions*.

### 4.6 `on`: events and entry points

```ess
on start                         # program entry point
on http GET /links/{code}        # route handler
on cli `wc [--lines] <file>…`    # command-line interface
on every 5 minutes               # scheduled job
on message from queue "orders"   # consumer
```

The body is an ordinary `fn` body. Parameters named in the trigger (`code`, `file`) are in scope.

### 4.7 `test`: extra checks

For checks that are more than one input and one output:

```ess
test link expiry
  create a link with ttl 1s
  wait 1.1s ~ use a fake clock if the target has one
  ! resolving it now fails NotFound
```

Inside a `test`, plain steps are setup and actions, `!` lines are the assertions, and `~` lines are hints about test mechanics (fake clocks, fixtures). A `test` with no `!` line is a smoke test: it passes if nothing fails.

### 4.8 `invariant`: properties

Statements that must hold for all inputs. An `invariant` may sit at top level or inside the `fn` it is about. The interpreter turns them into property-based tests when the target has a library for that (and `use` allows it), and into a handful of example cases otherwise.

```ess
invariant for any text t: slugify(slugify(t)) == slugify(t)
invariant for any list xs: len(dedupe(xs)) <= len(xs)
```

---

## 5. Altitude

The same function can be written at any level of detail. All of these are valid Ess, and all describe the same thing with less and less freedom:

```ess
fn dedupe(xs) # keep first occurrence of each item, preserve order
```

```ess
fn dedupe(xs: list of T) -> list of T
  ! preserves order of first occurrence
  eg [3, 1, 3, 2, 1] -> [3, 1, 2]
```

```ess
fn dedupe(xs: list of T) -> list of T
  ! preserves order of first occurrence
  ! O(n) ~ assuming T is hashable
  let seen = empty set
  each x in xs
    if x not in seen: keep x, add x to seen
  give the kept items
  eg [3, 1, 3, 2, 1] -> [3, 1, 2]
  eg [] -> []
```

Write at the highest altitude that still pins down what matters. Drop down only where the interpreter would otherwise get it wrong.

---

## 6. The interpretation contract

An interpreter (usually an LLM given [`INTERPRETER.md`](INTERPRETER.md) as its instructions) turns Ess into target code. Given an Ess source, it must produce:

1. **Code** in the target language, using only allowed dependencies.
2. **Tests** covering every `eg`, `test` and `invariant`.
3. **A report** with four sections:
   - **Decisions**: every `?` it resolved, every `...` it expanded non-trivially, every unmentioned observable behavior it had to invent (§4.5), and any defaults it chose (target, id type, error style, dev tooling).
   - **Deviations**: every `~` or `style` preference it did not follow literally, with the reason.
   - **Conflicts**: any lines that contradicted each other, and which one won under §3.1.
   - **Coverage**: which test checks each `!`, `eg`, `test` and `invariant`. A `!` that no test can check meaningfully (a memory bound, an atomicity guarantee in a single-threaded runtime) says instead how the code satisfies it.

When the interpreter replies in text, each file is a line holding its path in backticks, followed by a fenced code block (the format [`tools/ess.py`](tools/ess.py) extracts). When it can write files itself, it writes them, puts the report in `REPORT.md`, and lists the paths.

It must not:

- add features, parameters, or endpoints that the source does not ask for;
- rename declared identifiers (beyond case conventions: `last_seen` → `lastSeen` in JavaScript is fine);
- silently drop a `!` or an `eg`. If one is impossible to satisfy, it says so under *Conflicts* and stops rather than guessing.

### 6.1 Lifting

The reverse direction is also defined. **Lifting** turns existing code into Ess: the interpreter reads code and writes the highest-altitude Ess that still determines its observable behavior, marking with `!` whatever the existing tests or callers rely on, and with `?` whatever looks accidental. A lifted file is a complete Ess file, header included. Error names that callers or tests depend on are kept as the target names them (`ValueError`), since renaming them would change behavior. Lifting is the *map* step of the reduction protocol; lowering the lifted (and reduced) Ess back to code is the *reduce* step.

---

## 7. Grammar sketch

Ess is meant to be read by a model, not parsed by a strict parser, so the grammar is a guide rather than a gate. Anything a reasonable reader understands is accepted.

```
file        := header decl*
header      := "ess" VERSION NL (target | use | style)*
target      := "target" WORDS NL
use         := "use" WORDS NL
style       := "style" PROSE NL
decl        := term | shape | fn | module | on | test | invariant | eg | note
term        := "term" NAME "=" PROSE NL
shape       := "shape" NAME NL INDENT field+ DEDENT
field       := NAME "?"? ":" TYPE ("=" EXPR)? (marker CLAUSE)* note? NL
fn          := "fn" NAME "(" params? ")" ("->" TYPE)? note? NL (INDENT line+ DEDENT)?
on          := "on" TRIGGER NL INDENT line+ DEDENT
module      := "module" NAME NL INDENT (target | use | style | decl)+ DEDENT
test        := "test" PROSE NL INDENT line+ DEDENT
invariant   := "invariant" PROSE NL
eg          := "eg" CALL? INPUT ("->" OUTPUT | "fails" ERROR) NL
line        := marker? (keyword_line | PROSE) (marker CLAUSE)* note? NL (INDENT line+ DEDENT)?
               # each marker governs the CLAUSE after it, up to the next marker or note
marker      := "!" | "~" | "?"
note        := "#" PROSE
```

---

## 8. Quick reference

```ess
ess 0.2
target <lang>                 use <deps>              style <prefs>
term Word = meaning           shape Name  field: type = default
fn name(a: T) -> U            on <trigger>            module name
test <name>                   invariant <property>    eg input -> output

!  must        (none) step    ~  roughly    ?  open (a | b)    #  note
let  each  if/else  when/is  give  fail … if  try/recover  |>  `literal`  ...
```
