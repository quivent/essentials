// Python -> English for each reference implementation.
// Input: JSON [{name, reference}]. Output: JSON {name: {english} | {error}}, where "same" says whether the
// English compiles to a program provably equal to the one read from the Python.
const Eng = require("./eng.js"), Decompile = require("./decompile.js"), Equiv = require("./equiv.js");
const refs = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
const out = {};
for (const r of refs) {
  try {
    const ir = Decompile.fromPython(r.reference);
    const english = Decompile.toEnglish(ir);
    const back = Eng.compile(english);
    if (!back.ok) throw new Error(`the English doesn't compile: ${back.error}`);
    const same = !!back.ir && Equiv.key(Equiv.canonical(back.ir)) === Equiv.key(Equiv.canonical(ir));
    out[r.name] = { english, same };
  } catch (e) { out[r.name] = { error: e.message }; }
}
process.stdout.write(JSON.stringify(out));
