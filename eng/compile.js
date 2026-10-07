// Compile a JSON array of sentences from stdin; print a JSON array of results.
const Eng = require("./eng.js");
let input = "";
process.stdin.on("data", d => (input += d));
process.stdin.on("end", () => process.stdout.write(JSON.stringify(JSON.parse(input).map(s => Eng.compile(s)))));
