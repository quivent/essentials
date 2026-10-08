// Eng: plain English sentences that compile to Python, deterministically.
//
// A sentence is a chain of clauses. The first clause may name the inputs ("Take a vector");
// every later clause is one operation applied to the running value ("it"). Each clause matches
// exactly one rule below and becomes one or a few lines of Python. Nothing is guessed: a clause
// that matches no rule is an error that names the clause.
(function (root) {
  "use strict";

  // ---------- small helpers ----------
  const NUMBER_WORDS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, zero: 0, hundred: 100 };
  const NUM = "(-?\\d+(?:\\.\\d+)?)";
  const isList = t => t === "list" || t === "strs" || t === "lists" || t === "pairs" || t === "rows";

  class EngError extends Error {}

  // ---------- the neutral form (IR) ----------
  // Steps work on named values. Expressions are small trees over x (the element), y (a paired
  // element), constants, named values, operators and a few functions. Every back end reads this.
  const X = { k: "x" }, Y = { k: "y" };
  const C = v => ({ k: "c", v: +v });
  const V = n => ({ k: "v", n });
  const B = (o, a, b) => ({ k: "b", o, a, b });
  const CALL = (fn, ...args) => ({ k: "f", fn, args });
  const NEG = a => ({ k: "u", o: "neg", a });
  const O = s => (/^-?\d+(\.\d+)?$/.test(String(s)) ? C(s) : V(s));

  // ---------- inputs ----------
  // noun phrase -> [name, type]; "two X" gives a pair of names
  const NOUNS = [
    [/^(?:list|array|sequence) of lists$|^nested list$/, ["lists", "lists"]],
    [/^list of keys$/, ["keys", "list"]],
    [/^list of values$/, ["values", "list"]],
    [/^(?:list|array) of (?:numbers|integers|floats|values)$|^numbers$/, ["numbers", "list"]],
    [/^(?:list|array) of (?:words|strings)$|^words$/, ["words", "strs"]],
    [/^vector$/, ["vector", "list"]],
    [/^(?:list|array|sequence)$/, ["items", "list"]],
    [/^(?:value|item|element)$/, ["value", "any"]],
    [/^(?:number|integer)(?: n)?$|^n$/, ["n", "num"]],
    [/^(?:temperature in celsius|celsius temperature|degrees celsius)$/, ["celsius", "num"]],
    [/^(?:temperature in fahrenheit|fahrenheit temperature|degrees fahrenheit)$/, ["fahrenheit", "num"]],
    [/^(?:number of seconds|seconds|duration in seconds|duration)$/, ["seconds", "num"]],
    [/^(?:shell command|command)$/, ["command", "str"]],
    [/^(?:url|web address|address)$/, ["url", "str"]],
    [/^(?:camel ?case string|camel ?case name)$/, ["name", "str"]],
    [/^line(?: of text)?$/, ["line", "str"]],
    [/^(?:string|text|piece of text)$/, ["text", "str"]],
    [/^(?:sentence|phrase|title|word|name)$/, null], // named after themselves
    [/^(?:dictionary|dict|mapping|map)$/, ["mapping", "dict"]],
    [/^data$/, ["data", "any"]],
    [/^(?:directory|folder|directory path)$/, ["directory", "path"]],
    [/^(?:path|file path|file|filename|json file|csv file|text file)$/, ["path", "path"]],
  ];
  const PAIRS = [
    [/^(?:vectors)$/, [["u", "list"], ["v", "list"]]],
    [/^(?:points)$/, [["p", "list"], ["q", "list"]]],
    [/^(?:lists|arrays)$/, [["xs", "list"], ["ys", "list"]]],
    [/^(?:numbers|integers|sides)$/, [["a", "num"], ["b", "num"]]],
    [/^(?:strings|words|texts)$/, [["first", "str"], ["second", "str"]]],
    [/^(?:dictionaries|dicts|mappings)$/, [["first", "dict"], ["second", "dict"]]],
  ];
  function parseNoun(phrase) {
    let p = phrase.trim().replace(/^(?:an?|some|the|one)\s+/i, "").toLowerCase();
    const two = p.match(/^(?:two|2)\s+(.+)$/);
    if (two) {
      const hit = PAIRS.find(([re]) => re.test(two[1]));
      return hit ? hit[1].map(([n, t]) => ({ name: n, type: t })) : null;
    }
    const named = p.match(/^(.+?)\s+(?:called|named)\s+([a-z_]\w*)$/);
    if (named) { const base = parseNoun(named[1]); return base && base.length === 1 ? [{ ...base[0], name: named[2] }] : null; }
    for (const [re, v] of NOUNS) {
      if (re.test(p)) return [v ? { name: v[0], type: v[1] } : { name: p, type: "str" }];
    }
    return null;
  }
  function parseInputs(clause) {
    const m = clause.match(/^(?:take|given|start with|accept|receive|for|with|using)\s+(.+)$/i);
    if (!m) return null;
    const parts = m[1].split(/\s*,\s*|\s+and\s+/);
    const params = [];
    for (const part of parts) {
      const got = parseNoun(part);
      if (!got) return null;
      params.push(...got);
    }
    // keep names unique
    const seen = {};
    for (const p of params) { if (seen[p.name]) p.name += "_" + (++seen[p.name]); else seen[p.name] = 1; }
    return params;
  }

  // ---------- normalizing a clause ----------
  function normalize(clause) {
    let c = " " + clause.trim().replace(/[.!]+$/, "").toLowerCase() + " ";
    c = c.replace(/\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|zero|hundred)\b/gi, w => String(NUMBER_WORDS[w.toLowerCase()]));
    c = c.replace(/’/g, "'");
    // filler and references to the running value
    c = c.replace(/\s(?:the|a|an|its|their|all|then|finally|also|just|that|which|they|it|them|this|these|those|result|results|again)(?=\s)/gi, " ");
    c = c.replace(/^\s*(?:and|so)\s+/i, " ");
    c = c.replace(/,/g, " ").replace(/\s+/g, " ").trim();
    // trailing prepositions left behind by removed references
    c = c.replace(/\s(?:of|in|from|to|on|for|with|by|at)$/i, "");
    return c;
  }

  // ---------- code generation state ----------
  class Fn {
    constructor() { this.params = []; this.lines = []; this.imports = new Set(); this.used = new Set(); this.cur = null; this.labels = []; this.collection = null; this.ir = []; this.irBroken = null; }
    fresh(base) {
      let name = base.replace(/[^a-z0-9_]/gi, "_").replace(/^(\d)/, "_$1").toLowerCase() || "value";
      if (["sum", "max", "min", "len", "list", "dict", "set", "str", "int", "float", "round", "sorted", "map", "filter", "id", "type", "range", "input", "abs", "all", "any", "next", "iter", "zip", "hash", "open", "print", "format", "bytes", "object", "pow", "vars", "dir", "help", "time", "json", "csv", "os", "io", "re", "math", "random", "uuid", "mmap", "base64", "hashlib", "statistics", "itertools", "subprocess", "urllib", "datetime", "lambda", "is", "in", "and", "or", "not", "if", "else", "for", "while", "return", "def", "class", "import", "from", "as", "with", "pass", "global", "yield", "try", "except", "finally", "raise", "del", "assert", "break", "continue", "true", "false", "none"].includes(name)) name += "_";
      let n = name, i = 2;
      while (this.used.has(n) || this.params.some(p => p.name === n)) n = name + "_" + i++;
      this.used.add(n);
      return n;
    }
    emit(label, expr, type) {
      const v = this.fresh(label);
      this.lines.push(`${v} = ${expr}`);
      this.labels.push(label);
      this.cur = { v, t: type };
      if (isList(type)) this.collection = v;
      return this.cur;
    }
    stmt(...lines) { this.lines.push(...lines); }
    need(...mods) { mods.forEach(m => this.imports.add(m)); }
  }

  // the running value as an expression; a pair of inputs is a tuple
  const cur = f => { if (!f.cur) throw new EngError("there is no value yet"); return f.cur; };
  const pair = f => (f.cur && f.cur.pair ? f.cur.pair : null);
  const src = f => { const c = cur(f); return c.pair ? "(" + c.pair.map(p => p.v).join(", ") + ")" : c.v; };

  // ---------- operands: "by 2", "by the range", "from the mean" ----------
  function operand(f, word) {
    word = word.trim().toLowerCase();
    if (/^-?\d+(\.\d+)?$/.test(word)) return word;
    const c = cur(f), s = src(f);
    const stats = {
      "mean": ["mean", () => { f.need("statistics"); return `statistics.mean(${s})`; }],
      "average": ["mean", () => { f.need("statistics"); return `statistics.mean(${s})`; }],
      "minimum": ["minimum", () => `min(${s})`], "smallest": ["minimum", () => `min(${s})`],
      "maximum": ["maximum", () => `max(${s})`], "largest": ["maximum", () => `max(${s})`],
      "range": ["spread", () => `max(${s}) - min(${s})`],
      "standard deviation": ["deviation", () => { f.need("statistics"); return `statistics.pstdev(${s})`; }],
      "count": ["count", () => `len(${f.collection || s})`], "length": ["count", () => `len(${f.collection || s})`],
      "number of items": ["count", () => `len(${f.collection || s})`],
    };
    if (stats[word] && (c.pair || isList(c.t) || f.collection)) {
      const [label, make] = stats[word];
      const v = f.fresh(label);
      f.stmt(`${v} = ${make()}`);
      const fn = { mean: "mean", minimum: "min", maximum: "max", spread: "range", deviation: "std", count: "count" }[label];
      if (c.pair) f.irBroken = f.irBroken || "a measure of a pair";
      else f.ir.push({ op: "reduce", fn, src: label === "count" ? (f.collection || c.v) : c.v, out: v });
      return v;
    }
    const p = f.params.find(p => p.name === word);
    if (p) return p.name;
    throw new EngError(`"${word}" is not a number or something I can measure`);
  }

  // ---------- scalar operations: work on one value, or on each value of a list ----------
  // each returns [label, (x) => python expression, result type]
  const SCALAR = [
    [/^square$|^raise to power of 2$/, () => ["squares", x => `${x} ** 2`, "num", e => B("*", e, e)]],
    [/^multiply by itself$/, () => ["squares", x => `${x} * ${x}`, "num", e => B("*", e, e)]],
    [/^cube$/, () => ["cubes", x => `${x} ** 3`, "num", e => B("*", B("*", e, e), e)]],
    [/^(?:take |find |compute |get )?(?:square )?root$/, (m, f) => (f.need("math"), ["root", x => `math.sqrt(${x})`, "num", e => CALL("sqrt", e)])],
    [/^(?:take |find |get )?absolute value$/, () => ["magnitude", x => `abs(${x})`, "num", e => CALL("abs", e)]],
    [/^double$/, () => ["doubled", x => `${x} * 2`, "num", e => B("*", e, C(2))]],
    [/^halve$/, () => ["halved", x => `${x} / 2`, "num", e => B("/", e, C(2))]],
    [/^negate$/, () => ["negated", x => `-${x}`, "num", e => NEG(e)]],
    [new RegExp(`^(?:add|plus) ${NUM}$`), m => ["plus", x => `${x} + ${m[1]}`, "num", e => B("+", e, C(m[1]))]],
    [/^subtract (.+?)$/, (m, f) => { const o = operand(f, m[1]); return ["difference", x => `${x} - ${o}`, "num", e => B("-", e, O(o))]; }],
    [/^multiply by (.+)$/, (m, f) => { const o = operand(f, m[1]); return ["product", x => `${x} * ${o}`, "num", e => B("*", e, O(o))]; }],
    [/^divide by (.+)$/, (m, f) => { const o = operand(f, m[1]); return ["ratio", x => `${x} / ${o}`, "num", e => B("/", e, O(o))]; }],
    [new RegExp(`^round(?: to ${NUM} (?:decimal places|decimals|places|digits))?$`), m => ["rounded", x => m[1] ? `round(${x}, ${m[1]})` : `round(${x})`, "num"]],
    [/^(?:convert|turn|change) (?:in)?to fahrenheit$/, () => ["fahrenheit", x => `${x} * 9 / 5 + 32`, "num", e => B("+", B("/", B("*", e, C(9)), C(5)), C(32))]],
    [/^(?:convert|turn|change) (?:in)?to celsius$/, () => ["celsius", x => `(${x} - 32) * 5 / 9`, "num", e => B("/", B("*", B("-", e, C(32)), C(5)), C(9))]],
    [new RegExp(`^(?:clamp|keep|limit)(?: to range)? (?:between )?${NUM} (?:and|to) ${NUM}$`), m => ["clamped", x => `max(${m[1]}, min(${x}, ${m[2]}))`, "num", e => CALL("max", C(m[1]), CALL("min", e, C(m[2])))]],
    [/^(?:check if |test if |test whether |check whether |decide if |decide whether |see if )?(?:is )?even$|^(?:check if |test whether )?(?:is )?divisible by 2$/, () => ["even", x => `${x} % 2 == 0`, "bool", e => B("==", B("%", e, C(2)), C(0))]],
    [/^(?:check if |test if |test whether |check whether |decide whether |decide if )?(?:is )?(?:prime|prime number)$/, (m, f) => (f.need("math"), ["prime", x => `${x} > 1 and all(${x} % d for d in range(2, math.isqrt(${x}) + 1))`, "bool", e => CALL("isprime", e)])],
    [/^(?:find|get|work out|compute) sign$/, () => ["sign", x => `(${x} > 0) - (${x} < 0)`, "num", e => CALL("sign", e)]],
    [/^(?:find |get |compute |take )?(?:\w+ )?factorial$/, (m, f) => (f.need("math"), ["factorial", x => `math.factorial(${x})`, "num", e => CALL("factorial", e)])],
    [/^(?:convert to |make )?(?:uppercase|upper case|capitals|capital letters)$|^uppercase$/, () => ["upper", x => `${x}.upper()`, "str"]],
    [/^(?:convert to |make )?(?:lowercase|lower case)$|^lowercase$/, () => ["lower", x => `${x}.lower()`, "str"]],
    [/^capitalize$/, () => ["capitalized", x => `${x}.capitalize()`, "str"]],
    [/^(?:take |get )?first letter$/, () => ["initial", x => `${x}[0]`, "str"]],
    [/^(?:take |get )?last letter$/, () => ["final", x => `${x}[-1]`, "str"]],
    [/^sort letters$/, () => ["letters", x => `"".join(sorted(${x}))`, "str"]],
    [/^(?:strip|trim)$/, () => ["stripped", x => `${x}.strip()`, "str"]],
    [new RegExp(`^(?:shift|rotate)(?: forward)? by ${NUM}$`), m => ["shifted", x => `(chr((ord(${x}) - 97 + ${m[1]}) % 26 + 97) if ${x}.islower() else chr((ord(${x}) - 65 + ${m[1]}) % 26 + 65) if ${x}.isupper() else ${x})`, "str"]],
    [/^(?:convert to |turn into )?(?:int|integer)$/, () => ["whole", x => `int(${x})`, "num"]],
    [/^(?:find |get |take )?length$/, () => ["length", x => `len(${x})`, "num"]],
  ];
  function scalar(f, core) {
    for (const [re, make] of SCALAR) {
      const m = core.match(re);
      if (m) return make(m, f);
    }
    return null;
  }


  // ---------- the neutral form of each whole-value rule, keyed by the start of its pattern ----------
  const nums = v => v && v.pair && v.pair.every(x => x.t === "num");
  const vecs = v => v && v.pair && v.pair.every(x => x.t === "list");
  const vec = v => v && !v.pair && v.t === "list";
  const red = fn => (m, f, b, a) => (vec(b) ? [{ op: "reduce", fn, src: b.v, out: a.v }] : null);
  const vop = (fn, k) => (m, f, b, a) => (vec(b) ? [{ op: "vec", fn, k: k ? +k(m) : undefined, src: b.v, out: a.v }] : null);
  const two = make => (m, f, b, a) => (nums(b) ? [{ op: "let", out: a.v, e: make(V(b.pair[0].v), V(b.pair[1].v)) }] : null);
  const IR_RULES = [
    ["^(?:sum|add up|add|add together|total", (m, f, b, a) => nums(b) ? [{ op: "let", out: a.v, e: b.pair.map(x => V(x.v)).reduce((p, q) => B("+", p, q)) }] : red("sum")(m, f, b, a)],
    ["^(?:add up|sum) squares", (m, f, b, a) => vec(b) ? [{ op: "map", src: b.v, out: a.v + "_squares", e: B("*", X, X) }, { op: "reduce", fn: "sum", src: a.v + "_squares", out: a.v }] : null],
    ["^(?:find |take |compute |get |calculate )?(?:mean", (m, f, b, a) => nums(b) ? [{ op: "let", out: a.v, e: B("/", B("+", V(b.pair[0].v), V(b.pair[1].v)), C(2)) }] : red("mean")(m, f, b, a)],
    ["^(?:find |get |compute )?(?:median", red("median")],
    ["^(?:find |get |compute )?(?:population )?variance", red("var")],
    ["^(?:find |get |compute )?standard deviation", red("std")],
    ["^(?:find |get )?(?:maximum|largest", (m, f, b, a) => nums(b) ? [{ op: "let", out: a.v, e: CALL("max", V(b.pair[0].v), V(b.pair[1].v)) }] : red("max")(m, f, b, a)],
    ["^(?:find |get )?(?:minimum|smallest", red("min")],
    ["^(?:multiply together|multiply|find product", (m, f, b, a) => nums(b) ? [{ op: "let", out: a.v, e: B("*", V(b.pair[0].v), V(b.pair[1].v)) }] : red("prod")(m, f, b, a)],
    ["^(?:find |get |compute )?range$", red("range")],
    ["^(?:count|count items", red("count")],
    ["^(?:find|get) (?:position|index) of", red("argmax")],
    ["^check if items are different", red("unique")],
    ["^(?:sort|order|put in order|sorted", vop("sort")],
    ["^(?:sort|order) (?:in descending", vop("sortdesc")],
    ["^(?:reverse|put in reverse order", vop("reverse")],
    ["^(?:take|get|keep) first ", vop("take", m => m[1])],
    ["^(?:find|get|take) (-?", (m, f, b, a) => vec(b) ? [{ op: "vec", fn: "sortdesc", src: b.v, out: a.v + "_sorted" }, { op: "vec", fn: "take", k: +m[1], src: a.v + "_sorted", out: a.v }] : null],
    ["^(?:take|get|return) first(?: one", red("first")],
    ["^(?:take|get|return) (?:last|final)", red("last")],
    ["^(?:rotate|shift) left by ", vop("rotate", m => m[1] || m[2])],
    ["^(?:remove duplicates", vop("dedupe")],
    ["^(?:find )?running total", vop("cumsum")],
    ["^(?:flatten|join inner lists", (m, f, b, a) => vecs(b) ? [{ op: "zip", fn: "concat", a: b.pair[0].v, b: b.pair[1].v, out: a.v }] : null],
    ["^(?:combine|join together|concatenate|merge)", (m, f, b, a) => vecs(b) ? [{ op: "zip", fn: "concat", a: b.pair[0].v, b: b.pair[1].v, out: a.v }] : null],
    ["^with (?:second|later|last)", () => []],
    ["^(?:multiply element by element", (m, f, b, a) => vecs(b) ? [{ op: "zip", fn: "map", e: B("*", X, Y), a: b.pair[0].v, b: b.pair[1].v, out: a.v }] : null],
    ["^(?:find )?dot product", (m, f, b, a) => vecs(b) ? [{ op: "reduce2", fn: "dot", a: b.pair[0].v, b: b.pair[1].v, out: a.v }] : null],
    ["^(?:find |compute )?(?:euclidean )?distance", (m, f, b, a) => vecs(b) ? [{ op: "reduce2", fn: "dist", a: b.pair[0].v, b: b.pair[1].v, out: a.v }] : null],
    ["^(?:find |compute )?(?:magnitude", red("norm")],
    ["^subtract$|^subtract second", (m, f, b, a) => vecs(b) ? [{ op: "zip", fn: "map", e: B("-", X, Y), a: b.pair[0].v, b: b.pair[1].v, out: a.v }] : two((x, y) => B("-", x, y))(m, f, b, a)],
    ["^(?:divide|divide first by second)", two((x, y) => B("/", x, y))],
    ["^(?:find what percent", two((x, y) => B("*", B("/", x, y), C(100)))],
    ["^(?:find )?(?:greatest common", two((x, y) => CALL("gcd", x, y))],
    ["^(?:find )?(?:least common", two((x, y) => CALL("lcm", x, y))],
    ["^(?:find )?hypotenuse", two((x, y) => CALL("hypot", x, y))],
    ["^(?:check if|check whether|test if|test whether|see if) (?:are )?(?:equal", two((x, y) => B("==", x, y))],
    ["^(?:multiply|add up|sum|add) (?:numbers )?from", (m, f, b, a) => {
      if (b.pair || b.t !== "num") return null;
      const hi = m[2] && /^\d+$/.test(m[2]) ? C(m[2]) : V(b.v);
      return [{ op: "let", out: a.v, e: CALL(/^multiply/.test(m[0]) ? "prodto" : "sumto", C(m[1]), hi) }];
    }],
  ];
  const IR_FOR = source => (IR_RULES.find(([prefix]) => source.startsWith(prefix)) || [])[1];

  // ---------- whole-value operations ----------
  // each rule: [regex, (match, fn) => true when handled, or null to let the next rule try]
  const R = [];
  // a rule may carry an IR builder: (match, fn, value before, value after) => steps, or null when it has none
  const rule = (re, fn, irfn) => R.push([re, fn, irfn || IR_FOR(re.source)]);
  const T = f => (f.cur ? (f.cur.pair ? "pair" : f.cur.t) : "none");
  const pairOf = (f, type) => { const p = pair(f); return p && p.length === 2 && p.every(x => x.t === type) ? p : null; };

  // --- reductions over a list (or the two inputs) ---
  const reduce = (f, label, make, type) => {
    const c = cur(f);
    if (c.pair ? !c.pair.every(x => x.t === "num") : !isList(c.t)) return null;
    return f.emit(label, make(src(f)), type);
  };
  rule(/^(?:sum|add up|add|add together|total|find (?:total|sum)|compute sum|get sum|take sum|sum up)$/, f => {
    const p = pair(f);
    if (p && p.every(x => x.t === "num")) return f.emit("total", p.map(x => x.v).join(" + "), "num");
    return reduce(f, "total", s => `sum(${s})`, "num");
  });
  rule(/^(?:add up|sum) squares$/, f => reduce(f, "total", s => `sum(x ** 2 for x in ${s})`, "num"));
  rule(/^(?:find |take |compute |get |calculate )?(?:mean|average|midpoint)$|^average$/, f => {
    const p = pair(f);
    if (p && p.every(x => x.t === "num")) return f.emit("mean", `(${p.map(x => x.v).join(" + ")}) / 2`, "num");
    f.need("statistics"); return reduce(f, "mean", s => `statistics.mean(${s})`, "num");
  });
  rule(/^(?:find |get |compute )?(?:median|middle value)$/, f => (f.need("statistics"), reduce(f, "median", s => `statistics.median(${s})`, "num")));
  rule(/^(?:find |get |take )?(?:mode|most common(?: item| one| element)?|most frequent(?: item| element)?|item appears most often)$/, (m, f) => {
    if (T(f) === "dict") return f.emit("most_common", `max(${cur(f).v}, key=${cur(f).v}.get)`, "any");
    f.need("statistics"); return reduce(f, "mode", s => `statistics.mode(${s})`, "any");
  });
  rule(/^(?:find |get |compute )?(?:population )?variance$/, f => (f.need("statistics"), reduce(f, "variance", s => `statistics.pvariance(${s})`, "num")));
  rule(/^(?:find |get |compute )?standard deviation$/, f => (f.need("statistics"), reduce(f, "deviation", s => `statistics.pstdev(${s})`, "num")));
  rule(/^(?:find |get )?(?:maximum|largest|biggest|highest|max)(?: one| element| number| value)?$/, f => {
    const p = pair(f); if (p) return f.emit("largest", `max(${p.map(x => x.v).join(", ")})`, p[0].t);
    return reduce(f, "largest", s => `max(${s})`, "num");
  });
  rule(/^(?:find |get )?(?:minimum|smallest|lowest|min)(?: one| element| number| value)?$/, f => reduce(f, "smallest", s => `min(${s})`, "num"));
  rule(/^(?:find |get )?longest(?: one| word)?$/, f => {
    if (T(f) === "str") { const c = cur(f); return f.emit("longest", `max(${c.v}.split(), key=len)`, "str"); }
    return reduce(f, "longest", s => `max(${s}, key=len)`, "str");
  });
  rule(/^(?:find |get )?shortest(?: one| word)?$/, f => reduce(f, "shortest", s => `min(${s}, key=len)`, "str"));
  rule(/^(?:multiply together|multiply|find product|get product|compute product)$/, (m, f) => {
    const p = pair(f); if (p && p.every(x => x.t === "num")) return f.emit("product", `${p[0].v} * ${p[1].v}`, "num");
    if (!isList(T(f))) return null; f.need("math"); return reduce(f, "product", s => `math.prod(${s})`, "num");
  });
  rule(/^(?:find |get |compute )?range$|^subtract smallest from largest$|^find difference between largest and smallest$/, f => reduce(f, "spread", s => `max(${s}) - min(${s})`, "num"));
  rule(/^(?:count|count items|find how many|find number of items|count elements)$/, f => {
    if (T(f) === "str") return null;
    return reduce(f, "count", s => `len(${s})`, "num");
  });
  rule(/^check if items are different$|^check whether has no duplicates$|^test if every item is unique$|^check if every item is unique$/, f => reduce(f, "unique", s => `len(set(${s})) == len(${s})`, "bool"));
  rule(/^(?:find|get) (?:position|index) of (?:largest|maximum|biggest)(?: one| element| number)?$/, f => reduce(f, "position", s => `${s}.index(max(${s}))`, "num"));

  // --- ordering and slicing ---
  rule(/^(?:sort|order|put in order|sorted|sort in ascending order|sort from smallest to largest)$/, f => {
    if (T(f) === "str") return f.emit("ordered", `"".join(sorted(${cur(f).v}))`, "str");
    return reduce(f, "ordered", s => `sorted(${s})`, T(f) === "pair" ? "list" : cur(f).t);
  });
  rule(/^(?:sort|order) (?:in descending order|from largest to smallest|from highest to lowest|from biggest to smallest|in reverse order)$/, f => reduce(f, "ordered", s => `sorted(${s}, reverse=True)`, cur(f).t));
  rule(/^sort by length$/, f => reduce(f, "ordered", s => `sorted(${s}, key=len)`, cur(f).t));
  rule(/^(?:reverse|put in reverse order|flip order|write backwards|flip around|reverse letters|reverse order)$/, f => {
    if (T(f) === "str" || isList(T(f))) return f.emit("reversed", `${cur(f).v}[::-1]`, cur(f).t);
    return null;
  });
  rule(new RegExp(`^(?:take|get|keep) first ${NUM}$`), (m, f) => reduce(f, "first", s => `${s}[:${m[1]}]`, cur(f).t));
  rule(new RegExp(`^(?:take|get|keep) last ${NUM}$`), (m, f) => reduce(f, "last", s => `${s}[-${m[1]}:]`, cur(f).t));
  rule(new RegExp(`^(?:find|get|take) ${NUM} (?:largest|biggest|highest)$`), (m, f) => reduce(f, "largest", s => `sorted(${s}, reverse=True)[:${m[1]}]`, cur(f).t));
  rule(/^(?:take|get|return) first(?: one| element| item)?$/, f => reduce(f, "first", s => `${s}[0]`, "any"));
  rule(/^(?:take|get|return) (?:last|final)(?: one| element| item)?$/, f => reduce(f, "last", s => `${s}[-1]`, "any"));
  rule(new RegExp(`^(?:rotate|shift) left by ${NUM}(?: places)?$|^move first ${NUM} items to end$`), (m, f) => { const k = m[1] || m[2]; return reduce(f, "rotated", s => `${s}[${k}:] + ${s}[:${k}]`, cur(f).t); });

  // --- reshaping ---
  rule(/^(?:remove duplicates|drop duplicates|drop repeated items(?: while keeping order)?|keep only first occurrence of each item|dedupe)$/, f => reduce(f, "unique", s => `list(dict.fromkeys(${s}))`, cur(f).t));
  rule(/^(?:flatten|join inner lists into one list|concatenate)$/, f => {
    const p = pair(f); if (p) return f.emit("combined", `${p[0].v} + ${p[1].v}`, "list");
    if (T(f) !== "lists") return null;
    return f.emit("flat", `[x for inner in ${cur(f).v} for x in inner]`, "list");
  });
  rule(new RegExp(`^(?:split|break|divide) into (?:chunks|groups|pieces)(?: of size| of)? ${NUM}$`), (m, f) => reduce(f, "chunks", s => `[${s}[i:i + ${m[1]}] for i in range(0, len(${s}), ${m[1]})]`, "lists"));
  rule(/^(?:pair up|zip together|zip|match items into pairs)$/, f => { const p = pair(f); return p ? f.emit("pairs", `list(zip(${p[0].v}, ${p[1].v}))`, "pairs") : null; });
  rule(/^(?:pair up|zip|turn) into (?:dictionary|dict|mapping)$/, f => { const p = pair(f); return p ? f.emit("mapping", `dict(zip(${p[0].v}, ${p[1].v}))`, "dict") : null; });
  rule(/^(?:combine|join together|concatenate|merge)(?: into one)?(?: with second winning)?$/, f => {
    const p = pair(f); if (!p) return null;
    if (p[0].t === "dict") return f.emit("merged", `{**${p[0].v}, **${p[1].v}}`, "dict");
    if (isList(p[0].t)) return f.emit("combined", `${p[0].v} + ${p[1].v}`, "list");
    return null;
  });
  // restates how a merge resolves clashes; only valid straight after one
  rule(/^with (?:second|later|last)(?: one)? winning$/, f => (f.labels[f.labels.length - 1] === "merged" ? f.cur : null));
  rule(/^(?:find )?running total$|^(?:compute |find )?cumulative sum$|^accumulate$/, f => (f.need("itertools"), reduce(f, "running", s => `list(itertools.accumulate(${s}))`, "list")));
  rule(/^(?:scale to between 0 and 1|normalize)$/, f => {
    const s = src(f), lo = f.fresh("lowest"), hi = f.fresh("highest");
    f.stmt(`${lo}, ${hi} = min(${s}), max(${s})`);
    f.ir.push({ op: "reduce", fn: "min", src: s, out: lo }, { op: "reduce", fn: "max", src: s, out: hi });
    const r = f.emit("scaled", `[(x - ${lo}) / (${hi} - ${lo}) for x in ${s}]`, "list");
    f.ir.push({ op: "map", out: r.v, src: s, e: B("/", B("-", X, V(lo)), B("-", V(hi), V(lo))) });
    return r;
  });
  rule(/^(?:standardize|find z-scores|find z scores)$/, f => {
    f.need("statistics"); const s = src(f), mu = f.fresh("mean"), sd = f.fresh("deviation");
    f.stmt(`${mu}, ${sd} = statistics.mean(${s}), statistics.pstdev(${s})`);
    f.ir.push({ op: "reduce", fn: "mean", src: s, out: mu }, { op: "reduce", fn: "std", src: s, out: sd });
    const r = f.emit("scores", `[(x - ${mu}) / ${sd} for x in ${s}]`, "list");
    f.ir.push({ op: "map", out: r.v, src: s, e: B("/", B("-", X, V(mu)), V(sd)) });
    return r;
  });

  // --- filters ---
  const keep = (f, cond, label, irCond) => {
    const c = cur(f); if (!isList(c.t)) return null;
    const r = f.emit(label, `[x for x in ${c.v} if ${cond("x")}]`, c.t);
    if (irCond && c.t === "list") f.ir.push({ op: "filter", out: r.v, src: c.v, e: irCond });
    return r;
  };
  const PROP = { even: x => `${x} % 2 == 0`, odd: x => `${x} % 2 != 0`, positive: x => `${x} > 0`, negative: x => `${x} < 0` };
  const PROP_IR = { even: B("==", B("%", X, C(2)), C(0)), odd: B("!=", B("%", X, C(2)), C(0)), positive: B(">", X, C(0)), negative: B("<", X, C(0)) };
  const OPPOSITE = { even: "odd", odd: "even", positive: "negative", negative: "positive" };
  rule(/^(?:keep|keep only|select|filter) (?:numbers |ones |items |elements |values )?(even|odd|positive|negative)(?: ones| numbers| values| elements| items)?$/, (m, f) => keep(f, PROP[m[1]], m[1], PROP_IR[m[1]]));
  rule(/^(?:remove|drop|filter out) (even|odd)(?: ones| numbers| values| elements)?$/, (m, f) => keep(f, PROP[OPPOSITE[m[1]]], OPPOSITE[m[1]], PROP_IR[OPPOSITE[m[1]]]));
  const CMP = { "greater than": ">", "more than": ">", "above": ">", "over": ">", "bigger than": ">", "larger than": ">", "less than": "<", "below": "<", "under": "<", "smaller than": "<", "at least": ">=", "at most": "<=" };
  const CMPS = Object.keys(CMP).join("|");
  rule(new RegExp(`^(?:keep|keep only|select|filter)(?: numbers| ones| items| elements| values| words| those)?(?: are)? (${CMPS}) ${NUM}$`), (m, f) => keep(f, x => `${x} ${CMP[m[1]]} ${m[2]}`, "kept", B(CMP[m[1]], X, C(m[2]))));
  rule(new RegExp(`^(?:keep|keep only|select)(?: words| strings| ones)? longer than ${NUM}(?: letters| characters)?$`), (m, f) => keep(f, x => `len(${x}) > ${m[1]}`, "long"));
  rule(/^(?:remove|drop) empty(?: ones| strings| lines| items)?$/, f => keep(f, x => x, "nonempty"));
  rule(new RegExp(`^(?:keep|keep only) (?:entries|items)(?: whose value is| with value| with values)? (${CMPS}) ${NUM}$`), (m, f) => {
    if (T(f) !== "dict") return null; const d = cur(f).v;
    return f.emit("kept", `{k: v for k, v in ${d}.items() if v ${CMP[m[1]]} ${m[2]}}`, "dict");
  });
  rule(new RegExp(`^(?:remove|drop) (?:entries|items) with (?:value|values) of ${NUM} or less$`), (m, f) => {
    if (T(f) !== "dict") return null; const d = cur(f).v;
    return f.emit("kept", `{k: v for k, v in ${d}.items() if v > ${m[1]}}`, "dict");
  });

  // --- two lists ---
  rule(/^(?:find )?items have in common$|^keep items of first are in second$|^find intersection$/, f => { const p = pairOf(f, "list"); return p ? f.emit("common", `[x for x in ${p[0].v} if x in ${p[1].v}]`, "list") : null; });
  rule(/^find items in first are not in second$|^remove from first anything is in second$|^keep items of first are missing from second$/, f => { const p = pairOf(f, "list"); return p ? f.emit("missing", `[x for x in ${p[0].v} if x not in ${p[1].v}]`, "list") : null; });
  rule(/^(?:multiply element by element|multiply pairwise|multiply elementwise)$/, f => { const p = pairOf(f, "list"); return p ? f.emit("products", `[x * y for x, y in zip(${p[0].v}, ${p[1].v})]`, "list") : null; });
  rule(/^(?:find )?dot product$/, f => { const p = pairOf(f, "list"); return p ? f.emit("dot", `sum(x * y for x, y in zip(${p[0].v}, ${p[1].v}))`, "num") : null; });
  rule(/^(?:find |compute )?(?:euclidean )?distance between$/, f => { const p = pairOf(f, "list"); if (!p) return null; f.need("math"); return f.emit("distance", `math.dist(${p[0].v}, ${p[1].v})`, "num"); });
  rule(/^(?:find |compute )?(?:magnitude|euclidean norm|norm)$/, f => { if (T(f) !== "list") return null; f.need("math"); return f.emit("magnitude", `math.hypot(*${cur(f).v})`, "num"); });
  rule(/^subtract$|^subtract second from first$/, f => {
    const p = pair(f); if (!p) return null;
    if (p[0].t === "list") return f.emit("differences", `[x - y for x, y in zip(${p[0].v}, ${p[1].v})]`, "list");
    return f.emit("difference", `${p[0].v} - ${p[1].v}`, "num");
  });
  rule(/^(?:divide|divide first by second)$/, f => { const p = pairOf(f, "num"); return p ? f.emit("ratio", `${p[0].v} / ${p[1].v}`, "num") : null; });
  rule(/^(?:find what percent first is of second|express first as percentage of second)$/, f => { const p = pairOf(f, "num"); return p ? f.emit("percent", `${p[0].v} / ${p[1].v} * 100`, "num") : null; });
  rule(/^(?:find )?(?:greatest common divisor|gcd|highest common factor)$/, f => { const p = pairOf(f, "num"); if (!p) return null; f.need("math"); return f.emit("divisor", `math.gcd(${p[0].v}, ${p[1].v})`, "num"); });
  rule(/^(?:find )?(?:least common multiple|lcm|lowest common multiple)$/, f => { const p = pairOf(f, "num"); if (!p) return null; f.need("math"); return f.emit("multiple", `math.lcm(${p[0].v}, ${p[1].v})`, "num"); });
  rule(/^(?:find )?hypotenuse$/, f => { const p = pairOf(f, "num"); if (!p) return null; f.need("math"); return f.emit("hypotenuse", `math.hypot(${p[0].v}, ${p[1].v})`, "num"); });
  rule(/^(?:check if|check whether|test if|test whether|see if) (?:are )?(?:equal|same)$|^compare$/, f => { const p = pair(f); return p ? f.emit("equal", `${p[0].v} == ${p[1].v}`, "bool") : null; });
  rule(/^(?:check if|check whether|test if|test whether) (?:are anagrams|1 is anagram of other|one is anagram of other)$/, f => { const p = pairOf(f, "str"); return p ? f.emit("anagram", `sorted(${p[0].v}) == sorted(${p[1].v})`, "bool") : null; });
  rule(/^count how many times (\w+) appears(?: in \w+)?$|^count occurrences of (\w+)$|^count matches$/, (m, f) => {
    const p = pair(f); if (!p) return null;
    const list = p.find(x => isList(x.t)), item = p.find(x => !isList(x.t));
    return list && item ? f.emit("count", `${list.v}.count(${item.v})`, "num") : null;
  });

  // --- counting and grouping ---
  rule(/^(?:count how many times each (?:item|element|value|word) appears|count occurrences of each (?:item|element|value|word)|tally(?: items| elements)?)$/, f => {
    if (T(f) === "str") return null; f.need("collections"); return reduce(f, "counts", s => `dict(collections.Counter(${s}))`, "dict");
  });
  rule(/^(?:count how many times each character appears|tally characters|count occurrences of each character)$/, f => { if (T(f) !== "str") return null; f.need("collections"); return f.emit("counts", `dict(collections.Counter(${cur(f).v}))`, "dict"); });
  rule(/^count occurrences of each letter$|^count how many times each letter appears$/, f => { if (T(f) !== "str") return null; f.need("collections"); return f.emit("counts", `dict(collections.Counter(c for c in ${cur(f).v} if c.isalpha()))`, "dict"); });
  rule(/^(?:group|sort into groups) by (?:first letter|initial)$/, f => {
    const s = src(f), g = f.fresh("groups");
    f.stmt(`${g} = {}`, `for x in ${s}:`, `    ${g}.setdefault(x[0], []).append(x)`);
    f.cur = { v: g, t: "dict" }; f.labels.push("groups"); return f.cur;
  });
  rule(/^(?:group|sort into groups) by length$/, f => {
    const s = src(f), g = f.fresh("groups");
    f.stmt(`${g} = {}`, `for x in ${s}:`, `    ${g}.setdefault(len(x), []).append(x)`);
    f.cur = { v: g, t: "dict" }; f.labels.push("groups"); return f.cur;
  });

  // --- strings ---
  const onStr = (f, label, make, type) => (T(f) === "str" ? f.emit(label, make(cur(f).v), type) : null);
  rule(/^split into words$|^split on spaces$|^split by spaces$/, f => onStr(f, "words", s => `${s}.split()`, "strs"));
  rule(/^split into lines$/, f => onStr(f, "lines", s => `${s}.splitlines()`, "strs"));
  rule(/^split into (?:letters|characters)$/, f => onStr(f, "letters", s => `list(${s})`, "strs"));
  rule(/^split (?:by|on) commas$/, f => onStr(f, "parts", s => `${s}.split(",")`, "strs"));
  rule(/^(?:join|join together|glue together)$/, f => (T(f) === "strs" ? f.emit("joined", `"".join(${cur(f).v})`, "str") : null));
  rule(/^join with (spaces|commas|hyphens|newlines|dashes|underscores)$/, (m, f) => {
    const sep = { spaces: " ", commas: ",", hyphens: "-", dashes: "-", newlines: "\\n", underscores: "_" }[m[1]];
    return isList(T(f)) ? f.emit("joined", `"${sep}".join(${cur(f).v})`, "str") : null;
  });
  rule(/^(?:count vowels|count how many vowels has|find number of vowels)$/, f => onStr(f, "vowels", s => `sum(1 for c in ${s}.lower() if c in "aeiou")`, "num"));
  rule(/^(?:count words|find how many words contains|find number of words)$/, f => onStr(f, "count", s => `len(${s}.split())`, "num"));
  rule(/^capitalize each word$|^capitalize first letter of every word$|^capitalize every word$/, f => onStr(f, "titled", s => `" ".join(w.capitalize() for w in ${s}.split())`, "str"));
  rule(/^(?:replace|turn) (?:every run of non-alphanumeric characters|each run of characters are not letters or digits) (?:with|into) (?:hyphen|dash)$/, f => (f.need("re"), onStr(f, "hyphenated", s => `re.sub(r"[^a-zA-Z0-9]+", "-", ${s})`, "str")));
  rule(/^(?:trim|strip) hyphens from (?:both ends|ends)$/, f => onStr(f, "trimmed", s => `${s}.strip("-")`, "str"));
  rule(/^(?:trim whitespace from both ends|trim whitespace|remove leading and trailing spaces|remove leading and trailing whitespace)$/, f => onStr(f, "stripped", s => `${s}.strip()`, "str"));
  rule(/^(?:remove|delete) spaces$/, f => onStr(f, "compact", s => `${s}.replace(" ", "")`, "str"));
  rule(/^(?:remove|delete) whitespace$/, f => onStr(f, "compact", s => `"".join(${s}.split())`, "str"));
  rule(/^(?:check if reads same backwards|see if equals reverse|check if reads same backward)$/, f => (T(f) === "str" || isList(T(f)) ? f.emit("mirrored", `${cur(f).v} == ${cur(f).v}[::-1]`, "bool") : null));
  rule(/^(?:check if|check whether|test if|test whether) is (?:a )?palindrome$/, f => {
    if (T(f) !== "str") return null; const c = f.fresh("cleaned");
    f.stmt(`${c} = ${cur(f).v}.lower().replace(" ", "")`);
    return f.emit("palindrome", `${c} == ${c}[::-1]`, "bool");
  });
  rule(/^(?:convert to slug|turn into slug|slugify|make slug)$/, f => (f.need("re"), onStr(f, "slug", s => `re.sub(r"[^a-z0-9]+", "-", ${s}.lower()).strip("-")`, "str")));
  rule(/^make acronym(?: from)?$/, f => onStr(f, "acronym", s => `"".join(w[0] for w in ${s}.split()).upper()`, "str"));
  rule(/^(?:find|extract|pull out) (?:every number|numbers|integers|every integer)$/, f => (f.need("re"), onStr(f, "numbers", s => `[int(n) for n in re.findall(r"\\d+", ${s})]`, "list")));
  rule(/^(?:find|extract|pull out) (?:every email|email addresses|emails|every email address)$/, f => (f.need("re"), onStr(f, "emails", s => `re.findall(r"[\\w.+-]+@[\\w-]+\\.[\\w.-]+", ${s})`, "strs")));
  rule(/^(?:reverse order of words|put words in reverse order)$/, f => onStr(f, "reversed", s => `" ".join(${s}.split()[::-1])`, "str"));
  rule(/^(?:replace|swap every|change occurrences of|change every|swap) ("[^"]*") (?:with|for|to) ("[^"]*")$/, (m, f) => onStr(f, "replaced", s => `${s}.replace(${m[1]}, ${m[2]})`, "str"));
  rule(/^(?:check if|test whether|check|check whether|test if) (?:starts with|begins with) ("[^"]*")$/, (m, f) => onStr(f, "starts", s => `${s}.startswith(${m[1]})`, "bool"));
  rule(/^(?:check if|test whether|check|check whether|test if) ends with ("[^"]*")$/, (m, f) => onStr(f, "ends", s => `${s}.endswith(${m[1]})`, "bool"));
  rule(/^(?:convert|turn)(?: from camel ?case)? (?:to|into) snake(?: |_)case$/, f => (f.need("re"), onStr(f, "snake", s => `re.sub(r"(?<!^)(?=[A-Z])", "_", ${s}).lower()`, "str")));
  rule(new RegExp(`^(?:truncate|cut|limit|shorten)(?: to)?(?: at most)? ${NUM} characters(?:,)? (?:with|adding) (?:an )?ellipsis$`), (m, f) => onStr(f, "short", s => `${s} if len(${s}) <= ${m[1]} else ${s}[:${m[1]} - 3] + "..."`, "str"));
  rule(new RegExp(`^(?:shift each letter|rotate every letter forward|rotate every letter) by ${NUM}$|^apply caesar cipher with shift of ${NUM}$`), (m, f) => {
    const k = m[1] || m[2];
    return onStr(f, "shifted", s => `"".join(chr((ord(c) - 97 + ${k}) % 26 + 97) if c.islower() else chr((ord(c) - 65 + ${k}) % 26 + 65) if c.isupper() else c for c in ${s})`, "str");
  });
  rule(/^(?:hash with sha256|compute sha256 digest in hex|find sha-256 hash|find sha256 hash)$/, f => (f.need("hashlib"), onStr(f, "digest", s => `hashlib.sha256(${s}.encode()).hexdigest()`, "str")));
  rule(/^(?:encode in base64|convert to base64|base64 encode)$/, f => (f.need("base64"), onStr(f, "encoded", s => `base64.b64encode(${s}.encode()).decode()`, "str")));
  rule(/^(?:parse as json|parse json|decode json)$/, f => (f.need("json"), onStr(f, "data", s => `json.loads(${s})`, "any")));
  rule(/^(?:parse as csv|parse csv)$/, f => (f.need("csv", "io"), onStr(f, "rows", s => `list(csv.reader(io.StringIO(${s})))`, "rows")));
  rule(/^count lines$/, f => {
    if (T(f) === "path") { f.need("pathlib"); return f.emit("count", `len(pathlib.Path(${cur(f).v}).read_text().splitlines())`, "num"); }
    if (T(f) === "str") return f.emit("count", `len(${cur(f).v}.splitlines())`, "num");
    return reduce(f, "count", s => `len(${s})`, "num");
  });

  // --- dictionaries ---
  const onDict = (f, label, make, type) => (T(f) === "dict" ? f.emit(label, make(cur(f).v), type) : null);
  rule(/^(?:swap keys and values|invert|flip keys and values)$/, f => onDict(f, "inverted", d => `{v: k for k, v in ${d}.items()}`, "dict"));
  rule(/^(?:sort by value|order entries by values|sort items by value|sort by values)$/, f => onDict(f, "ordered", d => `dict(sorted(${d}.items(), key=lambda kv: kv[1]))`, "dict"));
  rule(/^(?:get|list|return) keys$/, f => onDict(f, "keys", d => `list(${d})`, "list"));
  rule(/^(?:get|list|return) values$/, f => onDict(f, "values", d => `list(${d}.values())`, "list"));
  rule(/^(?:add up values|sum values|find total of values|total values)$/, f => onDict(f, "total", d => `sum(${d}.values())`, "num"));

  // --- files ---
  const onPath = (f, label, make, type, ...mods) => (T(f) === "path" ? (f.need(...mods), f.emit(label, make(cur(f).v), type)) : null);
  const pathParam = f => f.params.find(p => p.type === "path");
  const dataParam = f => f.params.find(p => p.type !== "path");
  rule(/^(?:read file|read contents|return text|read|read text|get text|read file's text)$/, f => onPath(f, "text", p => `pathlib.Path(${p}).read_text()`, "str", "pathlib"));
  rule(/^(?:read file's lines|get lines of file|read lines|read lines of file)$/, f => onPath(f, "lines", p => `pathlib.Path(${p}).read_text().splitlines()`, "strs", "pathlib"));
  rule(/^find how many lines file has$/, f => onPath(f, "count", p => `len(pathlib.Path(${p}).read_text().splitlines())`, "num", "pathlib"));
  rule(/^(?:load|read json in file|load json|read json)$/, f => onPath(f, "data", p => `json.loads(pathlib.Path(${p}).read_text())`, "any", "pathlib", "json"));
  rule(/^(?:read rows|load csv rows from file|read csv rows|read csv)$/, f => onPath(f, "rows", p => `list(csv.reader(io.StringIO(pathlib.Path(${p}).read_text())))`, "rows", "pathlib", "csv", "io"));
  rule(/^(?:list files|list names of files|get sorted list of entries|list entries)$/, f => onPath(f, "names", p => `os.listdir(${p})`, "strs", "os"));
  rule(/^(?:check if exists|test whether file exists|see whether there is file there|check whether exists|check if file exists)$/, f => onPath(f, "exists", p => `os.path.exists(${p})`, "bool", "os"));
  rule(/^(?:get file's size|find size in bytes|measure how many bytes file has|get size)$/, f => onPath(f, "size", p => `os.path.getsize(${p})`, "num", "os"));
  rule(/^(?:write|save)(?: (?:text|data|string|value))?(?: to (?:file|path|file at path))(?: as json)?$|^(?:write|save|dump)(?: (?:data|value))?(?: to (?:path|file))? as json$|^save as json$|^dump to file as json$/, (m, f) => {
    const p = pathParam(f), d = dataParam(f); if (!p || !d) return null;
    f.need("pathlib");
    if (/json/.test(m[0])) { f.need("json"); f.stmt(`pathlib.Path(${p.name}).write_text(json.dumps(${d.name}))`); }
    else f.stmt(`pathlib.Path(${p.name}).write_text(${d.name})`);
    f.cur = { v: "None", t: "none" }; f.labels.push("write"); return f.cur;
  });
  rule(/^(?:append line to file|append to file as line|add to end of file|append to file)$/, f => {
    const p = pathParam(f), d = dataParam(f); if (!p || !d) return null;
    f.stmt(`with open(${p.name}, "a") as file:`, `    file.write(${d.name} + "\\n")`);
    f.cur = { v: "None", t: "none" }; f.labels.push("append"); return f.cur;
  });

  // --- system ---
  rule(new RegExp(`^(?:reserve|allocate) ${NUM} bytes(?: of memory)?(?: from (?:kernel|operating system|os))?$|^ask operating system for ${NUM} bytes of memory$`), (m, f) => {
    f.need("mmap"); return f.emit("memory", `mmap.mmap(-1, ${m[1] || m[2]})`, "mmap");
  });
  rule(/^(?:render|open|show|create|display|draw) (?:(?:apple|native|macos|mac|cocoa|appkit) )+window(.*)$/, (m, f) => {
    const rest = m[1] || "";
    const size = rest.match(/(\d+) (?:by|x) (\d+)/), title = rest.match(/titled ("[^"]*")/);
    const [w, h] = size ? [size[1], size[2]] : ["640", "400"];
    f.need("AppKit");
    f.stmt(
      "app = AppKit.NSApplication.sharedApplication()",
      `window = AppKit.NSWindow.alloc().initWithContentRect_styleMask_backing_defer_(AppKit.NSMakeRect(0, 0, ${w}, ${h}), AppKit.NSWindowStyleMaskTitled | AppKit.NSWindowStyleMaskClosable | AppKit.NSWindowStyleMaskResizable, AppKit.NSBackingStoreBuffered, False)`,
      `window.setTitle_(${title ? title[1] : '"Window"'})`,
      "window.center()",
      "window.makeKeyAndOrderFront_(None)",
      "app.activateIgnoringOtherApps_(True)",
      "app.run()",
    );
    f.used.add("app"); f.used.add("window");
    f.cur = { v: "None", t: "none" }; f.labels.push("window"); return f.cur;
  });
  rule(/^(?:run|execute)(?: and (?:capture what prints|return output|get output))?$/, (m, f) => {
    if (T(f) !== "str") return null; f.need("subprocess");
    const r = f.emit("process", `subprocess.run(${cur(f).v}, shell=True, capture_output=True, text=True)`, "proc");
    if (/capture|output/.test(m[0])) return f.emit("output", `${r.v}.stdout`, "str");
    return r;
  });
  rule(/^(?:return output|get output|capture what prints|capture output)$/, f => {
    if (T(f) === "proc") return f.emit("output", `${cur(f).v}.stdout`, "str");
    if (T(f) === "str") { f.need("subprocess"); return f.emit("output", `subprocess.run(${cur(f).v}, shell=True, capture_output=True, text=True).stdout`, "str"); }
    return null;
  });
  rule(/^(?:get|read|look up) (?:environment variable ("[^"]*"|\w+)|("[^"]*"|\w+) environment variable|value of ("[^"]*"|\w+) environment variable)$/, (m, f) => {
    let name = m[1] || m[2] || m[3]; if (!/^"/.test(name)) name = `"${name.toUpperCase()}"`;
    f.need("os"); return f.emit("value", `os.environ.get(${name})`, "str");
  });
  rule(/^(?:get current time|find out what time is now|return current date and time|get current date and time|get time now)$/, f => (f.need("datetime"), f.emit("now", "datetime.datetime.now()", "time")));
  rule(/^(?:get current unix timestamp|get unix time)$/, f => (f.need("time"), f.emit("timestamp", "time.time()", "num")));
  rule(/^(?:wait|sleep|pause)(?: for)?(?: long| many seconds| seconds)?$/, f => {
    if (T(f) !== "num") return null; f.need("time"); f.stmt(`time.sleep(${cur(f).v})`);
    f.cur = { v: "None", t: "none" }; f.labels.push("wait"); return f.cur;
  });
  rule(/^(?:count cpu cores|find how many processors machine has|get number of cpus|count processors)$/, f => (f.need("os"), f.emit("cores", "os.cpu_count()", "num")));
  rule(/^(?:get process id|find program's process id)$/, f => (f.need("os"), f.emit("pid", "os.getpid()", "num")));
  rule(/^(?:fetch|download(?: page)?(?: and return text)?|get contents)$/, f => {
    if (T(f) !== "str") return null; f.need("urllib.request");
    return f.emit("page", `urllib.request.urlopen(${cur(f).v}).read().decode()`, "str");
  });
  rule(new RegExp(`^(?:roll 6-sided die|roll six-sided die|roll die|pick random number between ${NUM} and ${NUM}|generate random integer from ${NUM} to ${NUM})$`), (m, f) => {
    const lo = m[1] || m[3] || "1", hi = m[2] || m[4] || "6";
    f.need("random"); return f.emit("roll", `random.randint(${lo}, ${hi})`, "num");
  });
  rule(/^(?:generate uuid|make uuid|create uuid)$/, f => (f.need("uuid"), f.emit("identifier", "str(uuid.uuid4())", "str")));
  rule(/^print$/, f => { f.stmt(`print(${src(f)})`); return f.cur; });
  rule(new RegExp(`^(?:multiply|add up|sum|add) (?:numbers )?from ${NUM}(?: to (\\w+))?$`), (m, f) => {
    const named = m[2] && (/^\d+$/.test(m[2]) ? m[2] : (f.params.find(p => p.name === m[2]) || {}).name);
    if (!named && T(f) !== "num") return null;
    const hi = named || cur(f).v;
    if (/^multiply/.test(m[0])) { f.need("math"); return f.emit("product", `math.prod(range(${m[1]}, ${hi} + 1))`, "num"); }
    return f.emit("total", `sum(range(${m[1]}, ${hi} + 1))`, "num");
  });
  rule(/^(?:find|get|compute|return) (?:nth |n-th |\w+ )?fibonacci number(?: \w+)?$|^(?:get|find) fibonacci number \w+$/, f => {
    if (T(f) !== "num") return null; const n = cur(f).v, a = f.fresh("fibonacci");
    f.stmt(`${a}, following = 0, 1`, `for _ in range(${n}):`, `    ${a}, following = following, ${a} + following`);
    f.used.add("following"); f.cur = { v: a, t: "num" }; f.labels.push("fibonacci");
    f.ir.push({ op: "let", out: a, e: CALL("fib", V(n)) });
    return f.cur;
  });

  // ---------- a clause: whole-value rule, then "each", then a scalar op ----------
  const EACH = /\b(?:each|every)(?: one| single)?(?: (element|item|number|value|entry|word|letter|character|line|string|side|of them|one))?(?: (?:of|in) (?:list|vector|words|sentence|string|text|phrase))?/;
  function applyClause(f, raw) {
    const [safe, qs] = protect(raw);
    let c = restore(normalize(safe), qs);
    if (!c) return true;
    // words defined in the sentence itself ("To normalize a vector: ...") take precedence
    if (f.defs) {
      const verb = Object.keys(f.defs).find(v => c === v || c.startsWith(v + " "));
      if (verb && c === verb) return f.expand(verb), true;
      const each = c.match(EACH);
      if (verb && each && normalize(c.replace(EACH, " ")) === verb) return applyEach(f, verb, each[1] || "", raw), true;
    }
    for (const [re, fn, irfn] of R) {
      const m = c.match(re);
      if (!m) continue;
      const before = f.cur, irLen = f.ir.length;
      if ((fn.length === 1 ? fn(f) : fn(m, f)) == null) continue;
      const steps = irfn ? irfn(m, f, before, f.cur) : null;
      if (steps) f.ir.push(...steps);
      else if (f.ir.length === irLen) f.irBroken = f.irBroken || raw.trim();
      return true;
    }
    const each = c.match(EACH);
    if (each) {
      const unit = each[1] || "";
      const core = normalize(c.replace(EACH, " ").replace(/\s(?:of|from|for)\s*$/, ""));
      const op = scalar(f, core);
      if (!op) return false;
      const [label, make, type, irx] = op;
      const p = pair(f);
      if (p) {
        f.cur = { pair: p.map(x => {
          const v = f.fresh(label); f.stmt(`${v} = ${make(x.v)}`);
          if (irx) f.ir.push({ op: "let", out: v, e: irx(V(x.v)) }); else f.irBroken = f.irBroken || raw.trim();
          return { v, t: type };
        }) };
        f.labels.push(label); return true;
      }
      let s = src(f), t = T(f);
      if (t === "str" && /word/.test(unit)) { s = `${s}.split()`; t = "strs"; }
      if (t === "str") return !!f.emit(label, `"".join(${make("c")} for c in ${s})`, "str");
      if (!isList(t)) throw new EngError(`"each" needs a list, but the value here is a ${t}`);
      const from = s;
      f.emit(label, `[${make("x")} for x in ${s}]`, type === "str" ? "strs" : "list");
      if (irx && t === "list" && /^\w+$/.test(from)) f.ir.push({ op: "map", out: f.cur.v, src: from, e: irx(X) }); else f.irBroken = f.irBroken || raw.trim();
      return true;
    }
    const op = scalar(f, c);
    if (!op) return false;
    const [label, make, type, irx] = op;
    const t = T(f);
    if (t === "pair") throw new EngError(`"${raw.trim()}" needs one value; say "each" to apply it to both`);
    if (isList(t)) {
      const from = cur(f).v;
      f.emit(label, `[${make("x")} for x in ${from}]`, type === "str" ? "strs" : "list");
      if (irx && t === "list") f.ir.push({ op: "map", out: f.cur.v, src: from, e: irx(X) }); else f.irBroken = f.irBroken || raw.trim();
      return true;
    }
    const from = cur(f).v;
    f.emit(label, make(from), type);
    if (irx && (t === "num" || t === "bool")) f.ir.push({ op: "let", out: f.cur.v, e: irx(V(from)) }); else f.irBroken = f.irBroken || raw.trim();
    return true;
  }

  function applyEach(f, verb, unit, raw) {
    const parts = splitClauses(f.defs[verb].body).map(p => normalize(protect(p)[0]));
    const ops = parts.map(p => scalar(f, p));
    const bad = parts.find((p, i) => !ops[i]);
    if (bad !== undefined) throw new EngError(`"${verb}" can't be applied to each element: "${bad}" works on a whole value`);
    const make = x => ops.reduce((e, op) => op[1](e === x ? e : `(${e})`), x);
    const irx = ops.every(op => op[3]) ? e => ops.reduce((acc, op) => op[3](acc), e) : null;
    const type = ops[ops.length - 1][2];
    let s = src(f), t = T(f);
    if (t === "str" && /word/.test(unit)) { s = `${s}.split()`; t = "strs"; }
    if (!isList(t)) throw new EngError(`"each" needs a list, but the value here is a ${t}`);
    f.emit(verb.replace(/-/g, "_"), `[${make("x")} for x in ${s}]`, type === "str" ? "strs" : "list");
    if (irx && t === "list") f.ir.push({ op: "map", out: f.cur.v, src: s, e: irx(X) }); else f.irBroken = f.irBroken || raw.trim();
  }

  // ---------- splitting a sentence into clauses ----------
  const SPLIT = /\s*(?:[.;]\s+|,\s*(?:and\s+)?(?:then\s+)?|\s+then\s+|\s+and then\s+)\s*/i;
  function splitClauses(text) {
    const [safe, quotes] = protect(text.trim().replace(/[.!]+$/, ""));
    return safe.split(SPLIT).map(p => restore(p, quotes).trim()).filter(Boolean);
  }
  function protect(text) {
    const quotes = [];
    const t = text.replace(/"[^"]*"|'[^']*'(?=[\s.,;]|$)/g, q => { quotes.push('"' + q.slice(1, -1) + '"'); return `\u0000${quotes.length - 1}\u0000`; });
    return [t, quotes];
  }
  const restore = (s, quotes) => s.replace(/\u0000(\d+)\u0000/g, (_, i) => quotes[+i]);

  function compile(text) {
    // definitions: sentences of the form "To <verb> a <noun>: <steps>."
    const [whole, wq] = protect(text.trim());
    const defs = {}, rest = [];
    for (const sentence of whole.split(/(?<=[.!?])\s+|\n+/)) {
      const d = restore(sentence, wq).trim().match(/^to ([a-z][a-z-]*) (?:an? |the |some )?([a-z][\w ]*?):\s*(.+)$/i);
      if (d) defs[d[1].toLowerCase()] = { noun: d[2], body: d[3] };
      else if (sentence.trim()) rest.push(sentence);
    }
    const [safe, quotes] = [rest.join(" "), wq];
    const pieces = safe.split(SPLIT).map(p => restore(p, quotes).trim()).filter(Boolean);
    if (!pieces.length) {
      const names = Object.keys(defs);
      return { ok: false, error: names.length ? `That defines ${names.map(n => `"${n}"`).join(", ")}. Now use it in a sentence, for example: Take a vector and ${names[0]} it.` : "Type a sentence.", steps: [], defs: names };
    }
    const f = new Fn();
    f.defs = Object.keys(defs).length ? defs : null;
    let depth = 0;
    let defError = null;
    f.expand = verb => {
      if (++depth > 20) throw new EngError(`"${verb}" refers to itself`);
      const labelsBefore = f.labels.length;
      f.stmt(`# ${verb}`);
      for (const piece of splitClauses(defs[verb].body)) {
        if (!tryClause(piece, false)) { depth--; defError = `In the definition of "${verb}", I don't know how to "${piece}".`; throw new EngError(defError); }
      }
      f.labels.splice(labelsBefore, f.labels.length - labelsBefore, verb.replace(/-/g, "_"));
      depth--;
    };
    const steps = [];
    let nameHint = null;

    const save = () => ({ params: f.params, lines: f.lines.length, cur: f.cur, labels: f.labels.length, imports: new Set(f.imports), used: new Set(f.used), collection: f.collection, nameHint, ir: f.ir.length, irBroken: f.irBroken });
    const load = st => { Object.assign(f, { params: st.params, cur: st.cur, imports: st.imports, used: st.used, collection: st.collection, irBroken: st.irBroken }); f.lines.length = st.lines; f.labels.length = st.labels; f.ir.length = st.ir; nameHint = st.nameHint; };

    // one clause, or "X and Y" split at whichever "and" lets both sides parse
    const tryClause = (clause, first) => {
      const named = clause.match(/^(?:call|name) (?:it|this|the function) ([a-z_]\w*)\.?$/i);
      if (named) { nameHint = named[1]; return [{ clause, lines: [] }]; }
      if (first && !f.params.length) {
        const params = parseInputs(clause.replace(/[.!]+$/, ""));
        if (params) {
          f.params = params;
          for (const p of params) if (p.type !== "list" && p.type !== "num") f.irBroken = f.irBroken || `the input "${p.name}"`;
          f.cur = params.length === 1 ? { v: params[0].name, t: params[0].type } : { pair: params.map(p => ({ v: p.name, t: p.type })) };
          if (params.length === 1 && isList(params[0].type)) f.collection = params[0].name;
          return [{ clause, lines: [], input: true }];
        }
      }
      const st = save(), before = f.lines.length;
      try {
        if (applyClause(f, clause)) return [{ clause, lines: f.lines.slice(before) }];
      } catch (e) { if (!(e instanceof EngError)) throw e; }
      load(st);
      for (const a of clause.matchAll(/\s+and\s+/gi)) {
        const left = tryClause(clause.slice(0, a.index), first);
        if (left) {
          const right = tryClause(clause.slice(a.index + a[0].length), false);
          if (right) return [...left, ...right];
        }
        load(st);
      }
      return null;
    };

    for (let i = 0; i < pieces.length; i++) {
      let got = tryClause(pieces[i], i === 0);
      // a trailing phrase like ", adding an ellipsis" belongs to the clause before it
      if (!got && i + 1 < pieces.length) {
        got = tryClause(pieces[i] + ", " + pieces[i + 1], i === 0);
        if (got) i++;
      }
      if (!got && defError) return { ok: false, error: defError, clause: pieces[i], steps, defs: Object.keys(defs) };
      if (!got) {
        let why = "";
        try { applyClause(f, pieces[i]); } catch (e) { why = e.message; }
        return { ok: false, error: `I don't know how to "${pieces[i]}"${why ? ": " + why : "."}`, clause: pieces[i], steps };
      }
      steps.push(...got);
    }
    if (!f.lines.length) return { ok: false, error: "There's nothing to do yet. Add a step after the inputs.", steps };

    const labels = f.labels.filter((l, i, a) => a.indexOf(l) === i).reverse().slice(0, 3);
    const VERB = { write: "write_file", append: "append_line", window: "show_window", wait: "wait" };
    let name = nameHint || (labels.length === 1 && VERB[labels[0]]) || labels.join("_").replace(/[^a-z0-9_]/g, "_") || "run";
    if (!nameHint && (f.used.has(name) || f.params.some(p => p.name === name))) name = "get_" + name;
    const body = [...f.lines];
    if (f.cur && !f.cur.pair && f.cur.v !== "None") body.push(`return ${f.cur.v}`);
    else if (f.cur && f.cur.pair) body.push(`return ${f.cur.pair.map(p => p.v).join(", ")}`);
    const imports = [...f.imports].sort().map(m => `import ${m}`);
    const code = (imports.length ? imports.join("\n") + "\n\n\n" : "") + `def ${name}(${f.params.map(p => p.name).join(", ")}):\n` + body.map(l => "    " + l).join("\n") + "\n";
    let ir = null, irWhy = f.irBroken;
    if (!irWhy && (!f.cur || f.cur.pair || f.cur.v === "None")) irWhy = "a result that isn't a single value";
    if (!irWhy) ir = { name, params: f.params.map(p => ({ name: p.name, t: p.type === "list" ? "vec" : "num" })), steps: f.ir, ret: f.cur.v };
    return { ok: true, code, name, ir, irWhy, defs: Object.keys(defs), params: f.params, steps: steps.map(s => ({ clause: s.clause, lines: s.lines, input: !!s.input })), returns: f.cur && !f.cur.pair ? f.cur.v : null };
  }

  // ---------- did you mean ----------
  // Rank known clauses by character-trigram similarity to the clause that failed, then keep only the
  // ones that make the whole sentence compile when swapped in.
  const grams = t => {
    const g = new Map(), w = ` ${t.toLowerCase().replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim()} `;
    for (let i = 0; i < w.length - 2; i++) g.set(w.slice(i, i + 3), (g.get(w.slice(i, i + 3)) || 0) + 1);
    return g;
  };
  const cosine = (a, b) => {
    let dot = 0, na = 0, nb = 0;
    for (const [k, v] of a) { na += v * v; if (b.has(k)) dot += v * b.get(k); }
    for (const v of b.values()) nb += v * v;
    return dot / Math.sqrt(na * nb || 1);
  };
  function suggest(sentence, clause, phrases, limit = 3) {
    // "Take a list and figure out the biggest one": the inputs read fine, the part after them doesn't
    let bad = clause.replace(/[.!]+$/, "");
    for (const m of bad.matchAll(/\s+and\s+/gi)) {
      if (parseInputs(bad.slice(0, m.index))) { bad = bad.slice(m.index + m[0].length); break; }
    }
    const target = grams(bad);
    const seen = new Set();
    const unique = phrases.filter(p => { const k = p.toLowerCase().replace(/[.]$/, ""); if (seen.has(k)) return false; seen.add(k); return true; });
    const ranked = unique.map(p => [p.replace(/[.]$/, ""), cosine(target, grams(p))]).filter(([, s]) => s > 0.25).sort((a, b) => b[1] - a[1]).slice(0, 40);
    const out = [];
    for (const [p] of ranked) {
      const phrase = /^[A-Z]/.test(bad) ? p[0].toUpperCase() + p.slice(1) : p[0].toLowerCase() + p.slice(1);
      const fixed = sentence.replace(bad, phrase);
      if (fixed !== sentence && compile(fixed).ok && !out.some(o => o.sentence === fixed)) out.push({ phrase, sentence: fixed, replaces: bad });
      if (out.length >= limit) break;
    }
    return out;
  }

  const Eng = { compile, splitClauses, suggest, version: "0.4" };
  if (typeof module !== "undefined" && module.exports) module.exports = Eng;
  else root.Eng = Eng;
})(typeof window !== "undefined" ? window : globalThis);
