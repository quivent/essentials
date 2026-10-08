// Code to English.
//
// toEnglish(ir) writes one Eng sentence that compiles back to the same program: the inputs, then
// one clause per step, with measures used as operands ("the mean") folded into the clause that
// uses them. fromPython(source) reads a small subset of Python (straight-line code, comprehensions,
// generator expressions, and accumulator loops) into the same neutral form, so Python can be
// turned into English: fromPython -> toEnglish.
(function (root) {
  "use strict";

  class Unreadable extends Error {}

  // ---------- neutral form -> English ----------
  const NOUN = {
    vector: "a vector", numbers: "a list of numbers", items: "a list", n: "a number", value: "a value",
    text: "a string", sentence: "a sentence", phrase: "a phrase", word: "a word", title: "a title",
    celsius: "a temperature in celsius", fahrenheit: "a temperature in fahrenheit", seconds: "a number of seconds",
  };
  const PAIR = { "u,v": "two vectors", "p,q": "two points", "xs,ys": "two lists", "a,b": "two numbers", "keys,values": "a list of keys and a list of values" };
  const REDUCE = {
    sum: "add them up", mean: "find the mean", median: "find the median", var: "find the variance", std: "find the standard deviation",
    max: "find the largest", min: "find the smallest", prod: "multiply them together", range: "find the range", count: "count them",
    argmax: "find the position of the largest", first: "take the first one", last: "take the last one", norm: "find the magnitude",
    unique: "check if all items are different",
  };
  const STAT = { mean: "the mean", min: "the minimum", max: "the maximum", range: "the range", std: "the standard deviation", count: "the count" };
  const VEC = { sort: () => "sort them", sortdesc: () => "sort them in descending order", reverse: () => "reverse it", take: k => `take the first ${k}`, rotate: k => `rotate it left by ${k}`, dedupe: () => "remove duplicates", cumsum: () => "find the running total" };
  const CMP = { ">": "greater than", "<": "less than", ">=": "at least", "<=": "at most" };
  const num = v => (Number.isInteger(v) ? String(v) : String(+v.toPrecision(12)));

  // the named values an expression or step refers to
  const refs = (e, acc = new Set()) => {
    if (!e || typeof e !== "object") return acc;
    if (e.k === "v") acc.add(e.n);
    for (const k of ["a", "b", "e"]) if (e[k] && typeof e[k] === "object") refs(e[k], acc);
    if (Array.isArray(e.args)) e.args.forEach(x => refs(x, acc));
    return acc;
  };
  const stepRefs = s => { const r = refs(s.e); for (const k of ["src", "a", "b"]) if (typeof s[k] === "string") r.add(s[k]); return r; };

  // Recognise idioms anywhere inside expressions: sum/count -> mean, max - min -> range,
  // sqrt(var) -> std, sqrt(sum of squares) -> magnitude, sqrt(sum of squared differences) -> distance,
  // sqrt(a*a + b*b) -> hypotenuse, mean of squared deviations -> variance. Repeats until nothing changes.
  function tidy(ir) {
    let steps = ir.steps.map(s => ({ ...s }));
    let fresh = 0;
    const by = n => steps.find(t => t.out === n);
    const red = (t, fn) => t && t.k === "v" && by(t.n) && by(t.n).op === "reduce" && by(t.n).fn === fn ? by(t.n) : null;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    // a subtree that names a single measure: returns a step to insert, or null
    function idiom(e) {
      let a, b;
      if (e.k === "b" && e.o === "/" && (a = red(e.a, "sum")) && (b = red(e.b, "count"))) {
        let src = a.src; const m = by(src);
        if (a.src === b.src || (m && m.op === "map" && m.src === b.src)) return { op: "reduce", fn: "mean", src };
      }
      if (e.k === "b" && e.o === "-" && (a = red(e.a, "max")) && (b = red(e.b, "min")) && a.src === b.src) return { op: "reduce", fn: "range", src: a.src };
      if (e.k === "f" && e.fn === "sqrt") {
        const inner = e.args[0];
        if ((a = red(inner, "var"))) return { op: "reduce", fn: "std", src: a.src };
        if ((a = red(inner, "sum"))) {
          const m = by(a.src);
          if (m && m.op === "map" && m.e.k === "b" && m.e.o === "*" && m.e.a.k === "x" && m.e.b.k === "x") return { op: "reduce", fn: "norm", src: m.src };
          if (m && m.op === "zip" && m.fn === "map" && m.e.k === "b" && m.e.o === "*" && same(m.e.a, m.e.b) && m.e.a.k === "b" && m.e.a.o === "-" && m.e.a.a.k === "x" && m.e.a.b.k === "y") return { op: "reduce2", fn: "dist", a: m.a, b: m.b };
        }
        if (ir.params.length === 2 && inner.k === "b" && inner.o === "+") {
          const sq = (t, n) => t.k === "b" && t.o === "*" && t.a.k === "v" && t.b.k === "v" && t.a.n === n && t.b.n === n;
          const [p1, p2] = ir.params.map(p => p.name);
          if (sq(inner.a, p1) && sq(inner.b, p2)) return { op: "let", e: { k: "f", fn: "hypot", args: [{ k: "v", n: p1 }, { k: "v", n: p2 }] } };
        }
      }
      return null;
    }
    for (let round = 0; round < 6; round++) {
      let changed = false;
      const out = [];
      for (const s of steps) {
        if (s.op === "let") {
          // a whole step that is an idiom becomes that step
          const whole = idiom(s.e);
          if (whole) { out.push({ ...whole, out: s.out }); changed = true; continue; }
          // an idiom inside an expression is lifted into its own step first
          const lift = e => {
            if (!e || typeof e !== "object" || e.k === "x" || e.k === "y") return e;
            const found = idiom(e);
            if (found) { const n = `${found.fn || "value"}_${++fresh}`; out.push({ ...found, out: n }); changed = true; return { k: "v", n }; }
            const copy = { ...e };
            for (const k of ["a", "b"]) if (copy[k] && typeof copy[k] === "object") copy[k] = lift(copy[k]);
            if (Array.isArray(copy.args)) copy.args = copy.args.map(lift);
            return copy;
          };
          out.push({ ...s, e: lift(s.e) });
          continue;
        }
        // the mean of squared deviations from the mean is the variance
        if (s.op === "reduce" && s.fn === "mean") {
          const m = by(s.src), sq = m && m.op === "map" && m.e;
          if (sq && sq.k === "b" && sq.o === "*" && same(sq.a, sq.b) && sq.a.k === "b" && sq.a.o === "-" && sq.a.a.k === "x" && sq.a.b.k === "v") {
            const mu = by(sq.a.b.n);
            if (mu && mu.op === "reduce" && mu.fn === "mean" && mu.src === m.src) { out.push({ ...s, fn: "var", src: m.src }); changed = true; continue; }
          }
        }
        out.push(s);
      }
      steps = out;
      // keep only what the result needs
      const need = new Set([ir.ret]);
      for (let k = steps.length - 1; k >= 0; k--) if (need.has(steps[k].out)) stepRefs(steps[k]).forEach(n => need.add(n));
      steps = steps.filter(s => need.has(s.out));
      if (!changed) break;
    }
    return { ...ir, steps };
  }

  function toEnglish(ir) {
    ir = tidy(ir);
    const steps = ir.steps;
    const uses = name => steps.filter(s => s.out !== name && stepRefs(s).has(name));
    const operandText = {}; // value name -> "the mean" etc, for measures only used as operands
    const skip = new Set();
    // the list a step sees as "the last list": the running list value just before it
    const lastList = i => { let l = null; for (const p of ir.params) if (p.t === "vec") l = p.name; for (let k = 0; k < i; k++) if (["map", "filter", "zip", "vec"].includes(steps[k].op)) l = steps[k].out; return l; };
    steps.forEach((s, i) => {
      if (s.op !== "reduce" || !STAT[s.fn] || s.out === ir.ret) return;
      const us = uses(s.out);
      if (!us.length) return;
      const asMapOperand = us.every(u => u.op === "map" && u.src === s.src && refs(u.e).has(s.out));
      const sameLength = (a, b) => { let x = a; while (x && x !== b) { const st = steps.find(t => t.out === x); x = st && st.op === "map" ? st.src : null; } return x === b; };
      const asCount = s.fn === "count" && us.every(u => u.op === "let" && refs(u.e).has(s.out) && sameLength(lastList(steps.indexOf(u)), s.src));
      if (asMapOperand || asCount) { operandText[s.out] = STAT[s.fn]; skip.add(s.out); }
    });
    const operand = e => {
      if (e.k === "c") return num(e.v);
      if (e.k === "v" && operandText[e.n]) return operandText[e.n];
      throw new Unreadable("a value that isn't a number or a measure of the list");
    };
    // one-value operations, innermost first: returns the list of verb phrases
    function chain(e, x) {
      const isX = t => JSON.stringify(t) === JSON.stringify(x);
      const free = t => !JSON.stringify(t).includes(JSON.stringify(x));
      if (isX(e)) return [];
      if (e.k === "b" && e.o === "*" && JSON.stringify(e.a) === JSON.stringify(e.b)) return [...chain(e.a, x), "square"];
      if (e.k === "b" && e.o === "*" && e.a.k === "b" && e.a.o === "*" && JSON.stringify(e.a.a) === JSON.stringify(e.a.b) && JSON.stringify(e.a.a) === JSON.stringify(e.b)) return [...chain(e.b, x), "cube"];
      if (e.k === "f" && e.fn === "sqrt") return [...chain(e.args[0], x), "take the square root of"];
      if (e.k === "f" && e.fn === "abs") return [...chain(e.args[0], x), "take the absolute value of"];
      if (e.k === "f" && e.fn === "factorial") return [...chain(e.args[0], x), "find the factorial of"];
      if (e.k === "f" && e.fn === "isprime") return [...chain(e.args[0], x), "check if prime:"];
      if (e.k === "f" && e.fn === "sign") return [...chain(e.args[0], x), "find the sign of"];
      if (e.k === "f" && e.fn === "fib") return [...chain(e.args[0], x), "fibonacci:"];
      if (e.k === "u") return [...chain(e.a, x), "negate"];
      if (e.k === "f" && e.fn === "max" && e.args[0].k === "c" && e.args[1].k === "f" && e.args[1].fn === "min" && e.args[1].args[1].k === "c")
        return [...chain(e.args[1].args[0], x), `clamp between ${num(e.args[0].v)} and ${num(e.args[1].args[1].v)}`];
      if (e.k === "b" && e.o === "==" && e.a.k === "b" && e.a.o === "%" && e.a.b.k === "c" && e.a.b.v === 2 && e.b.k === "c" && e.b.v === 0) return [...chain(e.a.a, x), "check if even:"];
      if (e.k === "b" && free(e.b)) {
        const o = operand(e.b);
        const verb = { "+": `add ${o} to`, "-": `subtract ${o} from`, "*": `multiply by ${o}:`, "/": `divide by ${o}:` }[e.o];
        if (verb) return [...chain(e.a, x), verb];
      }
      if (e.k === "b" && e.o === "+" && free(e.a)) return [...chain(e.b, x), `add ${operand(e.a)} to`];
      if (e.k === "b" && e.o === "*" && free(e.a)) return [...chain(e.b, x), `multiply by ${operand(e.a)}:`];
      throw new Unreadable("an expression I can't put into words yet");
    }
    // a verb phrase applied to "it" or to "each"
    const apply = (verb, target) => (verb.endsWith(" of") || verb.endsWith(" to") || verb.endsWith(" from") ? `${verb} ${target}` : verb.endsWith(":") ? verbTarget(verb.slice(0, -1), target) : `${verb} ${target}`);
    const verbTarget = (v, target) => {
      if (v.startsWith("multiply by ")) return target === "it" ? `multiply it by ${v.slice(12)}` : `multiply each by ${v.slice(12)}`;
      if (v.startsWith("divide by ")) return target === "it" ? `divide it by ${v.slice(10)}` : `divide each by ${v.slice(10)}`;
      if (v === "check if prime") return target === "it" ? "check if it is prime" : "check if each is prime";
      if (v === "check if even") return target === "it" ? "check if it is even" : "check if each is even";
      if (v === "fibonacci") return "find the nth fibonacci number";
      return `${v} ${target}`;
    };

    // inputs
    const names = ir.params.map(p => p.name);
    let inputs;
    if (names.length === 2 && PAIR[names.join(",")]) inputs = PAIR[names.join(",")];
    else if (names.length === 2 && ir.params.every(p => p.t === "vec")) inputs = "two vectors";
    else if (names.length === 2 && ir.params.every(p => p.t === "num")) inputs = "two numbers";
    else if (names.length === 2 && ir.params[0].t === "vec" && ir.params[1].t === "num") inputs = "a list and a value";
    else if (names.length === 1) inputs = NOUN[names[0]] || (ir.params[0].t === "vec" ? "a list of numbers" : "a number");
    else if (names.length === 0) inputs = null;
    else throw new Unreadable("more than two inputs");
    const pairNames = names.length === 2 ? names : null;

    const clauses = [];
    let cur = names.length === 1 ? names[0] : null; // the running value
    let pairCur = pairNames ? [...pairNames] : null;
    for (const s of steps) {
      if (skip.has(s.out)) continue;
      if (s.op === "let") {
        const e = s.e;
        // a pair: both inputs combined
        if (pairCur && e.k === "b" && e.a.k === "v" && e.b.k === "v" && e.a.n === pairCur[0] && e.b.n === pairCur[1]) {
          clauses.push({ "+": "add them", "-": "subtract the second from the first", "*": "multiply them", "/": "divide the first by the second", "==": "check if they are equal" }[e.o]);
          pairCur = null; cur = s.out; continue;
        }
        if (pairCur && e.k === "f" && ["gcd", "lcm", "hypot", "max"].includes(e.fn) && e.args.every((a, i) => a.k === "v" && a.n === pairCur[i])) {
          clauses.push({ gcd: "find their greatest common divisor", lcm: "find their least common multiple", hypot: "find the hypotenuse", max: "find the largest" }[e.fn]);
          pairCur = null; cur = s.out; continue;
        }
        if (pairCur && e.k === "b" && e.o === "/" && e.b.k === "c" && e.b.v === 2 && e.a.k === "b" && e.a.o === "+" && e.a.a.n === pairCur[0] && e.a.b.n === pairCur[1]) {
          clauses.push("find their average"); pairCur = null; cur = s.out; continue;
        }
        // a pair: each input transformed the same way ("square each")
        if (pairCur && e.k !== "v" && refs(e).has(pairCur[0]) && !refs(e).has(pairCur[1])) {
          const swap = t => (t && typeof t === "object" ? (t.k === "v" && t.n === pairCur[0] ? { k: "v", n: pairCur[1] } : Array.isArray(t) ? t.map(swap) : Object.fromEntries(Object.entries(t).map(([k, v]) => [k, swap(v)]))) : t);
          const twin = steps.find(t => t.op === "let" && t !== s && JSON.stringify(t.e) === JSON.stringify(swap(e)));
          if (twin) {
            chain(e, { k: "v", n: pairCur[0] }).forEach(v => clauses.push(apply(v, "each")));
            skip.add(twin.out); pairCur = [s.out, twin.out]; continue;
          }
        }
        if (pairCur) {
          const isPairOp = t => t && t.k === "b" && t.a.k === "v" && t.b.k === "v" && t.a.n === pairCur[0] && t.b.n === pairCur[1] && ["+", "-", "*", "/"].includes(t.o);
          const find = t => (isPairOp(t) ? t : t && typeof t === "object" ? ["a", "b"].map(k => find(t[k])).find(Boolean) || (t.args || []).map(find).find(Boolean) : null);
          const inner = find(e);
          if (inner && inner !== e) {
            clauses.push({ "+": "add them", "-": "subtract the second from the first", "*": "multiply them", "/": "divide the first by the second" }[inner.o]);
            pairCur = null;
            chain(e, inner).forEach(v => clauses.push(apply(v, "it")));
            cur = s.out; continue;
          }
        }
        if (e.k === "f" && (e.fn === "sumto" || e.fn === "prodto") && e.args[0].k === "c" && e.args[1].k === "v" && e.args[1].n === cur) {
          clauses.push(`${e.fn === "sumto" ? "add up" : "multiply"} all the numbers from ${num(e.args[0].v)} to it`); cur = s.out; continue;
        }
        if (cur === null) throw new Unreadable("a calculation that doesn't follow from the value before it");
        chain(e, { k: "v", n: cur }).forEach(v => clauses.push(apply(v, "it")));
        cur = s.out; continue;
      }
      if (s.op === "map") {
        if (s.src !== cur) throw new Unreadable("a step that works on an earlier value");
        const made = n => steps.find(t => t.out === n);
        const e = s.e, sv = (t, fn) => t && t.k === "v" && made(t.n) && made(t.n).op === "reduce" && made(t.n).fn === fn && made(t.n).src === s.src;
        if (e.k === "b" && e.o === "/" && e.a.k === "b" && e.a.o === "-" && e.a.a.k === "x" && sv(e.a.b, "min") && e.b.k === "b" && e.b.o === "-" && sv(e.b.a, "max") && sv(e.b.b, "min")) {
          clauses.push("normalize them"); cur = s.out; continue;
        }
        if (e.k === "b" && e.o === "/" && e.a.k === "b" && e.a.o === "-" && e.a.a.k === "x" && sv(e.a.b, "mean") && sv(e.b, "std")) {
          clauses.push("standardize them"); cur = s.out; continue;
        }
        chain(s.e, { k: "x" }).forEach(v => clauses.push(apply(v, "each")));
        cur = s.out; continue;
      }
      if (s.op === "filter") {
        if (s.src !== cur) throw new Unreadable("a step that works on an earlier value");
        const e = s.e;
        if (e.k === "b" && e.a.k === "x" && e.b.k === "c" && CMP[e.o]) clauses.push(`keep the ones ${CMP[e.o]} ${num(e.b.v)}`);
        else if (e.k === "b" && e.o === "==" && e.a.k === "b" && e.a.o === "%" && e.b.v === 0) clauses.push("keep the even ones");
        else if (e.k === "b" && e.o === "!=" && e.a.k === "b" && e.a.o === "%" && e.b.v === 0) clauses.push("keep the odd ones");
        else throw new Unreadable("a filter I can't put into words yet");
        cur = s.out; continue;
      }
      if (s.op === "reduce") {
        if (s.src !== cur) throw new Unreadable("a step that works on an earlier value");
        clauses.push(REDUCE[s.fn]); cur = s.out; continue;
      }
      if (s.op === "reduce2") {
        if (!pairCur || s.a !== pairCur[0] || s.b !== pairCur[1]) throw new Unreadable("a pair step on earlier values");
        clauses.push(s.fn === "dot" ? "find their dot product" : "find the distance between them"); pairCur = null; cur = s.out; continue;
      }
      if (s.op === "zip") {
        if (!pairCur || s.a !== pairCur[0] || s.b !== pairCur[1]) throw new Unreadable("a pair step on earlier values");
        if (s.fn === "concat") clauses.push("combine them");
        else if (s.e.k === "b" && s.e.o === "*" && s.e.a.k === "x" && s.e.b.k === "y") clauses.push("multiply them element by element");
        else if (s.e.k === "b" && s.e.o === "-" && s.e.a.k === "x" && s.e.b.k === "y") clauses.push("subtract them");
        else throw new Unreadable("a pairing I can't put into words yet");
        pairCur = null; cur = s.out; continue;
      }
      if (s.op === "vec") {
        if (s.src !== cur) throw new Unreadable("a step that works on an earlier value");
        clauses.push(VEC[s.fn](s.k)); cur = s.out; continue;
      }
      throw new Unreadable(s.op);
    }
    if (cur !== ir.ret) throw new Unreadable("a result that isn't the last value computed");
    if (!clauses.length) throw new Unreadable("a function that does nothing");
    const all = inputs ? [`Take ${inputs}`, ...clauses] : clauses;
    const body = all.length > 2 ? all.slice(0, -1).join(", ") + ", and " + all[all.length - 1] : all.join(" and ");
    return body[0].toUpperCase() + body.slice(1) + ".";
  }

  // ---------- a subset of Python -> neutral form ----------
  function tokenize(src) {
    const out = [];
    const re = /\s*(?:(\d+\.\d*|\d*\.\d+|\d+)|([A-Za-z_]\w*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\*\*|\/\/|==|!=|<=|>=|\+=|-=|\*=|\/=|[-+*\/%<>=()[\]{},.:]))/y;
    let m;
    while (re.lastIndex < src.length) {
      const at = re.lastIndex;
      if (!(m = re.exec(src))) { if (/^\s*$/.test(src.slice(at))) break; throw new Unreadable(`I can't read "${src.slice(at).trim().slice(0, 12)}"`); }
      if (m[1]) out.push({ t: "num", v: +m[1] });
      else if (m[2]) out.push({ t: "name", v: m[2] });
      else if (m[3]) out.push({ t: "str", v: m[3] });
      else out.push({ t: "op", v: m[4] });
    }
    return out;
  }
  // expressions as plain trees
  function parseExpr(tokens) {
    let i = 0;
    const peek = v => tokens[i] && tokens[i].v === v;
    const eat = v => { if (!peek(v)) throw new Unreadable(`expected "${v}"`); return tokens[i++]; };
    const PREC = { or: 1, and: 2, not: 3, "==": 4, "!=": 4, "<": 4, ">": 4, "<=": 4, ">=": 4, in: 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6, "//": 6, "**": 8 };
    function primary() {
      const t = tokens[i++];
      if (!t) throw new Unreadable("an expression ends too early");
      let e;
      if (t.t === "num") e = { k: "num", v: t.v };
      else if (t.t === "str") e = { k: "str", v: t.v };
      else if (t.t === "name") e = { k: "name", v: t.v };
      else if (t.v === "-") return { k: "neg", a: unary() };
      else if (t.v === "(") {
        const inner = expr(0);
        if (peek("for")) { const g = comp(inner); eat(")"); e = g; } else { eat(")"); e = inner; }
      } else if (t.v === "[") {
        if (peek("]")) { i++; e = { k: "list", items: [] }; }
        else {
          const first = expr(0);
          if (peek("for")) { e = comp(first); eat("]"); }
          else { const items = [first]; while (peek(",")) { i++; if (peek("]")) break; items.push(expr(0)); } eat("]"); e = { k: "list", items }; }
        }
      } else throw new Unreadable(`I can't read "${t.v}"`);
      // calls, attributes, subscripts
      for (;;) {
        if (peek("(")) {
          i++; const args = [], kw = {};
          while (!peek(")")) {
            if (peek("*")) { i++; args.push({ k: "star", a: expr(0) }); }
            else if (tokens[i].t === "name" && tokens[i + 1] && tokens[i + 1].v === "=") { const k = tokens[i].v; i += 2; kw[k] = expr(0); }
            else { const a = expr(0); args.push(peek("for") ? comp(a) : a); }
            if (peek(",")) i++;
          }
          eat(")"); e = { k: "call", f: e, args, kw };
        } else if (peek(".")) { i++; e = { k: "attr", a: e, name: tokens[i++].v }; }
        else if (peek("[")) {
          i++;
          const parts = [null, null, null]; let slot = 0, slice = false;
          while (!peek("]")) { if (peek(":")) { i++; slot++; slice = true; continue; } parts[slot] = expr(0); }
          eat("]"); e = slice ? { k: "slice", a: e, lo: parts[0], hi: parts[1], step: parts[2] } : { k: "index", a: e, i: parts[0] };
        } else break;
      }
      return e;
    }
    function unary() { if (peek("-")) { i++; return { k: "neg", a: unary() }; } if (peek("not")) { i++; return { k: "not", a: unary() }; } return primary(); }
    function expr(min) {
      let left = unary();
      for (;;) {
        const t = tokens[i];
        if (!t) break;
        if (t.v === "if" && min === 0 && tokens.some((z, k) => k > i && z.v === "else")) { i++; const c = expr(1); eat("else"); const other = expr(0); left = { k: "ifexp", c, a: left, b: other }; continue; }
        const p = PREC[t.v];
        if (!p || p < min || t.v === "not") break;
        i++;
        const right = expr(t.v === "**" ? p : p + 1);
        left = { k: "bin", o: t.v, a: left, b: right };
      }
      return left;
    }
    function comp(body) {
      eat("for"); let v = tokens[i++].v;
      if (peek(",")) { i++; v = [v, tokens[i++].v]; }
      eat("in");
      const src = expr(1);
      let cond = null;
      if (peek("if")) { i++; cond = expr(1); }
      return { k: "comp", body, v, src, cond };
    }
    const e = expr(0);
    if (i < tokens.length) throw new Unreadable(`I can't read "${tokens[i].v}" here`);
    return e;
  }

  // split "a, b(c, d), e" at top-level commas
  function splitTop(s) {
    const out = []; let depth = 0, cur = "";
    for (const ch of s) {
      if ("([{".includes(ch)) depth++;
      if (")]}".includes(ch)) depth--;
      if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function fromPython(source) {
    const lines = source.replace(/\t/g, "    ").split("\n").map(l => l.replace(/#.*/, "")).filter(l => l.trim() && !/^\s*(import|from)\s/.test(l));
    const def = lines.findIndex(l => /^\s*def\s/.test(l));
    if (def < 0) throw new Unreadable("I need a function: def name(...):");
    const head = lines[def].match(/def\s+(\w+)\s*\(([^)]*)\)\s*(?:->[^:]*)?:\s*(.*)$/);
    if (!head) throw new Unreadable("I can't read the def line");
    const fname = head[1];
    const params = head[2].split(",").map(p => p.trim().split(/[:=]/)[0].trim()).filter(Boolean);
    const body = lines.slice(def + 1);
    if (head[3].trim()) body.unshift("    " + head[3].trim());
    const indent = l => l.match(/^\s*/)[0].length;
    const base = body.length ? indent(body[0]) : 0;

    // the builder: Python expressions become IR steps over named values
    const steps = [], env = {}, kinds = {};
    let tmp = 0;
    const fresh = hint => `${hint}${tmp++ ? "_" + tmp : ""}`.replace(/\W/g, "_");
    const out = (step, hint, kind) => { step.out = fresh(hint); steps.push(step); kinds[step.out] = kind; return { k: "v", n: step.out, kind }; };
    for (const p of params) kinds[p] = "num";
    // which parameters are lists: used where a list goes
    const listy = new Set();
    const scan = (e, inListPos) => {
      if (!e || typeof e !== "object") return;
      if (e.k === "name" && inListPos && params.includes(e.v)) listy.add(e.v);
      if (e.k === "comp") { scan(e.src, true); scan(e.body); scan(e.cond); return; }
      if (e.k === "call") {
        const n = e.f.k === "name" ? e.f.v : e.f.k === "attr" ? e.f.name : "";
        const listArg = ["sum", "len", "max", "min", "sorted", "mean", "median", "pvariance", "pstdev", "prod", "fsum", "list", "set", "reversed", "dist", "fromkeys", "accumulate", "zip"].includes(n);
        e.args.forEach(a => scan(a.k === "star" ? a.a : a, listArg && (a.k !== "star" ? true : true)));
        if (e.f.k === "attr") scan(e.f.a, ["index", "count"].includes(e.f.name));
        return;
      }
      if (e.k === "slice" || e.k === "index") { scan(e.a, true); scan(e.lo); scan(e.hi); scan(e.i); return; }
      if (e.k === "bin" && e.o === "+" && (inListPos || e.a.k === "list" || e.b.k === "list")) { scan(e.a, true); scan(e.b, true); return; }
      for (const v of Object.values(e)) if (v && typeof v === "object") Array.isArray(v) ? v.forEach(z => scan(z)) : scan(v);
    };
    const parsed = [];
    for (let k = 0; k < body.length; k++) {
      const l = body[k], t = l.trim();
      if (indent(l) < base) break;
      if (indent(l) > base) continue; // handled with its loop
      parsed.push({ line: t, k });
    }
    for (const { line } of parsed) { const m = line.match(/^(?:return|[\w, ]+\s*[+\-*/]?=)\s*(.*)$/); if (m && !/^for\s/.test(line)) try { scan(parseExpr(tokenize(m[1]))); } catch (e) { /* reported later */ } }
    for (const { line, k } of parsed) {
      const f = line.match(/^for\s+(\w+)\s+in\s+(.+):$/);
      if (f) { const inner = body.slice(k + 1).filter(l => indent(l) > base); inner.forEach(l => { const m = l.trim().match(/^[\w]+\s*[+\-*/]?=\s*(.*)$/); if (m) try { scan(parseExpr(tokenize(m[1]))); } catch (e) {} }); try { scan(parseExpr(tokenize(f[2])), true); } catch (e) {} }
    }
    for (const p of params) kinds[p] = listy.has(p) ? "vec" : "num";

    const asVal = e => (e.kind ? e : null);
    // expression over the element x (for maps and filters): returns an IR expression, or null if it isn't one
    function elem(e, x, y) {
      switch (e.k) {
        case "num": return { k: "c", v: e.v };
        case "name": if (e.v === x) return { k: "x" }; if (y && e.v === y) return { k: "y" }; if (env[e.v] && env[e.v].kind !== "vec") return { k: "v", n: env[e.v].n }; return null;
        case "neg": { const a = elem(e.a, x, y); return a && { k: "u", o: "neg", a }; }
        case "bin": {
          if (e.o === "**" && e.b.k === "num" && (e.b.v === 2 || e.b.v === 3)) { const a = elem(e.a, x, y); return a && (e.b.v === 2 ? { k: "b", o: "*", a, b: a } : { k: "b", o: "*", a: { k: "b", o: "*", a, b: a }, b: a }); }
          if (e.o === "**" && e.b.k === "num" && e.b.v === 0.5) { const a = elem(e.a, x, y); return a && { k: "f", fn: "sqrt", args: [a] }; }
          const a = elem(e.a, x, y), b = elem(e.b, x, y);
          if (!a || !b || !["+", "-", "*", "/", "%", "==", "!=", "<", ">", "<=", ">="].includes(e.o)) return null;
          return { k: "b", o: e.o, a, b };
        }
        case "call": {
          const n = callName(e);
          const args = e.args.map(a => elem(a, x, y));
          if (args.some(a => !a)) {
            if (!VALUE_CALLS.has(n)) return null;
            const v = value(e); return v && v.kind !== "vec" ? { k: "v", n: v.n } : null;
          }
          if (n === "sqrt") return { k: "f", fn: "sqrt", args };
          if (n === "abs" || n === "fabs") return { k: "f", fn: "abs", args };
          if (n === "max" || n === "min") return args.length === 2 ? { k: "f", fn: n, args } : null;
          if (n === "hypot" && args.length === 2) return { k: "f", fn: "hypot", args };
          if (n === "factorial") return { k: "f", fn: "factorial", args };
          if (n === "gcd" || n === "lcm") return { k: "f", fn: n, args };
          return null;
        }
      }
      if (e.k === "slice" || e.k === "index" || e.k === "comp") { const v = value(e); return v && v.kind !== "vec" ? { k: "v", n: v.n } : null; }
      return null;
    }
    const VALUE_CALLS = new Set(["sum", "fsum", "len", "mean", "fmean", "median", "pvariance", "pstdev", "prod", "max", "min", "dist", "hypot", "index", "fib"]);
    const callName = e => (e.f.k === "name" ? e.f.v : e.f.k === "attr" ? e.f.name : "");
    // a value: returns {k:"v", n, kind}
    function value(e) {
      if (e.k === "name") { if (env[e.v]) return env[e.v]; throw new Unreadable(`"${e.v}" isn't defined`); }
      if (e.k === "num") return out({ op: "let", e: { k: "c", v: e.v } }, "constant", "num");
      if (e.k === "comp" && Array.isArray(e.v)) {
        if (e.src.k !== "call" || callName(e.src) !== "zip" || e.src.args.length !== 2 || e.cond) throw new Unreadable("a loop over pairs I can't follow");
        const a = value(e.src.args[0]), b = value(e.src.args[1]);
        const f = elem(e.body, e.v[0], e.v[1]);
        if (!f) throw new Unreadable("a pairwise expression I can't follow");
        return out({ op: "zip", fn: "map", e: f, a: a.n, b: b.n }, "pairwise", "vec");
      }
      if (e.k === "comp") {
        let src = value(e.src);
        if (src.kind !== "vec") throw new Unreadable("a loop over something that isn't a list");
        if (e.cond) { const c = elem(e.cond, e.v); if (!c) throw new Unreadable("a condition I can't follow"); src = out({ op: "filter", src: src.n, e: c }, "kept", "vec"); }
        const b = elem(e.body, e.v);
        if (!b) throw new Unreadable("a list expression I can't follow");
        if (b.k === "x") return src;
        return out({ op: "map", src: src.n, e: b }, "mapped", "vec");
      }
      if (e.k === "slice") {
        const s = value(e.a);
        if (!e.lo && !e.hi && e.step && e.step.k === "neg" && e.step.a.v === 1) return out({ op: "vec", fn: "reverse", src: s.n }, "reversed", "vec");
        if (!e.lo && e.hi && e.hi.k === "num" && !e.step) return out({ op: "vec", fn: "take", k: e.hi.v, src: s.n }, "first", "vec");
        throw new Unreadable("a slice I can't put into words");
      }
      if (e.k === "index") {
        const s = value(e.a);
        if (e.i.k === "num" && e.i.v === 0) return out({ op: "reduce", fn: "first", src: s.n }, "first", "num");
        if (e.i.k === "neg" && e.i.a.v === 1) return out({ op: "reduce", fn: "last", src: s.n }, "last", "num");
        if (e.i.k === "bin" && e.i.o === "-" && e.i.b.k === "num" && e.i.b.v === 1 && e.i.a.k === "call" && callName(e.i.a) === "len") return out({ op: "reduce", fn: "last", src: s.n }, "last", "num");
        throw new Unreadable("an index I can't put into words");
      }
      if (e.k === "call") {
        const n = callName(e);
        const one = () => { if (e.args.length !== 1) throw new Unreadable(`${n} with ${e.args.length} arguments`); const v = value(e.args[0].k === "star" ? e.args[0].a : e.args[0]); return v; };
        const RED = { sum: "sum", fsum: "sum", len: "count", mean: "mean", fmean: "mean", median: "median", pvariance: "var", pstdev: "std", prod: "prod" };
        if (RED[n]) { const v = one(); if (v.kind !== "vec") throw new Unreadable(`${n} of something that isn't a list`); return out({ op: "reduce", fn: RED[n], src: v.n }, { count: "count", var: "variance", std: "deviation", prod: "product", sum: "total" }[RED[n]] || RED[n], RED[n] === "count" ? "num" : "num"); }
        if ((n === "max" || n === "min") && e.args.length === 1 && !e.kw.key) { const v = one(); return out({ op: "reduce", fn: n, src: v.n }, n === "max" ? "largest" : "smallest", "num"); }
        if (n === "sorted") { const v = one(); const desc = e.kw.reverse && e.kw.reverse.v === "True"; return out({ op: "vec", fn: desc ? "sortdesc" : "sort", src: v.n }, "ordered", "vec"); }
        if (n === "list" && e.args[0] && e.args[0].k === "call" && callName(e.args[0]) === "reversed") return out({ op: "vec", fn: "reverse", src: value(e.args[0].args[0]).n }, "reversed", "vec");
        if (n === "list" && e.args[0] && e.args[0].k === "call" && callName(e.args[0]) === "accumulate") return out({ op: "vec", fn: "cumsum", src: value(e.args[0].args[0]).n }, "running", "vec");
        if (n === "list" && e.args[0] && e.args[0].k === "call" && callName(e.args[0]) === "fromkeys") return out({ op: "vec", fn: "dedupe", src: value(e.args[0].args[0]).n }, "unique", "vec");
        if (n === "hypot" && e.args.length === 1 && e.args[0].k === "star") return out({ op: "reduce", fn: "norm", src: value(e.args[0].a).n }, "magnitude", "num");
        if (n === "dist") return out({ op: "reduce2", fn: "dist", a: value(e.args[0]).n, b: value(e.args[1]).n }, "distance", "num");
        if (n === "index" && e.f.k === "attr" && e.args[0] && e.args[0].k === "call" && callName(e.args[0]) === "max") return out({ op: "reduce", fn: "argmax", src: value(e.f.a).n }, "position", "num");
        if (n === "fib") return out({ op: "let", e: { k: "f", fn: "fib", args: [{ k: "v", n: value(e.args[0]).n }] } }, "fibonacci", "num");
        // anything else must be a one-value expression
      }
      if (e.k === "bin" && e.o === "+" && (asType(e.a) === "vec" || asType(e.b) === "vec")) {
        const a = value(e.a), b = value(e.b);
        return out({ op: "zip", fn: "concat", a: a.n, b: b.n }, "combined", "vec");
      }
      const scalar = elem(e, null);
      if (!scalar) throw new Unreadable("an expression I can't follow");
      if (scalar.k === "v") return { k: "v", n: scalar.n, kind: kinds[scalar.n] };
      return out({ op: "let", e: scalar }, "value", "num");
    }
    const asType = e => (e.k === "name" && env[e.v] ? env[e.v].kind : e.k === "list" || e.k === "comp" ? "vec" : e.k === "call" && ["sorted", "list"].includes(callName(e)) ? "vec" : "num");

    for (const p of params) env[p] = { k: "v", n: p, kind: kinds[p] };
    let ret = null;
    for (let idx = 0; idx < parsed.length; idx++) {
      const { line, k } = parsed[idx];
      let m;
      if ((m = line.match(/^return\s+(.+)$/))) {
        const e = parseExpr(tokenize(m[1]));
        if (e.k === "ifexp" && e.c.k === "bin" && e.c.o === "<=" && e.c.a.k === "call" && callName(e.c.a) === "len") throw new Unreadable("a conditional result");
        ret = value(e);
        break;
      }
      // accumulator loop: acc = 0 / 1 / [] ... for x in src: acc += e  (or acc *= e, acc.append(e))
      const r = line.match(/^for\s+(\w+)\s+in\s+range\((.+)\):$/);
      if (r) {
        const args = splitTop(r[2]).map(a => parseExpr(tokenize(a)));
        const inner = body.slice(k + 1).filter((l, j) => indent(l) > base && body.slice(k + 1, k + 1 + j).every(z => indent(z) > base)).map(l => l.trim());
        const acc = inner.length === 1 && (inner[0].match(/^(\w+)\s*(\+=|\*=)\s*(\w+)$/) || inner[0].match(/^(\w+)\s*=\s*\1\s*([+*])\s*(\w+)$/));
        if (!acc || acc[3] !== r[1] || !env[acc[1]] || env[acc[1]].init === undefined) throw new Unreadable(`a loop I can't put into words: ${inner[0] || ""}`);
        const [lo, hiPlus] = args.length === 1 ? [{ k: "num", v: 0 }, args[0]] : args;
        // range(lo, n + 1) runs lo..n
        if (lo.k !== "num" || hiPlus.k !== "bin" || hiPlus.o !== "+" || hiPlus.b.k !== "num" || hiPlus.b.v !== 1) throw new Unreadable("a range I can't put into words");
        const hi = elem(hiPlus.a, null);
        const op = acc[2][0], init = env[acc[1]].init;
        let from = lo.v;
        // the starting value of the accumulator can stand in for the first term: 1 * 2 * ... = 1 * 1 * 2 * ...
        if (op === "*" && init === 1 && from === 2) from = 1;
        if (op === "+" && init === 0 && from === 0) from = 1;
        if ((op === "*" && init !== 1) || (op === "+" && init !== 0)) throw new Unreadable("an accumulator that doesn't start at 0 or 1");
        env[acc[1]] = out({ op: "let", e: { k: "f", fn: op === "*" ? "prodto" : "sumto", args: [{ k: "c", v: from }, hi] } }, acc[1], "num");
        continue;
      }
      if ((m = line.match(/^for\s+(\w+)\s+in\s+(.+):$/))) {
        const v = m[1], src = value(parseExpr(tokenize(m[2])));
        const inner = body.slice(k + 1).filter((l, j) => indent(l) > base && body.slice(k + 1, k + 1 + j).every(z => indent(z) > base)).map(l => l.trim());
        if (inner.length !== 1) throw new Unreadable("a loop with more than one statement");
        const a = inner[0].match(/^(\w+)\s*(\+=|\*=)\s*(.+)$/) || inner[0].match(/^(\w+)\s*=\s*\1\s*([+*])\s*(.+)$/);
        if (!a || !env[a[1]] || env[a[1]].init === undefined) throw new Unreadable(`a loop I can't put into words: ${inner[0]}`);
        const op = a[2][0], init = env[a[1]].init;
        if ((op === "+" && init !== 0) || (op === "*" && init !== 1)) throw new Unreadable("an accumulator that doesn't start at 0 or 1");
        const b = elem(parseExpr(tokenize(a[3])), v);
        if (!b) throw new Unreadable("a loop body I can't follow");
        const mapped = b.k === "x" ? src : out({ op: "map", src: src.n, e: b }, "mapped", "vec");
        env[a[1]] = out({ op: "reduce", fn: op === "+" ? "sum" : "prod", src: mapped.n }, a[1], "num");
        continue;
      }
      if ((m = line.match(/^(\w+(?:\s*,\s*\w+)+)\s*=\s*(.+)$/))) {
        const names = m[1].split(",").map(x => x.trim());
        const rhs = splitTop(m[2]);
        if (rhs.length !== names.length) throw new Unreadable(`I can't put this line into words: ${line}`);
        const vals = rhs.map(r => { const e = parseExpr(tokenize(r)); return e.k === "num" ? { ...value(e), init: e.v } : value(e); });
        names.forEach((n, j) => (env[n] = vals[j].kind ? vals[j] : { ...vals[j], kind: kinds[vals[j].n] }));
        continue;
      }
      if ((m = line.match(/^(\w+)\s*=\s*(.+)$/))) {
        const e = parseExpr(tokenize(m[2]));
        if (e.k === "num") { env[m[1]] = { ...value(e), init: e.v }; continue; }
        const v = value(e);
        env[m[1]] = v.kind ? v : { ...v, kind: kinds[v.n] };
        continue;
      }
      throw new Unreadable(`I can't put this line into words: ${line}`);
    }
    if (!ret) throw new Unreadable("the function doesn't return a value");
    if (ret.n in env && params.includes(ret.n)) throw new Unreadable("the function returns its input unchanged");
    // drop constants that were only folded into expressions
    const used = new Set([ret.n]);
    for (let k = steps.length - 1; k >= 0; k--) if (used.has(steps[k].out)) JSON.stringify(steps[k]).replace(/"(?:n|src|a|b)":"(\w+)"/g, (_, n) => used.add(n));
    const kept = steps.filter(s => used.has(s.out));
    return { name: fname, params: params.map(p => ({ name: p, t: kinds[p] })), steps: kept, ret: ret.n };
  }

  // phrases this module writes, offered as suggestions when a clause isn't understood
  const VOCAB = [...Object.values(REDUCE), ...Object.values(VEC).map(f => f(3)), "square each", "take the square root", "take the absolute value of each",
    "keep the ones greater than 0", "keep the even ones", "keep the odd ones", "add them", "multiply them", "find their average",
    "divide the first by the second", "find their greatest common divisor", "find the hypotenuse", "find their dot product",
    "find the distance between them", "multiply them element by element", "combine them", "normalize them", "standardize them"];
  const Decompile = { toEnglish, fromPython, Unreadable, VOCAB };
  if (typeof module !== "undefined" && module.exports) module.exports = Decompile;
  else root.EngDecompile = Decompile;
})(typeof window !== "undefined" ? window : globalThis);
