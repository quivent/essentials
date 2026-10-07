# Eng

**Eng** is plain English that compiles to Python, deterministically. No model is involved: [`eng.js`](eng.js) translates by fixed rules, one clause at a time.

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
- [`eng.js`](eng.js): the translator. Runs in the browser and in Node (`require("./eng.js").compile(sentence)`).
- [`corpus.py`](corpus.py): 100 Python functions, each with a reference implementation, test inputs, and three English phrasings.
- [`verify.py`](verify.py): compiles every phrasing, runs it against the reference on the same inputs, and writes [`table.json`](table.json) and [`MAPPING.md`](MAPPING.md).
- [`heldout.json`](heldout.json): one new phrasing per function, written by someone who hadn't seen the rules.

## Where it stands

```sh
python3 eng/verify.py
```

- **300/300** corpus sentences compile and match their reference. The rules were written alongside these sentences, so this measures coverage, not generality.
- **14/100** held-out sentences work unchanged. The misses show what to build next: nested noun phrases (*the square root of the sum of its squares*), *return …* phrasing, self-reference (*multiply each one by itself*), and sentences that describe an algorithm rather than steps.

The interpreter and the full table are on the site, at `/eng`.
