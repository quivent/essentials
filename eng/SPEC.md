# Eng (v0.1)

Eng is plain English written so that a program can be built from it without guessing. It is the spoken cousin of [Ess](../ess/SPEC.md): Ess marks certainty with symbols (`!`, `~`, `?`); Eng marks it with the words people already use for it.

The goal is the shortest English that still has one reading, while leaving a small, named room for judgement. Every sentence should read naturally aloud.

---

## 1. Three rules

1. **One sentence, one rule.** If a sentence needs "and also", it is two sentences.
2. **The verb says how sure you are.** See §2.
3. **Reserved words mean one thing.** A small vocabulary (§3) always carries the same meaning, so ordinary words can stay ordinary.

Everything else is normal English. If two readers could build different programs from a sentence, the sentence is not finished.

---

## 2. Certainty is in the verb

| Write | Meaning | Ess |
|---|---|---|
| **must**, **never**, **always** | Hard rule. Satisfy exactly, and test it. | `!` |
| a plain command: *Lowercase it.* | Do this; choose how. | step |
| **should**, **ideally**, **about** | A hint. Do better if you can, and say so if behavior changes. | `~` |
| **choose**, **either … or …** | Not decided. Pick one, and report the pick. | `?` |
| *(parentheses)* | A note for people. Never a requirement. | `#` |

When sentences conflict, the stronger verb wins and the conflict is reported: *must* › *for example* › a command › *should*.

---

## 3. Reserved words

These always mean exactly this.

**Defining**
- **X means Y.** Defines X. From then on, X is exactly Y.
- **To *do something* to *an input*:** starts a procedure. The sentences after it, indented, are its steps, in order.
- **It** is the value being worked on: the procedure's input, or the result of the step before.
- **gives back** — the procedure's result.
- **refuse with *Error*** — fail with that error, in the target's normal way.

**Counting**
- **at most N** ≤ N · **at least N** ≥ N · **fewer than / more than N** strict · **exactly N**.
- **up to N** — at most N, counting from the first try.
- **between A and B** — inclusive at both ends.

**Time and order**
- **before / after** — strictly. **by** a time means at or before it.
- **each** — every item, one at a time, in order. **in order** — keeping the original order.
- **first / last** — by position, unless a sort was named.

**Logic**
- **if … otherwise …** · **unless** means *if not* · **only if** means *never unless*.
- **or** — one or both. **either … or …** — exactly one.
- **any** — at least one. **all**, **every** — each one, without exception. **nothing**, **empty** — none.

**Proof**
- **For example, A gives B.** · **For example, A is refused.** — each becomes a test.
- **For any …, …** — a property that holds for every input; becomes a property test.

---

## 4. Shape of a file

```eng
Write this in Python 3.12, using only the standard library.

A slug means …

To slugify a title:
  …steps…
  For example, "Héllo, World!" gives "hello-world".

For any title that can be slugified, slugifying the slug gives the same slug.
```

1. **The opening sentence** names the language and what may be used. *Using only the standard library* forbids third-party packages; *using X and Y* allows exactly those.
2. **Definitions** come before their first use.
3. **Procedures** start with *To …:*. Inputs with defaults read as *with a maximum length of 60 unless given*.
4. **Entry points** start with **When**: *When run as `wc [-l] [file…]`:* · *When someone sends GET /links/{code}:* · *Every day at 07:00:*.
5. **Examples and properties** sit inside the procedure they test, or at the end of the file.

Inline code in backticks is taken literally.

---

## 5. Writing short

The aim is fewest words with one reading. In practice:

| Long | Short |
|---|---|
| It is required that the result is not empty. | It must not be empty. |
| In the event that the file cannot be read, an error should be raised. | Refuse with ReadError if the file can't be read. |
| Retry the request 5 times. *(5 or 6 tries?)* | Try up to 5 times. |
| Expired links should not work. *(hint or rule?)* | Expired links must be refused. |
| Format the number nicely. | Show 2 decimal places. |

Cut a word whenever the sentence keeps one reading without it. Stop cutting when it would gain a second one.

---

## 6. What the interpreter returns

Exactly what an Ess interpreter returns (see [Ess §6](../ess/SPEC.md#6-the-interpretation-contract)): code, tests for every example and property, and a report of **Decisions** (each *choose*, and anything it had to invent), **Deviations** (each *should* it didn't follow), **Conflicts**, and **Coverage** (which test checks each *must*).

---

## 7. Open questions for v0.2

- Is *should* the right word for hints, given that RFC 2119 readers treat it as near-mandatory?
- Do procedures need inputs named in the heading (*To slugify a title*), or is *it* enough?
- How do we write data shapes (records with fields) in plain sentences without a table?
- Where does Eng need more words than Ess, and is that cost worth the readability?
