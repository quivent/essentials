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
  c: "double long size_t bool static const return for if else while include void int char sizeof true false".split(" "),
  asm: [],
  json: [], txt: [],
  py: "def return if not and or in import from raise for while class None True False with as".split(" "),
  go: "func return if else for range switch case var const type package import nil true false".split(" "),
  ts: "function const let return if throw new for continue export import type interface undefined true false".split(" "),
  sh: "pip python".split(" "),
};
function codeLine(line, lang) {
  const kw = new Set(KW[lang]);
  if (lang === "txt") return /^#|^\*\*/.test(line) ? `<span class="kw">${esc(line)}</span>` : esc(line);
  const cm = { py: "#", sh: "#", asm: "#", json: "(?!)" }[lang] || "\\/\\/|\\/\\*|^\\s*\\*(?!\\w)";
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


/* ---------- Eng highlighter: each sentence is styled by the certainty of its verb ---------- */
const ENG_KIND = [
  ["must", /\b(must|never|always)\b/i],
  ["open", /\b(choose|either)\b/i],
  ["rough", /\b(should|ideally|about)\b/i],
];
const ENG_RESERVED = /\b(means|gives back|gives|give|refuse with|is refused|are refused|For example|For any|at most|at least|up to|fewer than|more than|exactly|between|each|unless|only if|otherwise|When|Every|To)\b/g;
function engWords(text) {
  let out = "", last = 0, m;
  const re = /"[^"]*"|`[^`]*`/g;
  const words = t => esc(t)
    .replace(ENG_RESERVED, w => `<span class="kw">${w}</span>`)
    .replace(/\b(must|never|always|choose|either|should|ideally|about)\b/gi, w => {
      const k = ENG_KIND.find(([, r]) => r.test(w));
      return k ? `<span class="mk ${k[0]}">${w}</span>` : w;
    });
  while ((m = re.exec(text))) {
    out += words(text.slice(last, m.index)) + `<span class="str">${esc(m[0])}</span>`;
    last = re.lastIndex;
  }
  return out + words(text.slice(last));
}
function engLine(line) {
  const indent = line.match(/^\s*/)[0];
  const body = line.slice(indent.length);
  let html = esc(indent);
  // split into parenthetical notes and sentences
  const parts = body.split(/(\([^)]*\))/);
  for (const part of parts) {
    if (!part) continue;
    if (/^\(.*\)$/.test(part)) { html += `<span class="seg s-note m-note">${esc(part)}</span>`; continue; }
    for (const sent of part.split(/(?<=[.;:])(\s+)/)) {
      if (!sent.trim()) { html += esc(sent); continue; }
      const k = (ENG_KIND.find(([, r]) => r.test(sent)) || ["step"])[0];
      const lead = sent.match(/^\s*/)[0], trail = sent.match(/\s*$/)[0];
      let core = sent.slice(lead.length, sent.length - trail.length);
      html += esc(lead);
      // a hint or an open choice covers the words from its keyword on; a must covers the sentence
      if (k === "rough" || k === "open") {
        const at = core.search(ENG_KIND.find(([n]) => n === k)[1]);
        const head = core.slice(0, at), gap = head.match(/\s*$/)[0];
        if (head.trim()) html += `<span class="seg s-step">${engWords(head.slice(0, head.length - gap.length))}</span>` + esc(gap);
        core = core.slice(at);
      }
      html += `<span class="seg s-${k}${k === "step" ? "" : " m-" + k}">${engWords(core)}</span>` + esc(trail);
    }
  }
  return html;
}

return { esc, essLine, engLine, codeLine, render };
})();
