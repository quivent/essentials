// Back ends for Eng: turn the neutral form (IR) from eng.js into JavaScript, C, Rust, Go,
// x86-64 assembly and WebAssembly (text, opcode bytes, and a module you can run).
//
// The IR is a list of steps over named values:
//   let     out = expression                      map     out = [e(x) for x in src]
//   filter  out = [x for x in src if e(x)]        zip     out = [e(x, y) for x, y in a, b] or a + b
//   reduce  out = fn(src)                         reduce2 out = fn(a, b)       vec  out = fn(src)
(function (root) {
  "use strict";

  class Unsupported extends Error {}

  // ---------- types: "f" float, "i" integer, "b" boolean, "k" integer literal (fits either) ----------
  const INT_FNS = new Set(["factorial", "fib", "gcd", "lcm", "sumto", "prodto"]);
  const REDUCE_T = { count: "i", argmax: "i", unique: "b" };
  function join(a, b) {
    if (a === "k") return b === "k" ? "k" : b;
    if (b === "k") return a;
    return a === "i" && b === "i" ? "i" : "f";
  }
  function typeOf(e, env) {
    switch (e.k) {
      case "x": case "y": return "f";
      case "c": return Number.isInteger(e.v) ? "k" : "f";
      case "v": return env[e.n] || "f";
      case "u": return typeOf(e.a, env);
      case "b": {
        if (["==", "!=", "<", ">", "<=", ">="].includes(e.o)) return "b";
        if (e.o === "/") return "f";
        return join(typeOf(e.a, env), typeOf(e.b, env));
      }
      case "f": {
        if (INT_FNS.has(e.fn) || e.fn === "sign") return "i";
        if (e.fn === "isprime") return "b";
        if (e.fn === "sqrt" || e.fn === "hypot") return "f";
        return e.args.map(a => typeOf(a, env)).reduce(join);
      }
    }
    throw new Unsupported("unknown expression");
  }
  // integer parameters: those fed to integer-only functions or to %
  function infer(ir) {
    const env = {};
    const ints = new Set();
    const scan = e => {
      if (!e) return;
      if (e.k === "f" && (INT_FNS.has(e.fn) || e.fn === "isprime")) e.args.forEach(a => a.k === "v" && ints.add(a.n));
      if (e.k === "b" && e.o === "%") [e.a, e.b].forEach(a => a.k === "v" && ints.add(a.n));
      if (e.k === "b") { scan(e.a); scan(e.b); }
      if (e.k === "u") scan(e.a);
      if (e.k === "f") e.args.forEach(scan);
    };
    ir.steps.forEach(s => scan(s.e));
    for (const p of ir.params) env[p.name] = p.t === "vec" ? "vec" : ints.has(p.name) ? "i" : "f";
    for (const s of ir.steps) {
      if (s.op === "let") { const t = typeOf(s.e, env); env[s.out] = t === "k" ? "i" : t; }
      else if (s.op === "reduce" || s.op === "reduce2") env[s.out] = REDUCE_T[s.fn] || "f";
      else env[s.out] = "vec";
    }
    return env;
  }
  const retType = (ir, env) => env[ir.ret];

  // ---------- a C-family expression printer, specialised per language ----------
  function exprPrinter(L, env) {
    const P = { "||": 1, "&&": 2, "==": 3, "!=": 3, "<": 4, ">": 4, "<=": 4, ">=": 4, "+": 5, "-": 5, "*": 6, "/": 6, "%": 6 };
    function out(e, want) { // returns [code, type, precedence]
      switch (e.k) {
        case "x": return ["x", "f", 9];
        case "y": return ["y", "f", 9];
        case "c": return want === "f" || !Number.isInteger(e.v) ? [L.flt(e.v), "f", e.v < 0 ? 7 : 9] : [String(e.v), "k", e.v < 0 ? 7 : 9];
        case "v": return [e.n, env[e.n] || "f", 9];
        case "u": { const [c, t] = out(e.a, want); return [`-${wrap(c, 9, 8)}`, t, 7]; }
        case "b": {
          const t = typeOf(e, env), cmp = t === "b";
          let ta = typeOf(e.a, env), tb = typeOf(e.b, env);
          let opT = e.o === "/" ? "f" : cmp ? join(ta, tb) : t;
          if (opT === "k") opT = "i";
          let [a, at, ap] = out(e.a, opT), [b, bt, bp] = out(e.b, opT);
          if (opT === "f") { if (at === "i") { a = L.toF(a); ap = 9; } if (bt === "i") { b = L.toF(b); bp = 9; } }
          if (e.o === "%" && opT === "f" && L.fmod) return [L.fmod(a, b), "f", 9];
          const p = P[e.o];
          return [`${wrap(a, ap, p)} ${e.o} ${wrap(b, bp, p + (e.o === "-" || e.o === "/" || e.o === "%" ? 1 : 0))}`, cmp ? "b" : opT, p];
        }
        case "f": {
          const t = typeOf(e, env);
          const own = e.args.map(x => typeOf(x, env)).reduce(join);
          const argT = ["sqrt", "hypot"].includes(e.fn) ? "f" : INT_FNS.has(e.fn) || e.fn === "isprime" ? "i" : e.fn === "sign" ? (own === "k" ? "f" : own) : t === "k" ? "i" : t;
          const args = e.args.map(a => { const [c, at] = out(a, argT); return argT === "f" && at === "i" ? L.toF(c) : c; });
          return [L.call(e.fn, args, argT), t === "k" ? "i" : t, 9];
        }
      }
    }
    const wrap = (c, mine, need) => (mine < need ? `(${c})` : c);
    return (e, want) => { const [c, t] = out(e, want); return want === "f" && t === "i" ? L.toF(c) : c; };
  }

  // ---------- JavaScript ----------
  const JS_HELPERS = {
    median: "function medianOf(xs) {\n  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;\n  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;\n}",
    variance: "function varianceOf(xs) {\n  const m = xs.reduce((t, x) => t + x, 0) / xs.length;\n  return xs.reduce((t, x) => t + (x - m) ** 2, 0) / xs.length;\n}",
    factorial: "function factorialOf(n) {\n  let r = 1;\n  for (let k = 2; k <= n; k++) r *= k;\n  return r;\n}",
    fib: "function fibonacciOf(n) {\n  let a = 0, b = 1;\n  for (let k = 0; k < n; k++) [a, b] = [b, a + b];\n  return a;\n}",
    gcd: "function gcdOf(a, b) {\n  while (b) [a, b] = [b, a % b];\n  return Math.abs(a);\n}",
    lcm: "function lcmOf(a, b) {\n  return Math.abs(a * b) / gcdOf(a, b);\n}",
    isprime: "function isPrimeOf(n) {\n  if (n < 2) return false;\n  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;\n  return true;\n}",
    sumto: "function sumOf(lo, hi) {\n  let t = 0;\n  for (let k = lo; k <= hi; k++) t += k;\n  return t;\n}",
    prodto: "function productOf(lo, hi) {\n  let t = 1;\n  for (let k = lo; k <= hi; k++) t *= k;\n  return t;\n}",
  };
  const JS_NAMES = { median: "medianOf", variance: "varianceOf", factorial: "factorialOf", fib: "fibonacciOf", gcd: "gcdOf", lcm: "lcmOf", isprime: "isPrimeOf", sumto: "sumOf", prodto: "productOf" };
  function toJS(ir) {
    const env = infer(ir), need = new Set();
    const L = {
      flt: v => String(v), toF: c => c,
      call: (fn, a) => {
        const M = { sqrt: `Math.sqrt(${a[0]})`, abs: `Math.abs(${a[0]})`, max: `Math.max(${a.join(", ")})`, min: `Math.min(${a.join(", ")})`, hypot: `Math.hypot(${a.join(", ")})`, sign: `Math.sign(${a[0]})` };
        if (M[fn]) return M[fn];
        need.add(fn); if (fn === "lcm") need.add("gcd");
        return `${JS_NAMES[fn]}(${a.join(", ")})`;
      },
    };
    const ex = exprPrinter(L, env);
    const body = [];
    const sum = s => `${s}.reduce((t, x) => t + x, 0)`;
    for (const s of ir.steps) {
      let rhs;
      if (s.op === "let") rhs = ex(s.e);
      else if (s.op === "map") rhs = `${s.src}.map((x) => ${ex(s.e, "f")})`;
      else if (s.op === "filter") rhs = `${s.src}.filter((x) => ${ex(s.e)})`;
      else if (s.op === "zip") rhs = s.fn === "concat" ? `[...${s.a}, ...${s.b}]` : `${s.a}.map((x, i) => { const y = ${s.b}[i]; return ${ex(s.e, "f")}; })`;
      else if (s.op === "reduce") {
        const x = s.src;
        rhs = {
          sum: sum(x), mean: `${sum(x)} / ${x}.length`, count: `${x}.length`, max: `Math.max(...${x})`, min: `Math.min(...${x})`,
          prod: `${x}.reduce((t, x) => t * x, 1)`, range: `Math.max(...${x}) - Math.min(...${x})`, argmax: `${x}.indexOf(Math.max(...${x}))`,
          first: `${x}[0]`, last: `${x}[${x}.length - 1]`, norm: `Math.hypot(...${x})`, unique: `new Set(${x}).size === ${x}.length`,
          median: `medianOf(${x})`, var: `varianceOf(${x})`, std: `Math.sqrt(varianceOf(${x}))`,
        }[s.fn];
      } else if (s.op === "reduce2") rhs = s.fn === "dot" ? `${s.a}.reduce((t, x, i) => t + x * ${s.b}[i], 0)` : `Math.hypot(...${s.a}.map((x, i) => x - ${s.b}[i]))`;
      else if (s.op === "vec") {
        const x = s.src;
        rhs = {
          sort: `[...${x}].sort((a, b) => a - b)`, sortdesc: `[...${x}].sort((a, b) => b - a)`, reverse: `[...${x}].reverse()`,
          take: `${x}.slice(0, ${s.k})`, rotate: `[...${x}.slice(${s.k}), ...${x}.slice(0, ${s.k})]`, dedupe: `[...new Set(${x})]`,
          cumsum: `${x}.map(((t) => (x) => (t += x))(0))`,
        }[s.fn];
      }
      if (rhs === undefined) throw new Unsupported(s.op + " " + (s.fn || ""));
      body.push(`  const ${s.out} = ${rhs};`);
    }
    // helpers are recomputed from the final code so only used ones appear
    const code = body.join("\n");
    const used = Object.keys(JS_HELPERS).filter(h => new RegExp(`\\b${JS_NAMES[h]}\\(`).test(code) || (h === "gcd" && /\blcmOf\(/.test(code)));
    const helpers = used.map(h => JS_HELPERS[h]);
    return (helpers.length ? helpers.join("\n\n") + "\n\n" : "") + `function ${ir.name}(${ir.params.map(p => p.name).join(", ")}) {\n${code}\n  return ${ir.ret};\n}\n`;
  }

  // ---------- C ----------
  const C_HELPERS = {
    sum: "static double eng_sum(const double *xs, size_t n) {\n    double t = 0;\n    for (size_t i = 0; i < n; i++) t += xs[i];\n    return t;\n}",
    max: "static double eng_max(const double *xs, size_t n) {\n    double m = -INFINITY;\n    for (size_t i = 0; i < n; i++) if (xs[i] > m) m = xs[i];\n    return m;\n}",
    min: "static double eng_min(const double *xs, size_t n) {\n    double m = INFINITY;\n    for (size_t i = 0; i < n; i++) if (xs[i] < m) m = xs[i];\n    return m;\n}",
    prod: "static double eng_prod(const double *xs, size_t n) {\n    double t = 1;\n    for (size_t i = 0; i < n; i++) t *= xs[i];\n    return t;\n}",
    var: "static double eng_var(const double *xs, size_t n) {\n    double m = eng_sum(xs, n) / n, t = 0;\n    for (size_t i = 0; i < n; i++) t += (xs[i] - m) * (xs[i] - m);\n    return t / n;\n}",
    cmp: "static int eng_cmp(const void *a, const void *b) {\n    double x = *(const double *)a, y = *(const double *)b;\n    return (x > y) - (x < y);\n}",
    median: "static double eng_median(const double *xs, size_t n) {\n    double *s = malloc(n * sizeof *s);\n    memcpy(s, xs, n * sizeof *s);\n    qsort(s, n, sizeof *s, eng_cmp);\n    double m = n % 2 ? s[n / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;\n    free(s);\n    return m;\n}",
    argmax: "static long long eng_argmax(const double *xs, size_t n) {\n    size_t best = 0;\n    for (size_t i = 1; i < n; i++) if (xs[i] > xs[best]) best = i;\n    return (long long)best;\n}",
    factorial: "static long long eng_factorial(long long n) {\n    long long r = 1;\n    for (long long k = 2; k <= n; k++) r *= k;\n    return r;\n}",
    fib: "static long long eng_fib(long long n) {\n    long long a = 0, b = 1;\n    for (long long k = 0; k < n; k++) { long long t = a + b; a = b; b = t; }\n    return a;\n}",
    gcd: "static long long eng_gcd(long long a, long long b) {\n    while (b) { long long t = a % b; a = b; b = t; }\n    return a < 0 ? -a : a;\n}",
    lcm: "static long long eng_lcm(long long a, long long b) {\n    return a / eng_gcd(a, b) * b;\n}",
    isprime: "static bool eng_isprime(long long n) {\n    if (n < 2) return false;\n    for (long long d = 2; d * d <= n; d++) if (n % d == 0) return false;\n    return true;\n}",
    sumto: "static long long eng_sumto(long long lo, long long hi) {\n    long long t = 0;\n    for (long long k = lo; k <= hi; k++) t += k;\n    return t;\n}",
    prodto: "static long long eng_prodto(long long lo, long long hi) {\n    long long t = 1;\n    for (long long k = lo; k <= hi; k++) t *= k;\n    return t;\n}",
  };
  const C_DEPS = { var: ["sum"], median: ["cmp"], lcm: ["gcd"] };
  function toC(ir) {
    const env = infer(ir), need = new Set(), use = h => { need.add(h); (C_DEPS[h] || []).forEach(use); };
    const L = {
      flt: v => (Number.isInteger(v) ? `${v}.0` : String(v)), toF: c => `(double)${c}`, fmod: (a, b) => `fmod(${a}, ${b})`,
      call: (fn, a, t) => {
        const M = { sqrt: `sqrt(${a[0]})`, abs: t === "i" ? `llabs(${a[0]})` : `fabs(${a[0]})`, max: t === "i" ? `(${a[0]} > ${a[1]} ? ${a[0]} : ${a[1]})` : `fmax(${a.join(", ")})`, min: t === "i" ? `(${a[0]} < ${a[1]} ? ${a[0]} : ${a[1]})` : `fmin(${a.join(", ")})`, hypot: `hypot(${a.join(", ")})`, sign: `((${a[0]} > 0) - (${a[0]} < 0))` };
        if (M[fn]) return M[fn];
        use(fn); return `eng_${fn}(${a.join(", ")})`;
      },
    };
    const ex = exprPrinter(L, env);
    const CT = { f: "double", i: "long long", b: "bool" };
    const body = [], owned = [];
    const alloc = (name, n) => { owned.push(name); body.push(`    double *${name} = malloc((${n} ? ${n} : 1) * sizeof(double));`); };
    const loop = (n, inner) => body.push(`    for (size_t i = 0; i < ${n}; i++) {`, ...inner.map(l => "        " + l), "    }");
    for (const s of ir.steps) {
      if (s.op === "let") body.push(`    ${CT[env[s.out]]} ${s.out} = ${ex(s.e)};`);
      else if (s.op === "map") { alloc(s.out, `${s.src}_n`); body.push(`    size_t ${s.out}_n = ${s.src}_n;`); loop(`${s.src}_n`, [`double x = ${s.src}[i];`, `${s.out}[i] = ${ex(s.e, "f")};`]); }
      else if (s.op === "filter") { alloc(s.out, `${s.src}_n`); body.push(`    size_t ${s.out}_n = 0;`); loop(`${s.src}_n`, [`double x = ${s.src}[i];`, `if (${ex(s.e)}) ${s.out}[${s.out}_n++] = x;`]); }
      else if (s.op === "zip" && s.fn === "concat") {
        alloc(s.out, `${s.a}_n + ${s.b}_n`); body.push(`    size_t ${s.out}_n = ${s.a}_n + ${s.b}_n;`, `    memcpy(${s.out}, ${s.a}, ${s.a}_n * sizeof(double));`, `    memcpy(${s.out} + ${s.a}_n, ${s.b}, ${s.b}_n * sizeof(double));`);
      } else if (s.op === "zip") { const n = `${s.out}_n`; body.push(`    size_t ${n} = ${s.a}_n < ${s.b}_n ? ${s.a}_n : ${s.b}_n;`); alloc(s.out, n); loop(n, [`double x = ${s.a}[i], y = ${s.b}[i];`, `${s.out}[i] = ${ex(s.e, "f")};`]); }
      else if (s.op === "reduce") {
        const x = `${s.src}, ${s.src}_n`;
        const R = {
          sum: () => (use("sum"), `eng_sum(${x})`), mean: () => (use("sum"), `eng_sum(${x}) / ${s.src}_n`), count: () => `(long long)${s.src}_n`,
          max: () => (use("max"), `eng_max(${x})`), min: () => (use("min"), `eng_min(${x})`), prod: () => (use("prod"), `eng_prod(${x})`),
          range: () => (use("max"), use("min"), `eng_max(${x}) - eng_min(${x})`), argmax: () => (use("argmax"), `eng_argmax(${x})`),
          first: () => `${s.src}[0]`, last: () => `${s.src}[${s.src}_n - 1]`, var: () => (use("var"), `eng_var(${x})`), std: () => (use("var"), `sqrt(eng_var(${x}))`),
          median: () => (use("median"), `eng_median(${x})`),
          norm: () => { body.push(`    double ${s.out}_sq = 0;`); loop(`${s.src}_n`, [`${s.out}_sq += ${s.src}[i] * ${s.src}[i];`]); return `sqrt(${s.out}_sq)`; },
        }[s.fn];
        if (!R) throw new Unsupported(`C: ${s.fn}`);
        body.push(`    ${CT[env[s.out]]} ${s.out} = ${R()};`);
      } else if (s.op === "reduce2") {
        body.push(`    double ${s.out} = 0;`);
        loop(`${s.a}_n`, s.fn === "dot" ? [`${s.out} += ${s.a}[i] * ${s.b}[i];`] : [`${s.out} += (${s.a}[i] - ${s.b}[i]) * (${s.a}[i] - ${s.b}[i]);`]);
        if (s.fn === "dist") body.push(`    ${s.out} = sqrt(${s.out});`);
      } else if (s.op === "vec") {
        const k = s.k, n = `${s.src}_n`;
        if (s.fn === "take") { body.push(`    size_t ${s.out}_n = ${n} < ${k} ? ${n} : ${k};`); alloc(s.out, `${s.out}_n`); body.push(`    memcpy(${s.out}, ${s.src}, ${s.out}_n * sizeof(double));`); continue; }
        alloc(s.out, n); body.push(`    size_t ${s.out}_n = ${n};`);
        if (s.fn === "sort" || s.fn === "sortdesc") { use("cmp"); body.push(`    memcpy(${s.out}, ${s.src}, ${n} * sizeof(double));`, `    qsort(${s.out}, ${n}, sizeof(double), eng_cmp);`); if (s.fn === "sortdesc") loop(`${n} / 2`, [`double t = ${s.out}[i];`, `${s.out}[i] = ${s.out}[${n} - 1 - i];`, `${s.out}[${n} - 1 - i] = t;`]); }
        else if (s.fn === "reverse") loop(n, [`${s.out}[i] = ${s.src}[${n} - 1 - i];`]);
        else if (s.fn === "rotate") loop(n, [`${s.out}[i] = ${s.src}[(i + ${k}) % ${n}];`]);
        else if (s.fn === "cumsum") loop(n, [`${s.out}[i] = ${s.src}[i] + (i ? ${s.out}[i - 1] : 0);`]);
        else throw new Unsupported(`C: ${s.fn}`);
      } else throw new Unsupported(`C: ${s.op}`);
    }
    const rt = retType(ir, env), vecOut = rt === "vec";
    const params = ir.params.map(p => (p.t === "vec" ? `const double *${p.name}, size_t ${p.name}_n` : `${CT[env[p.name]]} ${p.name}`));
    if (vecOut) params.push("size_t *out_n");
    owned.filter(n => !(vecOut && n === ir.ret)).forEach(n => body.push(`    free(${n});`));
    if (vecOut) body.push(`    *out_n = ${ir.ret}_n;`);
    body.push(`    return ${ir.ret};`);
    const order = Object.keys(C_HELPERS).filter(h => need.has(h));
    const head = ["#include <math.h>", "#include <stdbool.h>", "#include <stdlib.h>", "#include <string.h>"].join("\n");
    return `${head}\n\n${order.map(h => C_HELPERS[h]).join("\n\n")}${order.length ? "\n\n" : ""}${vecOut ? "double *" : CT[rt] + " "}${ir.name}(${params.join(", ") || "void"}) {\n${body.join("\n")}\n}\n`;
  }

  // ---------- Rust ----------
  const RS_HELPERS = {
    median: "fn median_of(xs: &[f64]) -> f64 {\n    let mut s = xs.to_vec();\n    s.sort_by(|a, b| a.partial_cmp(b).unwrap());\n    let m = s.len() / 2;\n    if s.len() % 2 == 1 { s[m] } else { (s[m - 1] + s[m]) / 2.0 }\n}",
    variance: "fn variance_of(xs: &[f64]) -> f64 {\n    let m = xs.iter().sum::<f64>() / xs.len() as f64;\n    xs.iter().map(|x| (x - m) * (x - m)).sum::<f64>() / xs.len() as f64\n}",
    argmax: "fn argmax_of(xs: &[f64]) -> i64 {\n    let mut best = 0;\n    for i in 1..xs.len() {\n        if xs[i] > xs[best] {\n            best = i;\n        }\n    }\n    best as i64\n}",
    factorial: "fn factorial_of(n: i64) -> i64 {\n    (2..=n).product()\n}",
    fib: "fn fibonacci_of(n: i64) -> i64 {\n    let (mut a, mut b) = (0, 1);\n    for _ in 0..n {\n        (a, b) = (b, a + b);\n    }\n    a\n}",
    gcd: "fn gcd_of(mut a: i64, mut b: i64) -> i64 {\n    while b != 0 {\n        (a, b) = (b, a % b);\n    }\n    a.abs()\n}",
    lcm: "fn lcm_of(a: i64, b: i64) -> i64 {\n    a / gcd_of(a, b) * b\n}",
    isprime: "fn is_prime_of(n: i64) -> bool {\n    n > 1 && (2..).take_while(|d| d * d <= n).all(|d| n % d != 0)\n}",
    sumto: "fn sum_of(lo: i64, hi: i64) -> i64 {\n    (lo..=hi).sum()\n}",
    prodto: "fn product_of(lo: i64, hi: i64) -> i64 {\n    (lo..=hi).product()\n}",
  };
  const RS_NAMES = { median: "median_of", variance: "variance_of", argmax: "argmax_of", factorial: "factorial_of", fib: "fibonacci_of", gcd: "gcd_of", lcm: "lcm_of", isprime: "is_prime_of", sumto: "sum_of", prodto: "product_of" };
  function toRust(ir) {
    const env = infer(ir), need = new Set(), use = h => { need.add(h); if (h === "lcm") need.add("gcd"); };
    const L = {
      flt: v => (Number.isInteger(v) ? `${v}.0` : String(v)), toF: c => `(${c} as f64)`, fmod: (a, b) => `${a} % ${b}`,
      call: (fn, a, t) => {
        const M = { sqrt: `${a[0]}.sqrt()`, abs: `${a[0]}.abs()`, max: `${a[0]}.max(${a[1]})`, min: `${a[0]}.min(${a[1]})`, hypot: `${a[0]}.hypot(${a[1]})`, sign: `((${a[0]} > ${t === "i" ? "0" : "0.0"}) as i64 - (${a[0]} < ${t === "i" ? "0" : "0.0"}) as i64)` };
        if (M[fn]) return M[fn].replace(/^(-?[\d.]+)\./, "($1_f64).");
        use(fn); return `${RS_NAMES[fn]}(${a.join(", ")})`;
      },
    };
    const ex = exprPrinter(L, env);
    const RT = { f: "f64", i: "i64", b: "bool", vec: "Vec<f64>" };
    const body = [];
    const sum = x => `${x}.iter().sum::<f64>()`;
    for (const s of ir.steps) {
      let rhs;
      if (s.op === "let") rhs = ex(s.e);
      else if (s.op === "map") rhs = `${s.src}.iter().map(|&x| ${ex(s.e, "f")}).collect::<Vec<f64>>()`;
      else if (s.op === "filter") rhs = `${s.src}.iter().cloned().filter(|&x| ${ex(s.e)}).collect::<Vec<f64>>()`;
      else if (s.op === "zip") rhs = s.fn === "concat" ? `[&${s.a}[..], &${s.b}[..]].concat()` : `${s.a}.iter().zip(${s.b}.iter()).map(|(&x, &y)| ${ex(s.e, "f")}).collect::<Vec<f64>>()`;
      else if (s.op === "reduce") {
        const x = s.src;
        rhs = {
          sum: sum(x), mean: `${sum(x)} / ${x}.len() as f64`, count: `${x}.len() as i64`, prod: `${x}.iter().product::<f64>()`,
          max: `${x}.iter().cloned().fold(f64::NEG_INFINITY, f64::max)`, min: `${x}.iter().cloned().fold(f64::INFINITY, f64::min)`,
          range: `${x}.iter().cloned().fold(f64::NEG_INFINITY, f64::max) - ${x}.iter().cloned().fold(f64::INFINITY, f64::min)`,
          first: `${x}[0]`, last: `${x}[${x}.len() - 1]`, norm: `${x}.iter().map(|x| x * x).sum::<f64>().sqrt()`,
          median: `median_of(&${x})`, var: `variance_of(&${x})`, std: `variance_of(&${x}).sqrt()`, argmax: `argmax_of(&${x})`,
        }[s.fn];
      } else if (s.op === "reduce2") rhs = s.fn === "dot" ? `${s.a}.iter().zip(${s.b}.iter()).map(|(x, y)| x * y).sum::<f64>()` : `${s.a}.iter().zip(${s.b}.iter()).map(|(x, y)| (x - y) * (x - y)).sum::<f64>().sqrt()`;
      else if (s.op === "vec") {
        const x = s.src;
        if (s.fn === "sort" || s.fn === "sortdesc") {
          body.push(`    let mut ${s.out} = ${x}.to_vec();`, `    ${s.out}.sort_by(|a, b| ${s.fn === "sort" ? "a.partial_cmp(b)" : "b.partial_cmp(a)"}.unwrap());`);
          continue;
        }
        rhs = { reverse: `${x}.iter().rev().cloned().collect::<Vec<f64>>()`, take: `${x}[..${x}.len().min(${s.k})].to_vec()`, rotate: `[&${x}[${s.k}..], &${x}[..${s.k}]].concat()`,
          cumsum: `${x}.iter().scan(0.0, |t, &x| { *t += x; Some(*t) }).collect::<Vec<f64>>()` }[s.fn];
      }
      if (rhs === undefined) throw new Unsupported(`Rust: ${s.fn || s.op}`);
      body.push(`    let ${s.out} = ${rhs};`);
    }
    // re-scan for helper use (the reduce table above evaluates every entry)
    const code = body.join("\n");
    for (const h of ["median", "variance", "argmax"]) if (new RegExp(`\\b${RS_NAMES[h]}\\(`).test(code)) need.add(h);
    const order = Object.keys(RS_HELPERS).filter(h => need.has(h));
    const params = ir.params.map(p => `${p.name}: ${p.t === "vec" ? "&[f64]" : RT[env[p.name]]}`);
    const rt = retType(ir, env);
    return `${order.map(h => RS_HELPERS[h]).join("\n\n")}${order.length ? "\n\n" : ""}fn ${ir.name}(${params.join(", ")}) -> ${RT[rt]} {\n${code}\n    ${ir.ret}\n}\n`;
  }

  // ---------- Go ----------
  const GO_HELPERS = {
    sum: "func sumOf(xs []float64) float64 {\n\tt := 0.0\n\tfor _, x := range xs {\n\t\tt += x\n\t}\n\treturn t\n}",
    max: "func maxOf(xs []float64) float64 {\n\tm := math.Inf(-1)\n\tfor _, x := range xs {\n\t\tm = math.Max(m, x)\n\t}\n\treturn m\n}",
    min: "func minOf(xs []float64) float64 {\n\tm := math.Inf(1)\n\tfor _, x := range xs {\n\t\tm = math.Min(m, x)\n\t}\n\treturn m\n}",
    prod: "func productOf(xs []float64) float64 {\n\tt := 1.0\n\tfor _, x := range xs {\n\t\tt *= x\n\t}\n\treturn t\n}",
    variance: "func varianceOf(xs []float64) float64 {\n\tm, t := sumOf(xs)/float64(len(xs)), 0.0\n\tfor _, x := range xs {\n\t\tt += (x - m) * (x - m)\n\t}\n\treturn t / float64(len(xs))\n}",
    median: "func medianOf(xs []float64) float64 {\n\ts := append([]float64(nil), xs...)\n\tsort.Float64s(s)\n\tm := len(s) / 2\n\tif len(s)%2 == 1 {\n\t\treturn s[m]\n\t}\n\treturn (s[m-1] + s[m]) / 2\n}",
    argmax: "func argmaxOf(xs []float64) int {\n\tbest := 0\n\tfor i, x := range xs {\n\t\tif x > xs[best] {\n\t\t\tbest = i\n\t\t}\n\t}\n\treturn best\n}",
    factorial: "func factorialOf(n int) int {\n\tr := 1\n\tfor k := 2; k <= n; k++ {\n\t\tr *= k\n\t}\n\treturn r\n}",
    fib: "func fibonacciOf(n int) int {\n\ta, b := 0, 1\n\tfor k := 0; k < n; k++ {\n\t\ta, b = b, a+b\n\t}\n\treturn a\n}",
    gcd: "func gcdOf(a, b int) int {\n\tfor b != 0 {\n\t\ta, b = b, a%b\n\t}\n\tif a < 0 {\n\t\treturn -a\n\t}\n\treturn a\n}",
    lcm: "func lcmOf(a, b int) int {\n\treturn a / gcdOf(a, b) * b\n}",
    isprime: "func isPrimeOf(n int) bool {\n\tif n < 2 {\n\t\treturn false\n\t}\n\tfor d := 2; d*d <= n; d++ {\n\t\tif n%d == 0 {\n\t\t\treturn false\n\t\t}\n\t}\n\treturn true\n}",
    sumto: "func sumToOf(lo, hi int) int {\n\tt := 0\n\tfor k := lo; k <= hi; k++ {\n\t\tt += k\n\t}\n\treturn t\n}",
    prodto: "func productToOf(lo, hi int) int {\n\tt := 1\n\tfor k := lo; k <= hi; k++ {\n\t\tt *= k\n\t}\n\treturn t\n}",
    sign: "func signOf(x float64) int {\n\tif x > 0 {\n\t\treturn 1\n\t}\n\tif x < 0 {\n\t\treturn -1\n\t}\n\treturn 0\n}",
  };
  const GO_DEPS = { variance: ["sum"], lcm: ["gcd"] };
  function toGo(ir) {
    const env = infer(ir), need = new Set(), use = h => { need.add(h); (GO_DEPS[h] || []).forEach(use); };
    const L = {
      flt: v => String(v), toF: c => `float64(${c})`, fmod: (a, b) => `math.Mod(${a}, ${b})`,
      call: (fn, a, t) => {
        const M = { sqrt: `math.Sqrt(${a[0]})`, abs: `math.Abs(${a[0]})`, max: `math.Max(${a.join(", ")})`, min: `math.Min(${a.join(", ")})`, hypot: `math.Hypot(${a.join(", ")})` };
        if (M[fn] && t !== "i") return M[fn];
        if (fn === "sign") { use("sign"); return `signOf(${t === "i" ? `float64(${a[0]})` : a[0]})`; }
        if (M[fn]) return { abs: `int(math.Abs(float64(${a[0]})))`, max: `max(${a.join(", ")})`, min: `min(${a.join(", ")})` }[fn];
        use(fn); return `${{ isprime: "isPrimeOf", sumto: "sumToOf", prodto: "productToOf", factorial: "factorialOf", fib: "fibonacciOf", gcd: "gcdOf", lcm: "lcmOf" }[fn]}(${a.join(", ")})`;
      },
    };
    const ex = exprPrinter(L, env);
    const GT = { f: "float64", i: "int", b: "bool", vec: "[]float64" };
    const body = [];
    const loop = (head, inner) => body.push(`\tfor ${head} {`, ...inner.map(l => "\t\t" + l), "\t}");
    for (const s of ir.steps) {
      if (s.op === "let") body.push(`\t${s.out} := ${ex(s.e)}`);
      else if (s.op === "map") { body.push(`\t${s.out} := make([]float64, len(${s.src}))`); loop(`i, x := range ${s.src}`, [`${s.out}[i] = ${ex(s.e, "f")}`]); }
      else if (s.op === "filter") { body.push(`\t${s.out} := []float64{}`); loop(`_, x := range ${s.src}`, [`if ${ex(s.e)} {`, `\t${s.out} = append(${s.out}, x)`, "}"]); }
      else if (s.op === "zip" && s.fn === "concat") body.push(`\t${s.out} := append(append([]float64{}, ${s.a}...), ${s.b}...)`);
      else if (s.op === "zip") { body.push(`\t${s.out} := make([]float64, min(len(${s.a}), len(${s.b})))`); loop(`i := range ${s.out}`, [`x, y := ${s.a}[i], ${s.b}[i]`, `${s.out}[i] = ${ex(s.e, "f")}`]); }
      else if (s.op === "reduce") {
        const x = s.src;
        const R = {
          sum: () => (use("sum"), `sumOf(${x})`), mean: () => (use("sum"), `sumOf(${x}) / float64(len(${x}))`), count: () => `len(${x})`,
          max: () => (use("max"), `maxOf(${x})`), min: () => (use("min"), `minOf(${x})`), prod: () => (use("prod"), `productOf(${x})`),
          range: () => (use("max"), use("min"), `maxOf(${x}) - minOf(${x})`), first: () => `${x}[0]`, last: () => `${x}[len(${x})-1]`,
          var: () => (use("variance"), `varianceOf(${x})`), std: () => (use("variance"), `math.Sqrt(varianceOf(${x}))`), median: () => (use("median"), `medianOf(${x})`),
          argmax: () => (use("argmax"), `argmaxOf(${x})`),
          norm: () => { body.push(`\t${s.out}Sq := 0.0`); loop(`_, x := range ${x}`, [`${s.out}Sq += x * x`]); return `math.Sqrt(${s.out}Sq)`; },
        }[s.fn];
        if (!R) throw new Unsupported(`Go: ${s.fn}`);
        body.push(`\t${s.out} := ${R()}`);
      } else if (s.op === "reduce2") {
        body.push(`\t${s.out} := 0.0`);
        loop(`i := range ${s.a}`, [s.fn === "dot" ? `${s.out} += ${s.a}[i] * ${s.b}[i]` : `${s.out} += (${s.a}[i] - ${s.b}[i]) * (${s.a}[i] - ${s.b}[i])`]);
        if (s.fn === "dist") body.push(`\t${s.out} = math.Sqrt(${s.out})`);
      } else if (s.op === "vec") {
        const x = s.src;
        if (s.fn === "sort" || s.fn === "sortdesc") { body.push(`\t${s.out} := append([]float64(nil), ${x}...)`, s.fn === "sort" ? `\tsort.Float64s(${s.out})` : `\tsort.Sort(sort.Reverse(sort.Float64Slice(${s.out})))`); continue; }
        if (s.fn === "take") { body.push(`\t${s.out} := append([]float64(nil), ${x}[:min(${s.k}, len(${x}))]...)`); continue; }
        body.push(`\t${s.out} := make([]float64, len(${x}))`);
        if (s.fn === "reverse") loop(`i, x := range ${x}`, [`${s.out}[len(${x})-1-i] = x`]);
        else if (s.fn === "rotate") loop(`i := range ${x}`, [`${s.out}[i] = ${x}[(i+${s.k})%len(${x})]`]);
        else if (s.fn === "cumsum") { body.push(`\t${s.out}Total := 0.0`); loop(`i, x := range ${x}`, [`${s.out}Total += x`, `${s.out}[i] = ${s.out}Total`]); }
        else throw new Unsupported(`Go: ${s.fn}`);
      } else throw new Unsupported(`Go: ${s.op}`);
    }
    body.push(`\treturn ${ir.ret}`);
    const code = body.join("\n");
    const order = Object.keys(GO_HELPERS).filter(h => need.has(h));
    const all = code + order.map(h => GO_HELPERS[h]).join("\n");
    const imports = ["math", "sort"].filter(m => all.includes(m + "."));
    const params = ir.params.map(p => `${p.name} ${p.t === "vec" ? "[]float64" : GT[env[p.name]]}`);
    return `package main\n\n${imports.length ? `import (\n${imports.map(m => `\t"${m}"`).join("\n")}\n)\n\n` : ""}${order.map(h => GO_HELPERS[h]).join("\n\n")}${order.length ? "\n\n" : ""}func ${ir.name}(${params.join(", ")}) ${GT[retType(ir, env)]} {\n${code}\n}\n`;
  }

  // ---------- a stack machine shared by WebAssembly and x86-64 ----------
  // Maps and filters are not stored: they are fused into the loop of the reduction that reads them.
  const LOOP_FNS = new Set(["sum", "mean", "count", "max", "min", "prod", "range", "norm", "var", "std"]);
  function lower(ir) {
    const env = infer(ir);
    const T = t => (t === "i" ? "i64" : t === "b" ? "i32" : "f64");
    const locals = new Map(); // name -> type
    const params = ir.params.map(p => (p.t === "vec" ? { name: p.name, vec: true } : { name: p.name, type: T(env[p.name]) }));
    const local = (name, type) => { if (!locals.has(name) && !params.some(p => p.name === name && !p.vec)) locals.set(name, type); return name; };
    const virt = {};
    for (const p of ir.params) if (p.t === "vec") virt[p.name] = { bases: [p.name], stages: [] };
    const code = [];
    const helpers = new Set();
    let loops = 0;

    // expressions: push the value, converting integers to floats where needed
    function expr(e, want) {
      const t = typeOf(e, env), real = t === "k" ? (want === "f" ? "f" : "i") : t;
      switch (e.k) {
        case "x": case "y": code.push(["get", e.k === "x" ? "x" : "y", "f64"]); break;
        case "c": code.push(real === "f" ? ["fconst", e.v] : ["iconst", e.v]); break;
        case "v": code.push(["get", e.n, T(env[e.n])]); break;
        case "u": expr(e.a, real); code.push(real === "f" ? ["fneg"] : ["ineg"]); break;
        case "b": {
          const cmp = ["==", "!=", "<", ">", "<=", ">="].includes(e.o);
          let opT = e.o === "/" ? "f" : cmp ? join(typeOf(e.a, env), typeOf(e.b, env)) : real;
          if (opT === "k") opT = "i";
          if (opT === "f" && e.o === "%") throw new Unsupported("% on fractional numbers");
          push(e.a, opT); push(e.b, opT);
          code.push([opT === "f" ? (cmp ? "fcmp" : "fop") : cmp ? "icmp" : "iop", e.o]);
          break;
        }
        case "f": {
          if (["sqrt", "abs"].includes(e.fn)) { push(e.args[0], "f"); code.push(["f1", e.fn]); break; }
          if (["max", "min"].includes(e.fn)) { push(e.args[0], "f"); push(e.args[1], "f"); code.push(["fop", e.fn]); break; }
          if (e.fn === "hypot") { push(e.args[0], "f"); code.push(["dup"]); code.push(["fop", "*"]); push(e.args[1], "f"); code.push(["dup"]); code.push(["fop", "*"]); code.push(["fop", "+"]); code.push(["f1", "sqrt"]); break; }
          if (INT_FNS.has(e.fn) || e.fn === "isprime") { e.args.forEach(a => push(a, "i")); helpers.add(e.fn); code.push(["call", e.fn]); break; }
          throw new Unsupported(e.fn);
        }
      }
      return real;
    }
    function push(e, want) { const got = expr(e, want); if (want === "f" && got === "i") code.push(["i2f"]); }

    // one pass over a stored-or-virtual vector; body() emits the accumulation with the element in x
    function each(name, body) {
      const v = virt[name];
      if (!v) throw new Unsupported("a list that has to be stored");
      const id = loops++, n = v.bases[0] + "_len";
      local("i" + id, "i32"); local("x", "f64"); if (v.bases[1]) local("y", "f64");
      code.push(["loop", id, v.bases[0]]);
      code.push(["load", v.bases[0], "i" + id], ["set", "x", "f64"]);
      if (v.bases[1]) code.push(["load", v.bases[1], "i" + id], ["set", "y", "f64"]);
      for (const st of v.stages) {
        if (st.map) { push(st.map, "f"); code.push(["set", "x", "f64"]); }
        else { expr(st.filter); code.push(["skipUnless", id]); }
      }
      body();
      code.push(["next", id]);
      return n;
    }
    const acc = (name, type, init) => { local(name, type); code.push(type === "f64" ? ["fconst", init] : ["iconst", init], ["set", name, type]); };
    const add = (name, value) => { code.push(["get", name, "f64"]); value(); code.push(["fop", "+"], ["set", name, "f64"]); };

    for (const s of ir.steps) {
      if (s.op === "let") { local(s.out, T(env[s.out])); push(s.e, env[s.out] === "f" ? "f" : undefined); code.push(["set", s.out, T(env[s.out])]); }
      else if (s.op === "map" || s.op === "filter") {
        const v = virt[s.src]; if (!v) throw new Unsupported("a list that has to be stored");
        virt[s.out] = { bases: v.bases, stages: [...v.stages, s.op === "map" ? { map: s.e } : { filter: s.e }] };
      } else if (s.op === "zip" && s.fn === "map") {
        const a = virt[s.a], b = virt[s.b];
        if (!a || !b || a.stages.length || b.stages.length || a.bases.length > 1) throw new Unsupported("pairing transformed lists");
        virt[s.out] = { bases: [s.a, s.b], stages: [{ map: s.e }] };
      } else if (s.op === "reduce2") {
        virt[s.out + "_pairs"] = { bases: [s.a, s.b], stages: [{ map: s.fn === "dot" ? { k: "b", o: "*", a: { k: "x" }, b: { k: "y" } } : { k: "b", o: "-", a: { k: "x" }, b: { k: "y" } } }] };
        acc(s.out, "f64", 0);
        each(s.out + "_pairs", () => add(s.out, () => code.push(["get", "x", "f64"], ...(s.fn === "dist" ? [["dup"], ["fop", "*"]] : []))));
        if (s.fn === "dist") code.push(["get", s.out, "f64"], ["f1", "sqrt"], ["set", s.out, "f64"]);
      } else if (s.op === "reduce" && LOOP_FNS.has(s.fn)) {
        const out = s.out, cnt = out + "_count";
        const counted = ["mean", "count", "var", "std"].includes(s.fn);
        if (counted) acc(cnt, "f64", 0);
        if (["sum", "mean", "norm", "var", "std"].includes(s.fn)) acc(out, "f64", 0);
        if (s.fn === "prod") acc(out, "f64", 1);
        if (s.fn === "max" || s.fn === "range") acc(s.fn === "max" ? out : out + "_hi", "f64", -Infinity);
        if (s.fn === "min" || s.fn === "range") acc(s.fn === "min" ? out : out + "_lo", "f64", Infinity);
        each(s.src, () => {
          if (counted) add(cnt, () => code.push(["fconst", 1]));
          if (["sum", "mean", "var", "std"].includes(s.fn)) add(out, () => code.push(["get", "x", "f64"]));
          if (s.fn === "norm") add(out, () => code.push(["get", "x", "f64"], ["dup"], ["fop", "*"]));
          if (s.fn === "prod") code.push(["get", out, "f64"], ["get", "x", "f64"], ["fop", "*"], ["set", out, "f64"]);
          for (const [nm, op] of [[s.fn === "max" ? out : s.fn === "range" ? out + "_hi" : null, "max"], [s.fn === "min" ? out : s.fn === "range" ? out + "_lo" : null, "min"]])
            if (nm) code.push(["get", nm, "f64"], ["get", "x", "f64"], ["fop", op], ["set", nm, "f64"]);
        });
        if (s.fn === "mean" || s.fn === "var" || s.fn === "std") code.push(["get", out, "f64"], ["get", cnt, "f64"], ["fop", "/"], ["set", out, "f64"]);
        if (s.fn === "var" || s.fn === "std") {
          const mean = out + "_mean";
          local(mean, "f64"); code.push(["get", out, "f64"], ["set", mean, "f64"]);
          acc(out, "f64", 0);
          each(s.src, () => add(out, () => code.push(["get", "x", "f64"], ["get", mean, "f64"], ["fop", "-"], ["dup"], ["fop", "*"])));
          code.push(["get", out, "f64"], ["get", cnt, "f64"], ["fop", "/"]);
          if (s.fn === "std") code.push(["f1", "sqrt"]);
          code.push(["set", out, "f64"]);
        }
        if (s.fn === "norm") code.push(["get", out, "f64"], ["f1", "sqrt"], ["set", out, "f64"]);
        if (s.fn === "count") { local(out, "i64"); code.push(["get", cnt, "f64"], ["f2i"], ["set", out, "i64"]); }
        if (s.fn === "range") { local(out, "f64"); code.push(["get", out + "_hi", "f64"], ["get", out + "_lo", "f64"], ["fop", "-"], ["set", out, "f64"]); }
        locals.set(out, s.fn === "count" ? "i64" : "f64");
      } else throw new Unsupported(s.op === "vec" ? `${s.fn} (it needs the whole list in memory)` : s.op === "reduce" ? `${s.fn} (it needs the whole list in memory)` : s.op);
    }
    const rt = env[ir.ret];
    if (rt === "vec") throw new Unsupported("returning a list");
    code.push(["get", ir.ret, T(rt)]);
    return { params, locals, code, result: T(rt), helpers: [...helpers], name: ir.name };
  }

  // ---------- WebAssembly: text, opcode bytes, and the binary module ----------
  const leb = n => { const out = []; n = BigInt(n); for (;;) { const b = Number(n & 0x7fn); n >>= 7n; if ((n === 0n && !(b & 0x40)) || (n === -1n && b & 0x40)) { out.push(b); return out; } out.push(b | 0x80); } };
  const uleb = n => { const out = []; do { let b = n & 0x7f; n >>>= 7; if (n) b |= 0x80; out.push(b); } while (n); return out; };
  const f64bytes = v => { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, v, true); return [...b]; };
  const VT = { i32: 0x7f, i64: 0x7e, f64: 0x7c };
  const WASM_HELPERS = {
    // each: [params, result, locals, body as [mnemonic, ...operands]]
    factorial: [["i64"], "i64", ["i64"], [["i64.const", 1], ["local.set", 1], ["block"], ["loop"], ["local.get", 0], ["i64.const", 1], ["i64.le_s"], ["br_if", 1], ["local.get", 1], ["local.get", 0], ["i64.mul"], ["local.set", 1], ["local.get", 0], ["i64.const", 1], ["i64.sub"], ["local.set", 0], ["br", 0], ["end"], ["end"], ["local.get", 1]]],
    fib: [["i64"], "i64", ["i64", "i64", "i64"], [["i64.const", 0], ["local.set", 1], ["i64.const", 1], ["local.set", 2], ["block"], ["loop"], ["local.get", 0], ["i64.eqz"], ["br_if", 1], ["local.get", 1], ["local.get", 2], ["i64.add"], ["local.set", 3], ["local.get", 2], ["local.set", 1], ["local.get", 3], ["local.set", 2], ["local.get", 0], ["i64.const", 1], ["i64.sub"], ["local.set", 0], ["br", 0], ["end"], ["end"], ["local.get", 1]]],
    gcd: [["i64", "i64"], "i64", ["i64"], [["block"], ["loop"], ["local.get", 1], ["i64.eqz"], ["br_if", 1], ["local.get", 0], ["local.get", 1], ["i64.rem_s"], ["local.set", 2], ["local.get", 1], ["local.set", 0], ["local.get", 2], ["local.set", 1], ["br", 0], ["end"], ["end"], ["local.get", 0]]],
    lcm: [["i64", "i64"], "i64", [], [["local.get", 0], ["local.get", 0], ["local.get", 1], ["call", "gcd"], ["i64.div_s"], ["local.get", 1], ["i64.mul"]]],
    isprime: [["i64"], "i32", ["i64"], [["local.get", 0], ["i64.const", 2], ["i64.lt_s"], ["if"], ["i32.const", 0], ["return"], ["end"], ["i64.const", 2], ["local.set", 1], ["block"], ["loop"], ["local.get", 1], ["local.get", 1], ["i64.mul"], ["local.get", 0], ["i64.gt_s"], ["br_if", 1], ["local.get", 0], ["local.get", 1], ["i64.rem_s"], ["i64.eqz"], ["if"], ["i32.const", 0], ["return"], ["end"], ["local.get", 1], ["i64.const", 1], ["i64.add"], ["local.set", 1], ["br", 0], ["end"], ["end"], ["i32.const", 1]]],
    sumto: [["i64", "i64"], "i64", ["i64"], [["i64.const", 0], ["local.set", 2], ["block"], ["loop"], ["local.get", 0], ["local.get", 1], ["i64.gt_s"], ["br_if", 1], ["local.get", 2], ["local.get", 0], ["i64.add"], ["local.set", 2], ["local.get", 0], ["i64.const", 1], ["i64.add"], ["local.set", 0], ["br", 0], ["end"], ["end"], ["local.get", 2]]],
    prodto: [["i64", "i64"], "i64", ["i64"], [["i64.const", 1], ["local.set", 2], ["block"], ["loop"], ["local.get", 0], ["local.get", 1], ["i64.gt_s"], ["br_if", 1], ["local.get", 2], ["local.get", 0], ["i64.mul"], ["local.set", 2], ["local.get", 0], ["i64.const", 1], ["i64.add"], ["local.set", 0], ["br", 0], ["end"], ["end"], ["local.get", 2]]],
  };
  const OPC = {
    "unreachable": 0x00, "block": 0x02, "loop": 0x03, "if": 0x04, "end": 0x0b, "br": 0x0c, "br_if": 0x0d, "return": 0x0f, "call": 0x10, "drop": 0x1a,
    "local.get": 0x20, "local.set": 0x21, "local.tee": 0x22, "f64.load": 0x2b,
    "i32.const": 0x41, "i64.const": 0x42, "f64.const": 0x44,
    "i32.eqz": 0x45, "i32.lt_u": 0x49, "i32.ge_u": 0x4f, "i64.eqz": 0x50, "i64.eq": 0x51, "i64.ne": 0x52, "i64.lt_s": 0x53, "i64.gt_s": 0x55, "i64.le_s": 0x57, "i64.ge_s": 0x59,
    "f64.eq": 0x61, "f64.ne": 0x62, "f64.lt": 0x63, "f64.gt": 0x64, "f64.le": 0x65, "f64.ge": 0x66,
    "i32.add": 0x6a, "i32.mul": 0x6c, "i32.shl": 0x74, "i64.add": 0x7c, "i64.sub": 0x7d, "i64.mul": 0x7e, "i64.div_s": 0x7f, "i64.rem_s": 0x81,
    "f64.abs": 0x99, "f64.neg": 0x9a, "f64.sqrt": 0x9f, "f64.add": 0xa0, "f64.sub": 0xa1, "f64.mul": 0xa2, "f64.div": 0xa3, "f64.min": 0xa4, "f64.max": 0xa5,
    "i64.trunc_f64_s": 0xb0, "f64.convert_i64_s": 0xb9,
  };
  function toWasm(ir) {
    const m = lower(ir);
    // helper functions come first so their indexes are fixed: helper k is function k, the main function is last
    const helperNames = [...new Set(m.helpers.flatMap(h => (h === "lcm" ? ["gcd", "lcm"] : [h])))];
    const fnIndex = Object.fromEntries(helperNames.map((h, i) => [h, i]));
    const mainIndex = helperNames.length;
    const usesVec = m.params.some(p => p.vec);
    // main function signature: vectors arrive as (pointer, length)
    const sigParams = [], idx = {};
    for (const p of m.params) {
      if (p.vec) { idx[p.name] = sigParams.length; sigParams.push("i32"); idx[p.name + "_len"] = sigParams.length; sigParams.push("i32"); }
      else { idx[p.name] = sigParams.length; sigParams.push(p.type); }
    }
    const localTypes = [];
    for (const [name, type] of m.locals) if (!(name in idx)) { idx[name] = sigParams.length + localTypes.length; localTypes.push(type); }
    // stack machine -> wasm instructions
    const ins = [];
    const SUFFIX = { "+": "add", "-": "sub", "*": "mul", "/": "div", max: "max", min: "min" };
    const CMPF = { "==": "eq", "!=": "ne", "<": "lt", ">": "gt", "<=": "le", ">=": "ge" };
    const CMPI = { "==": "eq", "!=": "ne", "<": "lt_s", ">": "gt_s", "<=": "le_s", ">=": "ge_s" };
    let dupTmp = null;
    for (const [op, a, b] of m.code) {
      if (op === "fconst") ins.push(["f64.const", a]);
      else if (op === "iconst") ins.push(["i64.const", a]);
      else if (op === "get") ins.push(["local.get", idx[a], a]);
      else if (op === "set") ins.push(["local.set", idx[a], a]);
      else if (op === "fop") ins.push(["f64." + SUFFIX[a]]);
      else if (op === "iop") ins.push(["i64." + ({ "+": "add", "-": "sub", "*": "mul", "%": "rem_s" })[a]]);
      else if (op === "fcmp") ins.push(["f64." + CMPF[a]]);
      else if (op === "icmp") ins.push(["i64." + CMPI[a]]);
      else if (op === "f1") ins.push(["f64." + a]);
      else if (op === "fneg") ins.push(["f64.neg"]);
      else if (op === "ineg") ins.push(["i64.const", -1], ["i64.mul"]);
      else if (op === "i2f") ins.push(["f64.convert_i64_s"]);
      else if (op === "f2i") ins.push(["i64.trunc_f64_s"]);
      else if (op === "dup") { if (dupTmp === null) { dupTmp = sigParams.length + localTypes.length; localTypes.push("f64"); } ins.push(["local.tee", dupTmp, "tmp"], ["local.get", dupTmp, "tmp"]); }
      else if (op === "call") ins.push(["call", fnIndex[a], a]);
      else if (op === "loop") ins.push(["i32.const", 0], ["local.set", idx["i" + a], "i" + a], ["block"], ["loop"], ["local.get", idx["i" + a], "i" + a], ["local.get", idx[b + "_len"], b + "_len"], ["i32.ge_u"], ["br_if", 1], ["block"]);
      else if (op === "load") ins.push(["local.get", idx[a], a], ["local.get", idx[b], b], ["i32.const", 3], ["i32.shl"], ["i32.add"], ["f64.load", 3, 0]);
      else if (op === "skipUnless") ins.push(["i32.eqz"], ["br_if", 0]);
      else if (op === "next") ins.push(["end"], ["local.get", idx["i" + a], "i" + a], ["i32.const", 1], ["i32.add"], ["local.set", idx["i" + a], "i" + a], ["br", 0], ["end"], ["end"]);
      else throw new Unsupported(op);
    }
    const encode = list => list.flatMap(([mn, a, b]) => {
      const op = [OPC[mn]];
      if (mn === "block" || mn === "loop" || mn === "if") return [...op, 0x40];
      if (mn === "i32.const" || mn === "i64.const") return [...op, ...leb(a)];
      if (mn === "f64.const") return [...op, ...f64bytes(a)];
      if (mn === "f64.load") return [...op, ...uleb(a), ...uleb(b)];
      if (["local.get", "local.set", "local.tee", "br", "br_if"].includes(mn)) return [...op, ...uleb(a)];
      if (mn === "call") return [...op, ...uleb(typeof a === "number" ? a : fnIndex[a])];
      return op;
    });
    const localDecl = types => { const groups = []; for (const t of types) { const g = groups[groups.length - 1]; if (g && g[1] === t) g[0]++; else groups.push([1, t]); } return [...uleb(groups.length), ...groups.flatMap(([n, t]) => [...uleb(n), VT[t]])]; };
    const funcs = [...helperNames.map(h => ({ name: h, params: WASM_HELPERS[h][0], result: WASM_HELPERS[h][1], locals: WASM_HELPERS[h][2], body: WASM_HELPERS[h][3] })),
      { name: m.name, params: sigParams, result: m.result, locals: localTypes, body: ins }];
    const sect = (id, bytes) => [id, ...uleb(bytes.length), ...bytes];
    const vec = items => [...uleb(items.length), ...items.flat()];
    const str = s => [...uleb(s.length), ...[...s].map(c => c.charCodeAt(0))];
    const types = vec(funcs.map(f => [0x60, ...vec(f.params.map(t => [VT[t]])), 1, VT[f.result]]));
    const bodies = funcs.map(f => { const b = [...localDecl(f.locals), ...encode(f.body), 0x0b]; return [...uleb(b.length), ...b]; });
    const exports = [[...str("run"), 0x00, ...uleb(mainIndex)]];
    if (usesVec) exports.push([...str("memory"), 0x02, 0x00]);
    const bytes = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
      ...sect(1, types), ...sect(3, vec(funcs.map((f, i) => uleb(i)))),
      ...(usesVec ? sect(5, [1, 0x00, 1]) : []),
      ...sect(7, vec(exports)), ...sect(10, vec(bodies))];
    // text with the opcode bytes of each instruction
    const name = f => `$${f.replace(/[^\w]/g, "_")}`;
    const lines = ["(module"];
    const fmt = (body, localNames) => {
      let depth = 2;
      return body.map(i => {
        const [mn, a, b] = i;
        if (mn === "end") depth--;
        const hex = encode([i]).map(x => x.toString(16).padStart(2, "0")).join(" ");
        let arg = "";
        if (mn === "local.get" || mn === "local.set" || mn === "local.tee") arg = " " + (b ? "$" + b : a);
        else if (mn === "call") arg = " " + name(typeof a === "number" ? helperNames[a] : a);
        else if (mn === "f64.load") arg = " align=8";
        else if (a !== undefined) arg = " " + (a === Infinity ? "inf" : a === -Infinity ? "-inf" : a);
        const text = "  ".repeat(depth) + mn + arg;
        if (mn === "block" || mn === "loop" || mn === "if") depth++;
        return { text, hex };
      });
    };
    const out = [];
    for (const f of funcs) {
      const isMain = f.name === m.name;
      const ps = isMain ? m.params.flatMap(p => (p.vec ? [`(param $${p.name} i32)`, `(param $${p.name}_len i32)`] : [`(param $${p.name} ${p.type})`])) : f.params.map(t => `(param ${t})`);
      out.push({ text: `  (func ${name(f.name)}${isMain ? ' (export "run")' : ""} ${ps.join(" ")} (result ${f.result})`, hex: "" });
      if (isMain) for (const [n, t] of m.locals) { if (!(n in idx) || idx[n] < sigParams.length) continue; out.push({ text: `    (local $${n} ${t})`, hex: "" }); }
      else if (f.locals.length) out.push({ text: `    (local ${f.locals.join(" ")})`, hex: "" });
      if (isMain && dupTmp !== null) out.push({ text: "    (local $tmp f64)", hex: "" });
      out.push(...fmt(f.body));
      out.push({ text: "  )", hex: "" });
    }
    if (usesVec) out.unshift({ text: '  (memory (export "memory") 1)', hex: "" });
    const listing = [{ text: "(module", hex: "" }, ...out, { text: ")", hex: "" }];
    return { listing, bytes: new Uint8Array(bytes), params: m.params, result: m.result };
  }

  // ---------- x86-64 (System V, Intel syntax): the same stack machine, held in registers ----------
  const X86_HELPERS = {
    factorial: ["eng_factorial:", "    mov rax, 1", ".Lfact:", "    cmp rdi, 1", "    jle .Lfact_done", "    imul rax, rdi", "    dec rdi", "    jmp .Lfact", ".Lfact_done:", "    ret"],
    fib: ["eng_fib:", "    xor eax, eax", "    mov rdx, 1", ".Lfib:", "    test rdi, rdi", "    jz .Lfib_done", "    lea rcx, [rax + rdx]", "    mov rax, rdx", "    mov rdx, rcx", "    dec rdi", "    jmp .Lfib", ".Lfib_done:", "    ret"],
    gcd: ["eng_gcd:", "    mov rax, rdi", ".Lgcd:", "    test rsi, rsi", "    jz .Lgcd_done", "    cqo", "    idiv rsi", "    mov rax, rsi", "    mov rsi, rdx", "    jmp .Lgcd", ".Lgcd_done:", "    ret"],
    lcm: ["eng_lcm:", "    push rdi", "    push rsi", "    call eng_gcd", "    mov rcx, rax", "    pop rsi", "    pop rax", "    cqo", "    idiv rcx", "    imul rax, rsi", "    ret"],
    isprime: ["eng_isprime:", "    xor eax, eax", "    cmp rdi, 2", "    jl .Lprime_done", "    mov rcx, 2", ".Lprime:", "    mov rax, rcx", "    imul rax, rcx", "    cmp rax, rdi", "    jg .Lprime_yes", "    mov rax, rdi", "    cqo", "    idiv rcx", "    test rdx, rdx", "    jz .Lprime_no", "    inc rcx", "    jmp .Lprime", ".Lprime_yes:", "    mov eax, 1", "    ret", ".Lprime_no:", "    xor eax, eax", ".Lprime_done:", "    ret"],
    sumto: ["eng_sumto:", "    xor eax, eax", ".Lsum:", "    cmp rdi, rsi", "    jg .Lsum_done", "    add rax, rdi", "    inc rdi", "    jmp .Lsum", ".Lsum_done:", "    ret"],
    prodto: ["eng_prodto:", "    mov rax, 1", ".Lprod:", "    cmp rdi, rsi", "    jg .Lprod_done", "    imul rax, rdi", "    inc rdi", "    jmp .Lprod", ".Lprod_done:", "    ret"],
  };
  const helperClosure = hs => [...new Set(hs.flatMap(h => (h === "lcm" ? ["gcd", "lcm"] : [h])))];

  // toX86(ir) is a complete assembly file. toX86(ir, { prefix }) returns its parts instead, with local
  // labels prefixed, so several functions can share one program (see metal.js).
  function toX86(ir, opts) {
    const m = lower(ir);
    const lines = [], slot = new Map();
    let frame = 0;
    const home = name => { if (!slot.has(name)) { frame += 8; slot.set(name, frame); } return `[rbp - ${slot.get(name)}]`; };
    const consts = new Map();
    const cst = v => { const key = Object.is(v, -0) ? "-0" : String(v); if (!consts.has(key)) consts.set(key, `.LC${consts.size}`); return consts.get(key); };
    const E = (...a) => lines.push(...a.map(s => "    " + s));
    // operand stack: each entry is a register; floats in xmm0..xmm7, integers in a fixed set of general registers
    const stack = [];
    const FREGS = ["xmm0", "xmm1", "xmm2", "xmm3", "xmm4", "xmm5", "xmm6", "xmm7"], IREGS = ["rax", "rcx", "rdx", "rsi", "rdi", "r8", "r9", "r10"];
    const nextF = () => FREGS[stack.filter(s => s.t === "f").length], nextI = () => IREGS[stack.filter(s => s.t !== "f").length];
    const pushF = () => { const r = nextF(); if (!r) throw new Unsupported("an expression this deep"); stack.push({ r, t: "f" }); return r; };
    const pushI = (t = "i") => { const r = nextI(); if (!r) throw new Unsupported("an expression this deep"); stack.push({ r, t }); return r; };
    const pop = () => stack.pop();
    const ARG_I = ["rdi", "rsi", "rdx", "rcx", "r8", "r9"];
    // prologue: spill arguments to their home slots
    let gi = 0, fi = 0;
    const entry = [];
    for (const p of m.params) {
      if (p.vec) { entry.push(`mov qword ptr ${home(p.name)}, ${ARG_I[gi++]}`, `mov qword ptr ${home(p.name + "_len")}, ${ARG_I[gi++]}`); }
      else if (p.type === "f64") entry.push(`movsd qword ptr ${home(p.name)}, ${FREGS[fi++]}`);
      else entry.push(`mov qword ptr ${home(p.name)}, ${ARG_I[gi++]}`);
    }
    if (gi > 6 || fi > 8) throw new Unsupported("more arguments than registers");
    const label = (id, what) => `.L${what}${id}`;
    for (const [op, a, b] of m.code) {
      if (op === "fconst") { const r = pushF(); E(`movsd ${r}, qword ptr [rip + ${cst(a)}]`); }
      else if (op === "iconst") { const r = pushI(); E(`mov ${r}, ${a}`); }
      else if (op === "get") { if (b === "f64") { const r = pushF(); E(`movsd ${r}, qword ptr ${home(a)}`); } else { const r = pushI(b === "i32" ? "b" : "i"); E(`mov ${r}, qword ptr ${home(a)}`); } }
      else if (op === "set") { const s = pop(); E(s.t === "f" ? `movsd qword ptr ${home(a)}, ${s.r}` : `mov qword ptr ${home(a)}, ${s.r}`); }
      else if (op === "fop") { const y = pop(), x = stack[stack.length - 1]; E(`${{ "+": "addsd", "-": "subsd", "*": "mulsd", "/": "divsd", max: "maxsd", min: "minsd" }[a]} ${x.r}, ${y.r}`); }
      else if (op === "iop") {
        const y = pop(), x = stack[stack.length - 1];
        if (a === "%") { if (x.r !== "rax" || stack.length !== 1) throw new Unsupported("% inside a larger expression"); E(`mov r11, ${y.r}`, "cqo", "idiv r11", "mov rax, rdx"); }
        else E(`${{ "+": "add", "-": "sub", "*": "imul" }[a]} ${x.r}, ${y.r}`);
      }
      else if (op === "fcmp" || op === "icmp") {
        const y = pop(), x = pop(), r = pushI("b");
        const cc = op === "fcmp" ? { "==": "e", "!=": "ne", "<": "b", ">": "a", "<=": "be", ">=": "ae" }[a] : { "==": "e", "!=": "ne", "<": "l", ">": "g", "<=": "le", ">=": "ge" }[a];
        E(op === "fcmp" ? `ucomisd ${x.r}, ${y.r}` : `cmp ${x.r}, ${y.r}`, `set${cc} r11b`, `movzx ${r}, r11b`);
      }
      else if (op === "f1") { const x = stack[stack.length - 1]; if (a === "sqrt") E(`sqrtsd ${x.r}, ${x.r}`); else { E(`movsd xmm15, qword ptr [rip + ${cst("absmask")}]`, `andpd ${x.r}, xmm15`); } }
      else if (op === "fneg") { const x = stack[stack.length - 1]; E(`movsd xmm15, qword ptr [rip + ${cst("signbit")}]`, `xorpd ${x.r}, xmm15`); }
      else if (op === "ineg") { const x = stack[stack.length - 1]; E(`neg ${x.r}`); }
      else if (op === "i2f") { const x = pop(), r = pushF(); E(`cvtsi2sd ${r}, ${x.r}`); }
      else if (op === "f2i") { const x = pop(), r = pushI(); E(`cvttsd2si ${r}, ${x.r}`); }
      else if (op === "dup") { const x = stack[stack.length - 1]; if (x.t === "f") { const r = pushF(); E(`movapd ${r}, ${x.r}`); } else { const r = pushI(x.t); E(`mov ${r}, ${x.r}`); } }
      else if (op === "call") {
        const n = { factorial: 1, fib: 1, isprime: 1, gcd: 2, lcm: 2, sumto: 2, prodto: 2 }[a];
        const args = stack.splice(stack.length - n, n);
        if (stack.length) throw new Unsupported("a function call inside a larger expression");
        // move arguments into rdi, rsi without clobbering each other
        const moves = args.map((s, k) => [ARG_I[k], s.r]);
        if (moves.length === 2 && moves[0][1] === "rsi" && moves[1][1] === "rdi") E("xchg rdi, rsi");
        else { for (const [to, from] of moves.slice().sort((p, q) => (p[0] === q[1] ? 1 : -1))) if (to !== from) E(`mov ${to}, ${from}`); }
        E(`call eng_${a}`);
        pushI(a === "isprime" ? "b" : "i");
      }
      else if (op === "loop") { E(`mov qword ptr ${home("i" + a)}, 0`); lines.push(`${label(a, "loop")}:`); E(`mov rax, qword ptr ${home("i" + a)}`, `cmp rax, qword ptr ${home(b + "_len")}`, `jae ${label(a, "done")}`); }
      else if (op === "load") { const r = pushF(); E(`mov r11, qword ptr ${home(a)}`, `mov rax, qword ptr ${home(b)}`, `movsd ${r}, qword ptr [r11 + rax*8]`); }
      else if (op === "skipUnless") { const s = pop(); E(`test ${s.r}, ${s.r}`, `jz ${label(a, "next")}`); }
      else if (op === "next") { lines.push(`${label(a, "next")}:`); E(`inc qword ptr ${home("i" + a)}`, `jmp ${label(a, "loop")}`); lines.push(`${label(a, "done")}:`); }
      else throw new Unsupported(op);
      if (stack.length > 8) throw new Unsupported("an expression this deep");
    }
    // the result is on the stack: floats return in xmm0, integers and booleans in rax
    const res = pop();
    if (res.t === "f" && res.r !== "xmm0") E(`movapd xmm0, ${res.r}`);
    if (res.t !== "f" && res.r !== "rax") E(`mov rax, ${res.r}`);
    const size = Math.ceil(frame / 16) * 16;
    const fn = ir.name;
    const out = [".intel_syntax noprefix", ".text", `.globl ${fn}`, `${fn}:`, "    push rbp", "    mov rbp, rsp", ...(size ? [`    sub rsp, ${size}`] : []), ...entry.map(s => "    " + s), ...lines, "    leave", "    ret"];

    const helpers = helperClosure(m.helpers);
    const constLines = [];
    if (consts.size) {
      constLines.push("", "# constants, placed after the code so the machine code below is one self-contained image");
      for (const [k, l] of consts) {
        if (k === "absmask") constLines.push(`${l}:`, "    .quad 0x7fffffffffffffff");
        else if (k === "signbit") constLines.push(`${l}:`, "    .quad 0x8000000000000000");
        else { const bits = new DataView(new ArrayBuffer(8)); bits.setFloat64(0, +k, true); constLines.push(`${l}:`, `    .quad 0x${bits.getBigUint64(0, true).toString(16).padStart(16, "0")}   # ${k}`); }
      }
    }
    if (opts && opts.prefix) {
      const body = [...out.slice(2).filter(l => !l.startsWith(".globl")), ...constLines].map(l => l.replace(/\.L(?=[A-Za-z])/g, `.L${opts.prefix}`));
      return { body, helpers, params: m.params, result: m.result };
    }
    for (const h of helpers) out.push("", ...X86_HELPERS[h]);
    out.push(...constLines);
    out.push("", '.section .note.GNU-stack,"",@progbits');
    return out.join("\n") + "\n";
  }


  // ---------- x86-64 machine code: an encoder for the instructions toX86 writes ----------
  // Two passes: lay out every instruction with short jumps, widen any jump that doesn't reach, repeat.
  const R64 = ["rax", "rcx", "rdx", "rbx", "rsp", "rbp", "rsi", "rdi", "r8", "r9", "r10", "r11", "r12", "r13", "r14", "r15"];
  const R32 = ["eax", "ecx", "edx", "ebx", "esp", "ebp", "esi", "edi", "r8d", "r9d", "r10d", "r11d", "r12d", "r13d", "r14d", "r15d"];
  const R8 = ["al", "cl", "dl", "bl", "spl", "bpl", "sil", "dil", "r8b", "r9b", "r10b", "r11b", "r12b", "r13b", "r14b", "r15b"];
  const CC = { o: 0, no: 1, b: 2, c: 2, nae: 2, ae: 3, nb: 3, nc: 3, e: 4, z: 4, ne: 5, nz: 5, be: 6, na: 6, a: 7, nbe: 7, s: 8, ns: 9, p: 10, np: 11, l: 12, nge: 12, ge: 13, nl: 13, le: 14, ng: 14, g: 15, nle: 15 };
  const SSE = { movsd: ["f2", 0x10], addsd: ["f2", 0x58], mulsd: ["f2", 0x59], subsd: ["f2", 0x5c], minsd: ["f2", 0x5d], divsd: ["f2", 0x5e], maxsd: ["f2", 0x5f], sqrtsd: ["f2", 0x51], movapd: ["66", 0x28], andpd: ["66", 0x54], xorpd: ["66", 0x57], ucomisd: ["66", 0x2e] };
  const ALU = { add: [0x01, 0x03, 0], or: [0x09, 0x0b, 1], and: [0x21, 0x23, 4], sub: [0x29, 0x2b, 5], xor: [0x31, 0x33, 6], cmp: [0x39, 0x3b, 7] };
  const fits8 = v => v >= -128 && v <= 127;
  const le32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];

  function operand(t) {
    t = t.trim().replace(/^(?:qword|dword|byte) ptr /, "");
    let i;
    if ((i = R64.indexOf(t)) >= 0) return { k: "r", r: i, w: 64 };
    if ((i = R32.indexOf(t)) >= 0) return { k: "r", r: i, w: 32 };
    if ((i = R8.indexOf(t)) >= 0) return { k: "r", r: i, w: 8 };
    if (/^xmm\d+$/.test(t)) return { k: "x", r: +t.slice(3) };
    if (/^-?(0x[0-9a-f]+|\d+)$/i.test(t)) return { k: "i", v: Number(t) };
    const m = t.match(/^\[(.+)\]$/);
    if (m) {
      const mem = { k: "m", base: null, index: null, scale: 1, disp: 0, rip: null };
      for (const part of m[1].replace(/\s*-\s*/g, " + -").split(/\s*\+\s*/)) {
        if (part === "rip") mem.rip = true;
        else if (/\*/.test(part)) { const [r, sc] = part.split("*"); mem.index = R64.indexOf(r.trim()); mem.scale = +sc; }
        else if (R64.includes(part)) { if (mem.base === null) mem.base = R64.indexOf(part); else mem.index = R64.indexOf(part); }
        else if (/^-?\d+$/.test(part)) mem.disp += +part;
        else mem.label = part;
      }
      return mem;
    }
    return { k: "l", name: t };
  }
  // ModRM (+ SIB + displacement) for reg field `reg` and register-or-memory operand `rm`
  function modrm(reg, rm, labelAt) {
    if (rm.k === "r" || rm.k === "x") return { bytes: [0xc0 | ((reg & 7) << 3) | (rm.r & 7)], rexB: rm.r >> 3, rexX: 0 };
    if (rm.rip) return { bytes: [((reg & 7) << 3) | 5, ...le32(0)], rexB: 0, rexX: 0, rip: rm.label };
    const base = rm.base, needSib = rm.index !== null || (base & 7) === 4;
    const mod = rm.disp === 0 && (base & 7) !== 5 ? 0 : fits8(rm.disp) ? 1 : 2;
    const out = [(mod << 6) | ((reg & 7) << 3) | (needSib ? 4 : base & 7)];
    if (needSib) out.push(({ 1: 0, 2: 1, 4: 2, 8: 3 }[rm.scale] << 6) | (((rm.index ?? 4) & 7) << 3) | (base & 7));
    if (mod === 1) out.push(rm.disp & 255); else if (mod === 2) out.push(...le32(rm.disp));
    return { bytes: out, rexB: base >> 3, rexX: rm.index !== null ? rm.index >> 3 : 0 };
  }
  const rex = (w, r, x, b, force) => (w || r || x || b || force ? [0x40 | (w << 3) | (r << 2) | (x << 1) | b] : []);
  // one instruction -> { bytes, fix } where fix describes a pc-relative field to patch after layout
  function encodeOne(mn, ops, long) {
    const [a, b] = ops;
    const enc = (prefix, w, reg, rm, opcode, force8) => {
      const m = modrm(reg, rm);
      const force = force8 && ((rm.k === "r" && rm.w === 8 && rm.r >= 4) || (reg >= 4 && reg < 8 && force8 === "reg8"));
      const bytes = [...prefix, ...rex(w, reg >> 3, m.rexX, m.rexB, force), ...opcode, ...m.bytes];
      return m.rip ? { bytes, fix: { at: bytes.length - 4, label: m.rip, rel: "rip" } } : { bytes };
    };
    if (SSE[mn]) {
      const [pre, op] = SSE[mn];
      const store = mn === "movsd" && a.k === "m";
      const [reg, rm] = store ? [b.r, a] : [a.r, b];
      return enc([parseInt(pre, 16)], 0, reg, rm, [0x0f, store ? 0x11 : op]);
    }
    if (mn === "cvtsi2sd") return enc([0xf2], 1, a.r, b, [0x0f, 0x2a]);
    if (mn === "cvttsd2si") return enc([0xf2], 1, a.r, b, [0x0f, 0x2c]);
    if (mn === "cvtsd2si") return enc([0xf2], 1, a.r, b, [0x0f, 0x2d]);
    if (mn === "syscall") return { bytes: [0x0f, 0x05] };
    if (mn === "mov") {
      if (a.k === "r" && b.k === "i") {
        if (a.w === 32) return { bytes: [...rex(0, 0, 0, a.r >> 3), 0xb8 + (a.r & 7), ...le32(b.v)] };
        return enc([], 1, 0, a, [0xc7]).bytes ? { bytes: [...enc([], 1, 0, a, [0xc7]).bytes, ...le32(b.v)] } : null;
      }
      if (a.k === "m" && b.k === "i") { const e = enc([], 1, 0, a, [0xc7]); return { bytes: [...e.bytes, ...le32(b.v)] }; }
      if (b.k === "r" && b.w === 8) return enc([], 0, b.r, a, [0x88], b.r >= 4 && b.r < 8 ? "reg8" : false);
      if (b.k === "r") return enc([], a.w !== 32 ? 1 : 0, b.r, a, [0x89]);
      return enc([], a.w !== 32 ? 1 : 0, a.r, b, [0x8b]);
    }
    if (ALU[mn]) {
      const [toRm, toReg, ext] = ALU[mn];
      const w = (a.w || 64) === 64 ? 1 : 0;
      if (b.k === "i") { const e = enc([], w, ext, a, [fits8(b.v) ? 0x83 : 0x81]); return { bytes: [...e.bytes, ...(fits8(b.v) ? [b.v & 255] : le32(b.v))] }; }
      if (b.k === "m") return enc([], w, a.r, b, [toReg]);
      return enc([], w, b.r, a, [toRm]);
    }
    if (mn === "test") return enc([], a.w === 32 ? 0 : 1, b.r, a, [0x85]);
    if (mn === "imul") return enc([], 1, a.r, b, [0x0f, 0xaf]);
    if (mn === "lea") return enc([], 1, a.r, b, [0x8d]);
    if (mn === "xchg") return enc([], 1, b.r, a, [0x87]);
    if (mn === "movzx") return enc([], 1, a.r, b, [0x0f, 0xb6], true);
    if (/^set/.test(mn)) return enc([], 0, 0, a, [0x0f, 0x90 | CC[mn.slice(3)]], true);
    const unary = { idiv: [0xf7, 7], div: [0xf7, 6], neg: [0xf7, 3], inc: [0xff, 0], dec: [0xff, 1] }[mn];
    if (unary) return enc([], 1, unary[1], a, [unary[0]]);
    if (mn === "push") return { bytes: [...rex(0, 0, 0, a.r >> 3), 0x50 + (a.r & 7)] };
    if (mn === "pop") return { bytes: [...rex(0, 0, 0, a.r >> 3), 0x58 + (a.r & 7)] };
    if (mn === "cqo") return { bytes: [0x48, 0x99] };
    if (mn === "leave") return { bytes: [0xc9] };
    if (mn === "ret") return { bytes: [0xc3] };
    if (mn === "call") return { bytes: [0xe8, 0, 0, 0, 0], fix: { at: 1, label: a.name, rel: "rel32" } };
    if (mn === "jmp") return long ? { bytes: [0xe9, 0, 0, 0, 0], fix: { at: 1, label: a.name, rel: "rel32" } } : { bytes: [0xeb, 0], fix: { at: 1, label: a.name, rel: "rel8" } };
    if (mn[0] === "j" && CC[mn.slice(1)] !== undefined) {
      const c = CC[mn.slice(1)];
      return long ? { bytes: [0x0f, 0x80 | c, 0, 0, 0, 0], fix: { at: 2, label: a.name, rel: "rel32" } } : { bytes: [0x70 | c, 0], fix: { at: 1, label: a.name, rel: "rel8" } };
    }
    throw new Unsupported(`encoding ${mn}`);
  }
  function encodeX86(asm) {
    const items = [];
    for (const raw of asm.split("\n")) {
      const line = raw.replace(/#.*/, "").trim();
      if (!line) { items.push({ text: raw, kind: "blank" }); continue; }
      if (/^\.section/.test(line)) break;
      if (/^[\w.]+:$/.test(line)) { items.push({ text: raw, kind: "label", name: line.slice(0, -1) }); continue; }
      if (/^\.ascii /.test(line)) {
        const str = JSON.parse(line.slice(7).trim());
        items.push({ text: raw, kind: "data", bytes: [...new TextEncoder().encode(str)] });
        continue;
      }
      if (/^\.quad /.test(line)) { const v = BigInt(line.split(/\s+/)[1]); const b = []; for (let k = 0n; k < 8n; k++) b.push(Number((v >> (8n * k)) & 255n)); items.push({ text: raw, kind: "data", bytes: b }); continue; }
      if (/^\./.test(line)) { items.push({ text: raw, kind: "directive" }); continue; }
      const sp = line.indexOf(" ");
      const mn = sp < 0 ? line : line.slice(0, sp), args = sp < 0 ? [] : line.slice(sp + 1).split(/,(?![^\[]*\])/).map(operand);
      items.push({ text: raw, kind: "ins", mn, args, long: false });
    }
    for (let pass = 0; pass < 20; pass++) {
      let pc = 0; const labels = {};
      for (const it of items) {
        it.at = pc;
        if (it.kind === "label") labels[it.name] = pc;
        if (it.kind === "ins") { it.enc = encodeOne(it.mn, it.args, it.long); pc += it.enc.bytes.length; }
        if (it.kind === "data") pc += it.bytes.length;
      }
      let grew = false;
      for (const it of items) {
        if (it.kind !== "ins" || !it.enc.fix) continue;
        const target = labels[it.enc.fix.label];
        if (target === undefined) throw new Unsupported(`label ${it.enc.fix.label}`);
        const rel = target - (it.at + it.enc.bytes.length);
        if (it.enc.fix.rel === "rel8" && !fits8(rel)) { it.long = true; grew = true; continue; }
        const at = it.enc.fix.at;
        if (it.enc.fix.rel === "rel8") it.enc.bytes[at] = rel & 255;
        else le32(rel).forEach((b, k) => (it.enc.bytes[at + k] = b));
      }
      if (!grew) {
        const bytes = items.flatMap(it => (it.kind === "ins" ? it.enc.bytes : it.kind === "data" ? it.bytes : []));
        const hex = b => b.map(x => x.toString(16).padStart(2, "0")).join(" ");
        const listing = items.filter(it => it.kind !== "blank").map(it => ({ text: it.text, hex: it.kind === "ins" ? hex(it.enc.bytes) : it.kind === "data" ? hex(it.bytes) : "", at: it.at }));
        return { listing, bytes: new Uint8Array(bytes) };
      }
    }
    throw new Unsupported("jump layout");
  }

  // ---------- all targets for one IR ----------
  const TARGETS = {
    js: { name: "JavaScript", make: toJS },
    c: { name: "C", make: toC },
    rust: { name: "Rust", make: toRust },
    go: { name: "Go", make: toGo },
    x86: { name: "x86-64", make: toX86 },
    x86bytes: { name: "x86-64 machine code", make: ir => { const asm = toX86(ir); return { asm, ...encodeX86(asm) }; } },
    wasm: { name: "WebAssembly", make: ir => toWasm(ir) },
  };
  function generate(ir, which) {
    const t = TARGETS[which];
    if (!ir) return { ok: false, error: "no neutral form" };
    try { return { ok: true, out: t.make(ir) }; }
    catch (e) { if (e instanceof Unsupported) return { ok: false, error: e.message }; throw e; }
  }

  const Targets = { generate, TARGETS, infer, Unsupported, encodeX86, toX86, X86_HELPERS, helperClosure };
  if (typeof module !== "undefined" && module.exports) module.exports = Targets;
  else root.EngTargets = Targets;
})(typeof window !== "undefined" ? window : globalThis);
