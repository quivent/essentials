#!/usr/bin/env python3
"""Build examples.html from the files in ess/examples, so the page always shows what the repo holds.

    python3 ess/site/build_examples.py
"""
import json
from pathlib import Path

SITE = Path(__file__).resolve().parent
EXAMPLES = SITE.parent / "examples"
LOWERED = EXAMPLES / "lowered"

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
    payload = json.dumps(data, ensure_ascii=False).replace("</", "<\\/")
    html = (SITE / "examples.template.html").read_text().replace("/*DATA*/[]", payload)
    (SITE / "examples.html").write_text(html)
    print(f"wrote {SITE / 'examples.html'} ({len(data)} examples)")


if __name__ == "__main__":
    build()
