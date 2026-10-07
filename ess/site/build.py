#!/usr/bin/env python3
"""Build the site pages from their templates.

style.css and highlight.js are inlined into each page, because the artifact host only loads
stylesheets from Google Fonts. examples.html also embeds every file in ess/examples, so the page
always shows what the repo holds.

    python3 ess/site/build.py
"""
import json
from pathlib import Path

SITE = Path(__file__).resolve().parent
EXAMPLES = SITE.parent / "examples"
LOWERED = EXAMPLES / "lowered"
ENG = SITE.parent.parent / "eng" / "examples"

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
    eng = [{
        "name": name,
        "ess": (EXAMPLES / f"{name}.ess").read_text(),
        "eng": (ENG / f"{name}.eng").read_text(),
        "files": [{"path": str(f.relative_to(ENG / "lowered")), "lang": LANG.get(f.suffix, "txt"), "text": f.read_text()}
                  for f in sorted((ENG / "lowered" / name).iterdir(), key=lambda f: (f.suffix == ".md", "test" in f.name, f.name))
                  if f.is_file()],
    } for name in ("slugify", "wc")]
    for page in ("index", "examples", "eng"):
        html = inline((SITE / f"{page}.template.html").read_text())
        html = html.replace("/*DATA*/[]", embed(data)).replace("/*ENG*/[]", embed(eng))
        (SITE / f"{page}.html").write_text(html)
        print(f"wrote {SITE / page}.html")


def embed(value) -> str:
    return json.dumps(value, ensure_ascii=False).replace("</", "<\\/")


def inline(html: str) -> str:
    css = (SITE / "style.css").read_text()
    js = (SITE / "highlight.js").read_text()
    for tag, body in (('<link rel="stylesheet" href="style.css">', f"<style>\n{css}</style>"),
                      ('<script src="highlight.js"></script>', f"<script>\n{js}</script>")):
        assert tag in html, tag
        html = html.replace(tag, body)
    return html


if __name__ == "__main__":
    build()
