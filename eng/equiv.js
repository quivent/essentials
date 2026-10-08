// Are two Eng sentences the same program?
//
// canonical(ir) rewrites a program's neutral form into one normal-form tree: values are inlined
// from the result backwards, maps over maps are fused, derived measures are spelled out (mean as
// sum / count, range as max - min, magnitude as the root of a sum of squares), constants are folded
// and the operands of + and * are put in a fixed order. Equal normal forms are a proof that two
// sentences compute the same thing, over real numbers (and assuming lists aren't empty). Different normal forms prove nothing on
// their own, so compare() then tries random inputs: a disagreement is a counterexample.
(function (root) {
  "use strict";

  const X = { k: "x" };
  const C = v => ({ k: "c", v });
  const B = (o, a, b) => ({ k: "b", o, a, b });
  const F = (fn, ...args) => ({ k: "f", fn, args });
  const SQ = e => B("*", e, e);

  // ---------- from steps to one tree ----------
  function tree(ir) {
    const steps = Object.fromEntries(ir.steps.map(s => [s.out, s]));
    const params = Object.fromEntries(ir.params.map((p, i) => [p.name, { k: "p", i, t: p.t }]));
    const memo = {};
    const val = name => {
      if (params[name]) return params[name];
      if (memo[name]) return memo[name];
      const s = steps[name];
      if (!s) throw new Error(`unknown value ${name}`);
      const ex = e => sub(e);
      let t;
      if (s.op === "let") t = ex(s.e);
      else if (s.op === "map") t = { k: "map", s: val(s.src), f: ex(s.e) };
      else if (s.op === "filter") t = { k: "filter", s: val(s.src), f: ex(s.e) };
      else if (s.op === "zip") t = s.fn === "concat" ? { k: "vec", fn: "concat", s: [val(s.a), val(s.b)] } : { k: "zip", a: val(s.a), b: val(s.b), f: ex(s.e) };
      else if (s.op === "reduce") t = { k: "red", fn: s.fn, s: val(s.src) };
      else if (s.op === "reduce2") t = { k: "red2", fn: s.fn, a: val(s.a), b: val(s.b) };
      else if (s.op === "vec") t = { k: "vec", fn: s.fn, n: s.k, s: [val(s.src)] };
      return (memo[name] = t);
    };
    const sub = e => {
      if (!e) return e;
      if (e.k === "v") return val(e.n);
      if (e.k === "b") return B(e.o, sub(e.a), sub(e.b));
      if (e.k === "u") return { k: "u", o: e.o, a: sub(e.a) };
      if (e.k === "f") return F(e.fn, ...e.args.map(sub));
      return e;
    };
    return val(ir.ret);
  }

  // ---------- rewriting to normal form ----------
  const str = t => JSON.stringify(sortKeys(t));
  const sortKeys = t => (Array.isArray(t) ? t.map(sortKeys) : t && typeof t === "object" ? Object.fromEntries(Object.keys(t).sort().map(k => [k, sortKeys(t[k])])) : t);
  const replaceX = (e, by, byY) => {
    if (!e || typeof e !== "object") return e;
    if (e.k === "x") return by;
    if (e.k === "y" && byY) return byY;
    if (["map", "filter", "zip", "red", "red2", "vec"].includes(e.k)) return e; // inner lists keep their own x
    const out = {};
    for (const [k, v] of Object.entries(e)) out[k] = Array.isArray(v) ? v.map(z => replaceX(z, by, byY)) : replaceX(v, by, byY);
    return out;
  };
  function norm(t) {
    if (!t || typeof t !== "object") return t;
    // normalize children first
    let n = {};
    for (const [k, v] of Object.entries(t)) n[k] = Array.isArray(v) ? v.map(norm) : norm(v);
    switch (n.k) {
      case "map":
        if (n.s.k === "map") return norm({ k: "map", s: n.s.s, f: replaceX(n.f, n.s.f) });
        if (n.s.k === "zip") return norm({ k: "zip", a: n.s.a, b: n.s.b, f: replaceX(n.f, n.s.f) });
        if (n.f.k === "x") return n.s;
        return n;
      case "red":
        if (n.fn === "mean") return norm(B("/", { k: "red", fn: "sum", s: n.s }, { k: "red", fn: "count", s: n.s }));
        if (n.fn === "range") return norm(B("-", { k: "red", fn: "max", s: n.s }, { k: "red", fn: "min", s: n.s }));
        if (n.fn === "std") return norm(F("sqrt", { k: "red", fn: "var", s: n.s }));
        if (n.fn === "norm") return norm(F("sqrt", { k: "red", fn: "sum", s: { k: "map", s: n.s, f: SQ(X) } }));
        if (n.fn === "var") {
          const mean = B("/", { k: "red", fn: "sum", s: n.s }, { k: "red", fn: "count", s: n.s });
          return norm(B("/", { k: "red", fn: "sum", s: { k: "map", s: n.s, f: SQ(B("-", X, mean)) } }, { k: "red", fn: "count", s: n.s }));
        }
        if (n.fn === "count" && n.s.k === "map") return norm({ k: "red", fn: "count", s: n.s.s });
        if (n.s.k === "map" && (n.fn === "max" || n.fn === "min" || n.fn === "sum")) {
          const { s: inner, f } = n.s;
          const parts = f.k === "b" && f.o === "+" ? flat(f, "+") : [f];
          const free = parts.filter(t => !hasX(t)), withX = parts.filter(hasX);
          // max(x + k) = max(x) + k, and the same for min; sum(x + k) = sum(x) + k * count
          if (free.length && withX.length) {
            const rest = norm({ k: "red", fn: n.fn, s: { k: "map", s: inner, f: withX.reduce((p, q) => B("+", p, q)) } });
            const k = free.reduce((p, q) => B("+", p, q));
            return norm(B("+", rest, n.fn === "sum" ? B("*", k, { k: "red", fn: "count", s: inner }) : k));
          }
          // sum(a + b) = sum(a) + sum(b)
          if (n.fn === "sum" && withX.length > 1) return norm(withX.map(t => ({ k: "red", fn: "sum", s: { k: "map", s: inner, f: t } })).reduce((p, q) => B("+", p, q)));
          // a positive constant factor comes out of max, min and sum
          if (f.k === "b" && f.o === "*") {
            const fs = flat(f, "*"), c = fs.filter(t => t.k === "c"), xs = fs.filter(t => t.k !== "c");
            if (c.length === 1 && xs.length && (n.fn === "sum" || c[0].v > 0)) return norm(B("*", { k: "red", fn: n.fn, s: { k: "map", s: inner, f: xs.reduce((p, q) => B("*", p, q)) } }, c[0]));
          }
        }
        return n;
      case "red2":
        if (n.fn === "dot") return norm({ k: "red", fn: "sum", s: { k: "zip", a: n.a, b: n.b, f: B("*", X, { k: "y" }) } });
        if (n.fn === "dist") return norm(F("sqrt", { k: "red", fn: "sum", s: { k: "zip", a: n.a, b: n.b, f: SQ(B("-", X, { k: "y" })) } }));
        return n;
      case "f":
        if (n.fn === "factorial") return norm(F("prodto", C(1), n.args[0]));
        if (n.fn === "hypot") return norm(F("sqrt", B("+", SQ(n.args[0]), SQ(n.args[1]))));
        if (n.args.every(a => a.k === "c")) { const v = { sqrt: Math.sqrt, abs: Math.abs, max: Math.max, min: Math.min }[n.fn]; if (v) return C(v(...n.args.map(a => a.v))); }
        return n;
      case "u":
        if (n.a.k === "c") return C(-n.a.v);
        if (n.a.k === "u") return n.a.a;
        return norm(B("*", C(-1), n.a));
      case "b": return arith(n);
    }
    return n;
  }
  const flat = (e, o) => (e.k === "b" && e.o === o ? [...flat(e.a, o), ...flat(e.b, o)] : [e]);
  const hasX = e => !!e && typeof e === "object" && (e.k === "x" || e.k === "y" || (!["map", "filter", "zip", "red", "red2", "vec"].includes(e.k) && Object.values(e).some(v => (Array.isArray(v) ? v.some(hasX) : hasX(v)))));
  // sums and products: flatten, fold constants, order the rest
  function arith(n) {
    const { o, a, b } = n;
    if (a.k === "c" && b.k === "c") {
      const v = { "+": a.v + b.v, "-": a.v - b.v, "*": a.v * b.v, "/": a.v / b.v, "%": a.v % b.v, "==": a.v === b.v, "!=": a.v !== b.v, "<": a.v < b.v, ">": a.v > b.v, "<=": a.v <= b.v, ">=": a.v >= b.v }[o];
      return C(v);
    }
    if (o === "/" && a.k === "c" && a.v === 0) return C(0);
    if (o === "-") return norm(B("+", a, b.k === "c" ? C(-b.v) : B("*", C(-1), b)));
    if (o === "/" && b.k === "c" && Number.isInteger(Math.log2(Math.abs(b.v)))) return norm(B("*", a, C(1 / b.v)));
    if (o !== "+" && o !== "*") return n;
    const terms = [];
    const collect = e => (e.k === "b" && e.o === o ? (collect(e.a), collect(e.b)) : terms.push(e));
    collect(a); collect(b);
    let consts = terms.filter(t => t.k === "c"), rest = terms.filter(t => t.k !== "c");
    if (o === "*") {
      // (a / b) * b = a  (assumes b is not zero, e.g. the count of a non-empty list)
      for (let i = 0; i < rest.length; i++) {
        const d = rest[i];
        if (d.k !== "b" || d.o !== "/") continue;
        const j = rest.findIndex((t, k) => k !== i && str(t) === str(d.b));
        if (j >= 0) { rest[i] = d.a; rest.splice(j, 1); return norm(rest.concat(consts).reduce((p, q) => B("*", p, q))); }
      }
    }
    if (o === "+") {
      // c1 * T + c2 * T = (c1 + c2) * T
      const groups = new Map();
      for (const t of rest) {
        const fs = t.k === "b" && t.o === "*" ? flat(t, "*") : [t];
        const coef = fs.filter(z => z.k === "c").reduce((p, z) => p * z.v, 1);
        const base = fs.filter(z => z.k !== "c");
        const b = base.length ? base.reduce((p, q) => B("*", p, q)) : C(1);
        const k = str(b);
        groups.set(k, { b, coef: (groups.get(k) ? groups.get(k).coef : 0) + coef });
      }
      rest = [];
      for (const { b, coef } of groups.values()) {
        if (Math.abs(coef) < 1e-12) continue;
        if (b.k === "c") consts.push(C(coef * b.v)); else rest.push(coef === 1 ? b : norm(B("*", b, C(coef))));
      }
    }
    const unit = o === "+" ? 0 : 1;
    const folded = consts.reduce((s, t) => (o === "+" ? s + t.v : s * t.v), unit);
    if (o === "*" && folded === 0) return C(0);
    const items = rest.sort((p, q) => (str(p) < str(q) ? -1 : 1));
    if (folded !== unit || !items.length) items.push(C(folded));
    return items.reduce((acc, t) => B(o, acc, t));
  }

  function canonical(ir) { return norm(tree(ir)); }

  // ---------- readable form of a normal-form tree ----------
  function show(t, names) {
    const s = e => show(e, names);
    switch (t.k) {
      case "p": return names[t.i] || `input${t.i + 1}`;
      case "x": return "x";
      case "y": return "y";
      case "c": return Number.isInteger(t.v) || typeof t.v !== "number" ? String(t.v) : String(+t.v.toPrecision(12));
      case "b": return `(${s(t.a)} ${t.o} ${s(t.b)})`;
      case "u": return `-${s(t.a)}`;
      case "f": return `${t.fn}(${t.args.map(s).join(", ")})`;
      case "map": return `[${s(t.f)} for x in ${s(t.s)}]`;
      case "filter": return `[x for x in ${s(t.s)} if ${s(t.f)}]`;
      case "zip": return `[${s(t.f)} for x, y in ${s(t.a)}, ${s(t.b)}]`;
      case "red": return `${t.fn}(${s(t.s)})`;
      case "red2": return `${t.fn}(${s(t.a)}, ${s(t.b)})`;
      case "vec": return `${t.fn}${t.n !== undefined ? t.n : ""}(${t.s.map(s).join(", ")})`;
    }
    return "?";
  }

  // ---------- compare two programs ----------
  function sameShape(a, b) {
    return a.params.length === b.params.length && a.params.every((p, i) => p.t === b.params[i].t);
  }
  function randomInputs(ir, seed) {
    let x = seed * 9301 + 49297;
    const rnd = () => ((x = (x * 9301 + 49297) % 233280) / 233280);
    return ir.params.map(p => (p.t === "vec" ? Array.from({ length: 2 + Math.floor(rnd() * 6) }, () => Math.round((rnd() * 20 - 10) * 4) / 4) : 1 + Math.floor(rnd() * 12)));
  }
  const close = (a, b) => (Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => close(v, b[i])) : typeof a === "number" && typeof b === "number" ? (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)) : a === b);

  function compare(irA, irB, run) {
    if (!irA || !irB) return { verdict: "unknown", why: "Only sentences about numbers and lists of numbers can be compared so far." };
    const ca = canonical(irA), cb = canonical(irB);
    const names = irA.params.map(p => p.name);
    const formA = show(ca, names), formB = show(cb, irB.params.map((p, i) => names[i] || p.name));
    if (sameShape(irA, irB) && str(ca) === str(cb)) return { verdict: "proved", formA, formB };
    if (!sameShape(irA, irB)) return { verdict: "different", why: "They take different inputs.", formA, formB };
    if (!run) return { verdict: "unknown", why: "Their normal forms differ, and random testing isn't available here.", formA, formB };
    for (let seed = 1; seed <= 200; seed++) {
      const args = randomInputs(irA, seed);
      let a, b;
      try { a = run(irA, args); } catch (e) { a = "error"; }
      try { b = run(irB, args); } catch (e) { b = "error"; }
      if (!close(a, b)) return { verdict: "different", counterexample: { args, a, b }, formA, formB };
    }
    return { verdict: "agree", tries: 200, formA, formB };
  }

  const Equiv = { canonical, show, compare, key: t => str(t) };
  if (typeof module !== "undefined" && module.exports) module.exports = Equiv;
  else root.EngEquiv = Equiv;
})(typeof window !== "undefined" ? window : globalThis);
