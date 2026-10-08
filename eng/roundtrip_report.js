// English -> neutral form -> English -> neutral form, for every sentence in table.json that has a neutral form.
// Prints JSON {total, same, failures: [{english, why}]}; "same" means the recovered sentence compiles to a
// program provably equal to the original.
const Eng = require("./eng.js"), Decompile = require("./decompile.js"), Equiv = require("./equiv.js");
const table = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
let total = 0, same = 0;
const failures = [];
for (const f of table) for (const p of f.phrasings) {
  const r = Eng.compile(p.english);
  if (!r.ir) continue;
  total++;
  try {
    const english = Decompile.toEnglish(r.ir);
    const back = Eng.compile(english);
    if (back.ir && Equiv.key(Equiv.canonical(back.ir)) === Equiv.key(Equiv.canonical(r.ir))) { same++; p.recovered = english; }
    else failures.push({ english: p.english, why: `recovered "${english}", which is a different program` });
  } catch (e) { failures.push({ english: p.english, why: e.message }); }
}
process.stdout.write(JSON.stringify({ total, same, failures }));
