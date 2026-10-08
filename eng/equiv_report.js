// For each function in table.json: are all its phrasings provably the same program?
// Prints JSON {name: {verdict, form}} where verdict is "proved", "agree" (random inputs only),
// "different" or "n/a" (a phrasing has no neutral form, e.g. text or files).
const Eng = require("./eng.js"), Equiv = require("./equiv.js"), Targets = require("./targets.js");
const table = JSON.parse(require("fs").readFileSync(process.argv[2], "utf8"));
const run = (ir, args) => new Function(Targets.generate(ir, "js").out + `\nreturn ${ir.name};`)()(...JSON.parse(JSON.stringify(args)));
const out = {};
for (const f of table) {
  const irs = f.phrasings.map(p => Eng.compile(p.english).ir);
  if (irs.some(x => !x)) { out[f.name] = { verdict: "n/a" }; continue; }
  const form = Equiv.show(Equiv.canonical(irs[0]), irs[0].params.map(p => p.name));
  if (irs.length < 2) { out[f.name] = { verdict: "single", form }; continue; }
  const rs = irs.slice(1).map(ir => Equiv.compare(irs[0], ir, run));
  const verdict = rs.every(r => r.verdict === "proved") ? "proved" : rs.some(r => r.verdict === "different") ? "different" : "agree";
  out[f.name] = { verdict, form };
}
process.stdout.write(JSON.stringify(out));
