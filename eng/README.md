# Eng

**Eng** is plain English that compiles to code, deterministically: Python, JavaScript, C, Rust, Go, x86-64 assembly and WebAssembly bytecode. No model is involved: [`eng.js`](eng.js) translates by fixed rules, one clause at a time.

```
Take a vector, square each element, find the mean, and take the square root of that.
```
```python
def root_mean_squares(vector):
    squares = [x ** 2 for x in vector]
    mean = statistics.mean(squares)
    root = math.sqrt(mean)
    return root
```

The first clause names the inputs, each later clause is one operation on the running value ("it"), and the last value is returned. *Render an Apple native window* and *Reserve 4096 bytes of memory from the kernel* compile the same way, to AppKit and `mmap` calls.

## Files

- [`SPEC.md`](SPEC.md): how a sentence becomes code, the vocabulary, and the words given one fixed meaning.
- [`eng.js`](eng.js): the translator. It writes Python directly and records every step in a neutral form (map, filter, reduce, expression). Runs in the browser and in Node (`require("./eng.js").compile(sentence)`).
- [`targets.js`](targets.js): back ends that turn the neutral form into JavaScript, C, Rust, Go, x86-64 (assembly, plus its machine code from a built-in encoder) and WebAssembly (text, opcode bytes, and a runnable module). The assembly and WebAssembly fuse maps and filters into the loop of the reduction that reads them.
- [`verify_targets.js`](verify_targets.js): builds every generated program (gcc, GNU as, rustc, go, Node) and runs it on the corpus inputs.
- [`corpus.py`](corpus.py): 100 Python functions, each with a reference implementation, test inputs, and three English phrasings.
- [`verify.py`](verify.py): compiles every phrasing, runs it against the reference on the same inputs, and writes [`table.json`](table.json) and [`MAPPING.md`](MAPPING.md).
- [`heldout.json`](heldout.json): one new phrasing per function, written by someone who hadn't seen the rules.

## Where it stands

```sh
python3 eng/verify.py
```

- **300/300** corpus sentences compile to Python and match their reference.
- In other languages, every sentence that compiles also matches the reference: JavaScript 108, C 105, Rust 105, Go 105, x86-64 69, WebAssembly 69. Zero fail. The x86-64 machine code from the built-in encoder is byte-for-byte identical to the GNU assembler's output for all 69, and for 20 more sentences written to exercise every instruction form. The rest are honestly unavailable: text, files and system calls are Python-only so far, and the assembly targets can't yet store a whole list (sort, median, returning a list). The rules were written alongside these sentences, so this measures coverage, not generality.
- **14/100** held-out sentences work unchanged. The misses show what to build next: nested noun phrases (*the square root of the sum of its squares*), *return …* phrasing, self-reference (*multiply each one by itself*), and sentences that describe an algorithm rather than steps.

The interpreter and the full table are on the site, at `/eng`.
