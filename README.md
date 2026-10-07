# essentials

A protocol for **recursive source reduction**: taking a body of source code and refining it down, pass after pass, until what remains is its essentials.

## What this is

Code piles up. Each change adds a little more indirection, duplication, dead code and accidental structure. This project is about reversing that on purpose: reducing source code iteratively, with every pass leaving it smaller, clearer and better organized than the one before. The output of one pass is the input to the next.

The aim is not just fewer lines. It is source that is easier to:

- **Read and understand**: say what the code does, directly, with nothing extra around it.
- **Optimize**: once the noise is gone, hot paths and wasted work are easy to see.
- **Manage**: fewer moving parts, clearer ownership, cheaper to maintain.
- **Extend**: clean seams and obvious extension points, not tangled special cases.
- **Modularize**: real boundaries that follow what the code actually does.
- **Map**: a structure you can chart, navigate and reason about as a whole.

## The protocol

Reduction is recursive. Each pass:

1. **Map**: chart the current source: its modules, dependencies, data flow, entry points and dead regions.
2. **Identify**: find what isn't essential: duplication, dead code, needless abstraction, misplaced responsibility.
3. **Reduce**: remove, merge, inline or simplify while keeping behavior the same.
4. **Reorganize**: regroup what's left along clearer lines.
5. **Verify**: confirm behavior still matches, using tests, diffs and invariants.
6. **Recurse**: feed the result back in as the input to the next pass, until it reaches a fixed point or the gains run out.

## Scope

This repository will collect the pieces that make the protocol work in practice:

- **Procedures**: step-by-step reduction passes for specific goals (clarity, performance, modularity).
- **Routines**: repeatable, composable operations that a pass is built from.
- **Cartography**: techniques and tools for mapping a codebase before and after each pass.
- **Criteria**: how to decide what is essential, and when a reduction is finished.

## Ess

[`ess/`](ess) holds **Ess**, a pseudo-code language for LLMs to turn into real code. Every line is marked with how certain it is (`!` must, `~` roughly, `?` open), so the model knows what it can choose and what it must report. Lifting code into Ess is the *map* step of the protocol; lowering reduced Ess back into code is the *reduce* step.

## Status

Early. The rest will come on its own.
