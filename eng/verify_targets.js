// Run generated code in every target language on the corpus test inputs.
// Input (argv[2]): JSON [{id, ir, args: [[...], ...]}]. Output (stdout): JSON {id: {target: [result per test] | {error}}}.
// Each language is built once for all cases: one C program, one assembly program, one Rust crate, one Go module.
const fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
const Targets = require("./targets.js");

const cases = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const results = Object.fromEntries(cases.map(c => [c.id, {}]));
const work = fs.mkdtempSync(path.join(os.tmpdir(), "eng-targets-"));
const sh = (cmd, cwd) => cp.execSync(cmd, { cwd, stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 << 20 }).toString();

const kinds = c => { const env = Targets.infer(c.ir); return { env, params: c.ir.params.map(p => (p.t === "vec" ? "vec" : env[p.name])), ret: env[c.ir.ret] }; };
const num = (v, t) => (t === "i" ? String(Math.trunc(v)) : Number.isInteger(v) ? v + ".0" : String(v));

// ---------- JavaScript and WebAssembly run here ----------
for (const c of cases) {
  const js = Targets.generate(c.ir, "js");
  if (js.ok) {
    try {
      const fn = new Function(js.out + `\nreturn ${c.ir.name};`)();
      results[c.id].js = c.args.map(a => fn(...JSON.parse(JSON.stringify(a))));
    } catch (e) { results[c.id].js = { error: String(e) }; }
  } else results[c.id].js = { unsupported: js.error };

  const w = Targets.generate(c.ir, "wasm");
  if (!w.ok) { results[c.id].wasm = { unsupported: w.error }; continue; }
  try {
    const inst = new WebAssembly.Instance(new WebAssembly.Module(w.out.bytes), {});
    results[c.id].wasm = c.args.map(args => {
      const call = [];
      let offset = 0;
      w.out.params.forEach((p, k) => {
        if (p.vec) {
          const view = new Float64Array(inst.exports.memory.buffer, offset, args[k].length);
          view.set(args[k]); call.push(offset, args[k].length); offset += args[k].length * 8;
        } else call.push(p.type === "i64" ? BigInt(Math.trunc(args[k])) : args[k]);
      });
      const r = inst.exports.run(...call);
      return w.out.result === "i32" ? !!r : typeof r === "bigint" ? Number(r) : r;
    });
  } catch (e) { results[c.id].wasm = { error: String(e) }; }
}

// ---------- C and x86-64 share a C test driver ----------
function cDriver(list, target) {
  const lines = ["#include <stdio.h>", "#include <stdbool.h>", "#include <stdlib.h>", "#include <math.h>"];
  const CT = { f: "double", i: "long long", b: "bool" };
  for (const c of list) {
    const k = kinds(c), fn = `t_${c.id}`;
    const ps = k.params.map((t, i) => (t === "vec" ? "const double *, size_t" : CT[t]));
    if (k.ret === "vec") ps.push("size_t *");
    lines.push(`${k.ret === "vec" ? "double *" : CT[k.ret] + " "}${fn}(${ps.join(", ") || "void"});`);
  }
  lines.push("static void pd(double v) { if (isnan(v)) printf(\"null\"); else if (isinf(v)) printf(v > 0 ? \"1e999\" : \"-1e999\"); else printf(\"%.17g\", v); }", "int main(void) {");
  for (const c of list) {
    const k = kinds(c), fn = `t_${c.id}`;
    lines.push(`    printf("%s\\t[", "${c.id}");`);
    c.args.forEach((args, ti) => {
      const call = [], decl = [];
      k.params.forEach((t, i) => {
        if (t === "vec") { const n = args[i].length; decl.push(`double v${ti}_${i}[${n || 1}] = {${args[i].map(x => num(x, "f")).join(", ") || "0"}};`); call.push(`v${ti}_${i}`, String(n)); }
        else call.push(num(args[i], t));
      });
      lines.push("    {", ...decl.map(d => "        " + d));
      if (ti) lines.push('        printf(",");');
      if (k.ret === "vec") lines.push(`        size_t on; double *r = ${fn}(${[...call, "&on"].join(", ")});`, '        printf("["); for (size_t i = 0; i < on; i++) { if (i) printf(","); pd(r[i]); } printf("]"); free(r);');
      else if (k.ret === "f") lines.push(`        pd(${fn}(${call.join(", ")}));`);
      else if (k.ret === "i") lines.push(`        printf("%lld", ${fn}(${call.join(", ")}));`);
      else lines.push(`        printf(${fn}(${call.join(", ")}) ? "true" : "false");`);
      lines.push("    }");
    });
    lines.push('    printf("]\\n");');
  }
  lines.push("    return 0;", "}");
  return lines.join("\n");
}
function runNative(target, build) {
  const list = [], dir = path.join(work, target);
  fs.mkdirSync(dir);
  for (const c of cases) {
    const g = Targets.generate(c.ir, target);
    if (!g.ok) { results[c.id][target] = { unsupported: g.error }; continue; }
    list.push({ ...c, code: g.out });
  }
  if (!list.length) return;
  try {
    const out = build(list, dir);
    for (const line of out.trim().split("\n")) {
      const [id, json] = line.split("\t");
      results[id][target] = JSON.parse(json);
    }
  } catch (e) {
    for (const c of list) results[c.id][target] = { error: String(e.stderr || e).slice(0, 2000) };
  }
}
const rename = (code, from, to) => code.replace(new RegExp(`\\b${from}\\b`, "g"), to);

