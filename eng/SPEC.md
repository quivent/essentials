# Eng (v0.3)

Eng is plain English that compiles to code the same way every time: Python, JavaScript, C, Rust, Go, x86-64 assembly or WebAssembly. There is no model in the loop: [`eng.js`](eng.js) is a translator built from rules, and a sentence that no rule matches is an error that names the clause it couldn't read.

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

One clause, one line. The sentence above is root mean square because each clause does exactly what it says.

---

## 1. A sentence is a chain of clauses

Clauses are separated by commas, `then`, `;`, full stops, or `and` (an `and` splits wherever both sides read as clauses, so *"Take a list and a value and count…"* finds the right split on its own).

- **The first clause may name the inputs:** *Take a vector*, *Given two strings*, *Take a text and a path*. These become the function's parameters. A clause without inputs (*Reserve 4096 bytes from the kernel*) makes a function with none.
- **Every other clause is one operation on the running value**, which the sentence calls *it*, *that*, *them* or *the result*. Each operation's output becomes the new running value.
- **The last value is returned.** If the last clause has no value (writing a file, sleeping, opening a window), nothing is returned.

## 2. Inputs

| Say | Parameters |
|---|---|
| a vector · a list of numbers · some numbers | `vector` · `numbers` |
| a list · a list of words · a list of lists | `items` · `words` · `lists` |
| a number · a number n · n | `n` |
| a string · some text · a sentence · a phrase · a word | `text` · `sentence` · `phrase` · `word` |
| a dictionary · a mapping | `mapping` |
| a path · a file · a json file · a directory | `path` · `directory` |
| a temperature in celsius · a number of seconds · a command · a url | `celsius` · `seconds` · `command` · `url` |
| two numbers · two vectors · two points · two lists · two strings · two dictionaries | `a, b` · `u, v` · `p, q` · `xs, ys` · `first, second` |
| a list and a value · a text and a path · a list of keys and a list of values | as listed |

Two inputs travel together as a pair: *add them* gives `a + b`, *square each* squares both, *divide the first by the second* gives `a / b`.

## 3. Operations

Each operation is a short verb phrase. The words *the*, *a*, *its*, *their*, *it*, *them*, *that* and *all* are ignored, so *find the mean*, *find their mean* and *find mean* are the same clause.

**Each.** A clause containing *each* or *every* applies a one-value operation to every element: *square each element*, *take the first letter of every word*, *subtract the mean from each*. A one-value operation applied to a list without *each* (*square them*) also applies element by element.

**Measures as operands.** *subtract the mean from each*, *divide each by the range*, *divide by the count*: the measure is computed once from the current list, then used.

The full vocabulary lives in [`eng.js`](eng.js), grouped as:

| Group | Examples |
|---|---|
| one value | square · cube · take the square root · double · add 32 · multiply by 9 · round to 2 decimal places · clamp between 0 and 100 · convert to fahrenheit · check if it is prime · uppercase · capitalize · take the first letter · sort the letters · shift by 3 |
| reduce a list | sum · find the mean · median · mode · variance · standard deviation · largest · smallest · longest · product · range · count · position of the largest · check if all items are different |
| order and slice | sort · sort in descending order · reverse · take the first 3 · find the 3 largest · take the last one · rotate left by 2 |
| reshape | remove duplicates · flatten · split into chunks of 3 · pair them up · pair them up into a dictionary · combine them · running total · normalize · standardize |
| filter | keep the even ones · remove the odd ones · keep the numbers greater than 10 · keep words longer than 3 letters · keep the entries whose value is greater than 10 |
| two lists or vectors | multiply element by element · dot product · distance between them · items they have in common · items in the first that are not in the second |
| text | split into words · join with spaces · count the vowels · capitalize each word · replace 'cat' with 'dog' · check if it starts with 'http' · convert to snake case · truncate to 10 characters with an ellipsis · find all the numbers · hash with sha256 · encode in base64 · parse it as json |
| dictionaries | swap the keys and values · sort by value · merge them · get the keys · add up the values · group them by first letter |
| files | read the file · read the lines · count the lines · write the text to the path · append the line to the file · load the json · read the csv rows · list the files · check if it exists · get the size |
| system | reserve 4096 bytes from the kernel · render an Apple native window · run the command and return its output · get the environment variable 'HOME' · get the current time · wait that long · count the cpu cores · fetch the url · roll a six-sided die |

Quoted text (`'cat'`, `"HOME"`) is taken literally.

## 3a. Defining new words

A sentence of the form *To \<verb\> a \<noun\>: \<steps\>.* defines a new verb instead of running anything:

```
To normalize a vector: subtract the minimum from each, and divide each by the range.
Take a vector, normalize it, and find the mean.
```

*normalize it* expands the definition's steps in place, so a defined word works in every target language. *normalize each* applies it to every element; that works when the definition's steps all act on one value. Definitions can use other definitions, and a defined word takes precedence over a built-in one with the same name.

## 4. What a word means is fixed

Precision comes from each phrase having one meaning, chosen once:

- *mean*, *average*: the arithmetic mean. *variance*, *standard deviation*: population, not sample.
- *length* of a vector: the number of elements. Its geometric length is its *magnitude* or *euclidean norm*.
- *two lists* subtracted: set difference is *the items in the first that are not in the second*; *subtract them* is element by element, for vectors and points.
- *combine*: concatenate two lists; merge two dictionaries, the second winning.
- *intersection*, *items in common*: items of the first list that also appear in the second, in the first's order.
- *each letter*: letters only. *each character*: every character.
- *sort*: ascending unless the clause says otherwise.

When a phrase could mean two things, it gets one meaning here, and the other meaning gets its own phrase.

## 5. Other languages

While writing Python, the translator also records each step in a neutral form: inputs (numbers or lists of numbers), *let* (an expression), *map*, *filter*, *zip*, *reduce* (sum, mean, variance, …) and list operations (sort, take, rotate, …). [`targets.js`](targets.js) turns that form into each language:

- **JavaScript, C, Rust, Go:** one statement per step, with small helpers (`eng_sum`, `median_of`, …) where the language has no built-in.
- **x86-64 and WebAssembly:** a shared stack machine. Maps and filters aren't stored; they are fused into the loop of the reduction that reads them, so *square each element and find the mean* is one pass over memory. WebAssembly is shown with each instruction's opcode bytes and runs in the browser. x86-64 is shown with its machine code, produced by an encoder in `targets.js` and checked byte-for-byte against the GNU assembler.

A sentence that leaves the numeric core (text, files, system calls) compiles to Python only, and the page says which clause caused it.

## 6. Verification

[`corpus.py`](corpus.py) holds 100 Python functions, each written three ways in English with a reference implementation and test inputs. [`verify.py`](verify.py) compiles every sentence, runs the generated code on the same inputs as the reference, and compares results and any files written. It writes [`table.json`](table.json) and [`MAPPING.md`](MAPPING.md).

```sh
python3 eng/verify.py
```

The verifier also builds the generated code in every other language (gcc, the GNU assembler, rustc, go, Node) and runs it on the same inputs.

The corpus measures how well the vocabulary matches sentences it was built from. [`heldout.json`](heldout.json) is the honest measure: one new sentence per function, written without seeing the rules.
