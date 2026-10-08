#!/usr/bin/env python3
"""Build the site pages from their templates.

style.css and highlight.js are inlined into each page, because the artifact host only loads
stylesheets from Google Fonts. examples.html also embeds every file in ess/examples, so the page
always shows what the repo holds; eng.html embeds eng/eng.js (the translator) and eng/table.json
(run eng/verify.py first).

    python3 ess/site/build.py

Writes each page twice: next to its template (for the claude.ai artifact) and into public/
as a standalone document (for Vercel or any static host).
"""
import json
from pathlib import Path

SITE = Path(__file__).resolve().parent
EXAMPLES = SITE.parent / "examples"
LOWERED = EXAMPLES / "lowered"
ENG_DIR = SITE.parent.parent / "eng"
PUBLIC = SITE.parent.parent / "public"  # what Vercel (or any static host) serves

STANDALONE_HEAD = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>
html { color-scheme: light; }
:root { padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
body { margin: 0; }
img { max-width: 100%; }
[hidden] { display: none !important; }
</style>
</head>
<body>
"""

LANG = {".go": "go", ".ts": "ts", ".py": "py", ".json": "json", ".rs": "rs", ".ess": "ess", ".md": "txt", ".mod": "txt"}

# name, target label, status, blurb, lowered files (relative to examples/lowered)
CATALOG = [
    ("wc", "Go", "blind",
     "A command-line word count. Streams input in one pass, matches POSIX on what counts as a line, and keeps counting when one file can't be read.",
     ["wc/main.go", "wc/wc_test.go", "wc/go.mod", "wc/REPORT.md"]),
    ("shortener", "TypeScript · Hono", "blind",
     "A URL shortener web service: random codes, expiry, hit counting and stats. An open storage choice, resolved and reported by the interpreter.",
     ["shortener/src/shortener.ts", "shortener/src/app.ts", "shortener/src/errors.ts", "shortener/src/server.ts",
      "shortener/test/shortener.test.ts", "shortener/package.json", "shortener/tsconfig.json", "shortener/REPORT.md"]),
    ("slugify", "Python", "reference",
     "Turns titles into URL slugs. Lowered by hand as the reference output, then lifted back to Ess blind, which found two bugs.",
     ["slugify.py", "test_slugify.py", "REPORT.md", "slugify.lifted.ess", "LIFT_NOTES.md"]),
    ("orders", "Rust", "source",
     "An order state machine. Shows enums with one of, matching with when/is, and invariants over every state and event.",
     []),
    ("ratelimit", "Go", "source",
     "A token-bucket rate limiter that's safe across goroutines. Shows a numeric invariant and a concurrency test.",
     []),
    ("digest", "Python", "source",
     "A daily email digest job. Shows a scheduled entry point, terms for business rules, and tests driven by a fake clock.",
     []),
    ("csvstats", "Python", "source",
     "A CSV summary tool. Shows a |> pipeline, a CLI entry point, and requirements on output format and errors.",
     []),
]


def build() -> None:
    data = []
    for name, target, status, blurb, files in CATALOG:
        data.append({
            "name": name,
            "target": target,
            "status": status,
            "blurb": blurb,
            "ess": (EXAMPLES / f"{name}.ess").read_text(),
            "files": [{"path": f, "lang": LANG.get(Path(f).suffix, "txt"), "text": (LOWERED / f).read_text()} for f in files],
        })
    eng_table = json.loads((ENG_DIR / "table.json").read_text())
    PUBLIC.mkdir(exist_ok=True)
    for page in ("index", "examples", "eng"):
        html = inline((SITE / f"{page}.template.html").read_text())
        html = html.replace("/*DATA*/[]", embed(data)).replace("/*TABLE*/[]", embed(eng_table))
        (SITE / f"{page}.html").write_text(html)
        # The claude.ai host wraps index.html in a document skeleton; a plain web host does not.
        if html.lstrip().startswith("<!doctype"):
            standalone = html
        else:
            split = html.index('<div class="wrap">')  # title, fonts and styles go in <head>, the rest in <body>
            standalone = STANDALONE_HEAD.replace("</head>", html[:split] + "</head>") + html[split:] + "\n</body>\n</html>\n"
        (PUBLIC / f"{page}.html").write_text(standalone)
        print(f"wrote {page}.html and public/{page}.html")


def embed(value) -> str:
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/")


def inline(html: str) -> str:
    css = (SITE / "style.css").read_text()
    js = (SITE / "highlight.js").read_text()
    eng = (ENG_DIR / "eng.js").read_text()
    targets = (ENG_DIR / "targets.js").read_text()
    extra = {name: (ENG_DIR / name).read_text() for name in ("decompile.js", "equiv.js", "shader.js", "metal.js") if (ENG_DIR / name).exists()}
    for tag, body in (('<link rel="stylesheet" href="style.css">', f"<style>\n{css}</style>"),
                      ('<script src="highlight.js"></script>', f"<script>\n{js}</script>"),
                      ('<script src="eng.js"></script>', f"<script>\n{eng}</script>"),
                      ('<script src="targets.js"></script>', f"<script>\n{targets}</script>"),
                      *[(f'<script src="{n}"></script>', f"<script>\n{body}</script>") for n, body in extra.items()]):
        if tag != '<link rel="stylesheet" href="style.css">' and tag != '<script src="highlight.js"></script>' and tag not in html:
            continue
        assert tag in html, tag
        html = html.replace(tag, body)
    return html


if __name__ == "__main__":
    build()