runNative("c", (list, dir) => {
  list.forEach(c => fs.writeFileSync(path.join(dir, `f${c.id}.c`), rename(c.code, c.ir.name, `t_${c.id}`)));
  fs.writeFileSync(path.join(dir, "main.c"), cDriver(list, "c"));
  sh(`gcc -O1 -std=c11 -w -o run main.c ${list.map(c => `f${c.id}.c`).join(" ")} -lm`, dir);
  return sh("./run", dir);
});
runNative("x86", (list, dir) => {
  list.forEach(c => fs.writeFileSync(path.join(dir, `f${c.id}.s`), rename(c.code, c.ir.name, `t_${c.id}`)));
  // machine code: our encoder's bytes must equal what the GNU assembler produces for the same source
  for (const c of list) {
    const mine = Targets.generate(c.ir, "x86bytes");
    if (!mine.ok) { results[c.id].x86bytes = { unsupported: mine.error }; continue; }
    sh(`as -o f${c.id}.o f${c.id}.s && objcopy -O binary -j .text f${c.id}.o f${c.id}.bin`, dir);
    const gnu = fs.readFileSync(path.join(dir, `f${c.id}.bin`));
    const ours = Buffer.from(mine.out.bytes);
    if (gnu.equals(ours)) results[c.id].x86bytes = "same bytes as GNU as";
    else {
      let k = 0; while (k < gnu.length && gnu[k] === ours[k]) k++;
      results[c.id].x86bytes = { error: `differs from GNU as at byte ${k}: as ${gnu.subarray(k, k + 8).toString("hex")} vs ours ${ours.subarray(k, k + 8).toString("hex")}` };
    }
  }
  fs.writeFileSync(path.join(dir, "main.c"), cDriver(list, "x86"));
  sh(`gcc -O1 -w -o run main.c ${list.map(c => `f${c.id}.s`).join(" ")} -lm`, dir);
  return sh("./run", dir);
});
runNative("rust", (list, dir) => {
  const RT = { f: "f64", i: "i64", b: "bool" };
  const mods = list.map(c => `#[allow(dead_code, unused_parens, unused_mut)]\nmod m${c.id} {\n${c.code.replace(new RegExp(`^fn ${c.ir.name}\\b`, "m"), `pub fn ${c.ir.name}`)}\n}`);
  const main = ["fn p(v: f64) -> String { if v.is_nan() { \"null\".into() } else if v.is_infinite() { if v > 0.0 { \"1e999\".into() } else { \"-1e999\".into() } } else { format!(\"{:e}\", v) } }", "fn main() {"];
  for (const c of list) {
    const k = kinds(c);
    const calls = c.args.map(args => {
      const a = k.params.map((t, i) => (t === "vec" ? `&[${args[i].map(x => num(x, "f")).join(", ")}][..]` : t === "i" ? `${num(args[i], "i")}i64` : `${num(args[i], "f")}f64`));
      const call = `m${c.id}::${c.ir.name}(${a.join(", ")})`;
      return k.ret === "vec" ? `format!("[{}]", ${call}.iter().map(|&x| p(x)).collect::<Vec<_>>().join(","))` : k.ret === "f" ? `p(${call})` : `format!("{}", ${call})`;
    });
    main.push(`    println!("{}\\t[{}]", "${c.id}", vec![${calls.join(", ")}].join(","));`);
  }
  main.push("}");
  fs.writeFileSync(path.join(dir, "main.rs"), mods.join("\n\n") + "\n\n" + main.join("\n") + "\n");
  sh("rustc -O --edition 2021 -A warnings -o run main.rs", dir);
  return sh("./run", dir);
});
runNative("go", (list, dir) => {
  fs.writeFileSync(path.join(dir, "go.mod"), "module engtest\n\ngo 1.23\n");
  const imports = [], body = [];
  for (const c of list) {
    const pkg = `f${c.id}`;
    fs.mkdirSync(path.join(dir, pkg));
    fs.writeFileSync(path.join(dir, pkg, "f.go"), c.code.replace(/^package main/, `package ${pkg}`) + `\nvar Run = ${c.ir.name}\n`);
    imports.push(`\t"engtest/${pkg}"`);
    const k = kinds(c);
    const calls = c.args.map(args => {
      const a = k.params.map((t, i) => (t === "vec" ? `[]float64{${args[i].map(x => num(x, "f")).join(", ")}}` : t === "i" ? num(args[i], "i") : `float64(${num(args[i], "f")})`));
      const call = `${pkg}.Run(${a.join(", ")})`;
      return k.ret === "vec" ? `vec(${call})` : k.ret === "f" ? `p(${call})` : `fmt.Sprint(${call})`;
    });
    body.push(`\tfmt.Printf("%s\\t[%s]\\n", "${c.id}", strings.Join([]string{${calls.join(", ")}}, ","))`);
  }
  const main = `package main\n\nimport (\n\t"fmt"\n\t"math"\n\t"strconv"\n\t"strings"\n${imports.join("\n")}\n)\n\nfunc p(v float64) string {\n\tif math.IsNaN(v) {\n\t\treturn "null"\n\t}\n\tif math.IsInf(v, 0) {\n\t\tif v > 0 {\n\t\t\treturn "1e999"\n\t\t}\n\t\treturn "-1e999"\n\t}\n\treturn strconv.FormatFloat(v, 'g', 17, 64)\n}\n\nfunc vec(xs []float64) string {\n\tparts := []string{}\n\tfor _, x := range xs {\n\t\tparts = append(parts, p(x))\n\t}\n\treturn "[" + strings.Join(parts, ",") + "]"\n}\n\nfunc main() {\n${body.join("\n")}\n}\n`;
  fs.writeFileSync(path.join(dir, "main.go"), main);
  sh("go build -o run .", dir);
  return sh("./run", dir);
});

fs.rmSync(work, { recursive: true, force: true });
process.stdout.write(JSON.stringify(results));
