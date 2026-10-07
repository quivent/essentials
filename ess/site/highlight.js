// Shared syntax highlighting for the Ess site: Ess lines are split into certainty-marked segments.
window.EssHL = (() => {
const esc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ---------- Ess highlighter: splits each line into marked segments ---------- */
const ESS_KW = new Set("ess target use style term shape fn on module test invariant eg let each if else when is give fail try recover".split(" "));
function essTokens(text, atStart) {
  let out = "";
  const re = /"[^"]*"|`[^`]*`|[A-Za-z_]+|[^"`A-Za-z_]+/g;
  let m, first = atStart;
  while ((m = re.exec(text))) {
    const t = m[0];
    if (t[0] === '"' || t[0] === "`") out += `<span class="str">${esc(t)}</span>`;
    else if (/^[A-Za-z_]+$/.test(t) && first && ESS_KW.has(t)) out += `<span class="kw">${t}</span>`;
    else out += esc(t);
    if (/\S/.test(t)) first = false;
  }
  return out;
}
function essLine(line) {
  const indent = line.match(/^\s*/)[0];
  let body = line.slice(indent.length);
  // split off the note (# outside strings)
  let note = "";
  let inStr = false, q = "";
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) { if (c === q) inStr = false; continue; }
    if (c === '"' || c === "`") { inStr = true; q = c; continue; }
    if (c === "#" && (i === 0 || body[i - 1] === " ")) { note = body.slice(i); body = body.slice(0, i); break; }
  }
  // split on standalone markers
  const parts = [];
  let kind = "step", buf = "", start = true;
  inStr = false;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) { buf += c; if (c === q) inStr = false; continue; }
    if (c === '"' || c === "`") { inStr = true; q = c; buf += c; continue; }
    const standalone = (i === 0 || body[i - 1] === " ") && (i + 1 === body.length || body[i + 1] === " ");
    if (standalone && (c === "!" || c === "~" || c === "?")) {
      if (buf) parts.push([kind, buf]);
      kind = c === "!" ? "must" : c === "~" ? "rough" : "open";
      parts.push([kind, null, c]);
      buf = "";
      continue;
    }
    buf += c;
  }
  if (buf) parts.push([kind, buf]);
  let html = esc(indent), firstText = true;
  for (const [k, t, mark] of parts) {
    if (mark) { html += `<span class="seg s-${k}"><span class="mk ${k}">${mark}</span></span>`; continue; }
    const lead = t.match(/^\s*/)[0], trail = t.match(/\s*$/)[0];
    const core = t.slice(lead.length, t.length - trail.length || undefined);
    const cls = k === "step" ? "" : ` m-${k}`;
    html += esc(lead) + (core ? `<span class="seg s-${k}${cls}">${essTokens(core, firstText && k === "step")}</span>` : "") + esc(trail);
    if (core) firstText = false;
  }
  if (note) html += `<span class="seg s-note m-note">${esc(note)}</span>`;
  return html;
}

/* ---------- target-language highlighter ---------- */
const KW = {
  rs: "fn let mut match if else return pub struct enum impl use self Self Some None Ok Err true false for in".split(" "),
  json: [], txt: [],
  py: "def return if not and or in import from raise for while class None True False with as".split(" "),
  go: "func return if else for range switch case var const type package import nil true false".split(" "),
  ts: "function const let return if throw new for continue export import type interface undefined true false".split(" "),
  sh: "pip python".split(" "),
};
function codeLine(line, lang) {
  const kw = new Set(KW[lang]);
  if (lang === "txt") return /^#|^\*\*/.test(line) ? `<span class="kw">${esc(line)}</span>` : esc(line);
  const cm = { py: "#", sh: "#", json: "(?!)" }[lang] || "\\/\\/|\\/\\*|^\\s*\\*(?!\\w)";
  const re = new RegExp(`((?:${cm}).*$)|("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')|\\b(\\d[\\d_*]*)\\b|\\b([A-Za-z_]+)\\b`, "g");
  let out = "", last = 0, m;
  while ((m = re.exec(line))) {
    out += esc(line.slice(last, m.index));
    if (m[1]) out += `<span class="cm">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="str">${esc(m[2])}</span>`;
    else if (m[3]) out += `<span class="num">${esc(m[3])}</span>`;
    else out += kw.has(m[4]) ? `<span class="kw">${m[4]}</span>` : esc(m[4]);
    last = re.lastIndex;
  }
  return out + esc(line.slice(last));
}

function render(pre, src, fn) {
  pre.innerHTML = src.split("\n").map((l, i) => `<span class="ln" data-i="${i}">${fn(l)}</span>`).join("");
}


return { esc, essLine, codeLine, render };
})();
