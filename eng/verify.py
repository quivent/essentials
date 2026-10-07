#!/usr/bin/env python3
"""Check every sentence in the corpus: compile it with eng.js, run it, compare with the reference.

    python3 eng/verify.py          # writes eng/table.json and eng/MAPPING.md, exits 1 on any failure
"""
import contextlib
import io
import json
import math
import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from corpus import F  # noqa: E402


def compile_all(sentences):
    out = subprocess.run(["node", str(HERE / "compile.js")], input=json.dumps(sentences), capture_output=True, text=True, check=True)
    return json.loads(out.stdout)


def load(code, name):
    ns = {}
    exec(compile(code, f"<{name}>", "exec"), ns)
    fns = [v for k, v in ns.items() if callable(v) and getattr(v, "__module__", None) is None and not k.startswith("__")]
    funcs = [v for v in fns if getattr(v, "__code__", None) and v.__code__.co_filename == f"<{name}>"]
    return funcs[-1]


def same(a, b):
    if isinstance(a, float) or isinstance(b, float):
        return isinstance(a, (int, float)) and isinstance(b, (int, float)) and math.isclose(a, b, rel_tol=1e-9, abs_tol=1e-12)
    if isinstance(a, (list, tuple)) and isinstance(b, (list, tuple)):
        return len(a) == len(b) and all(same(x, y) for x, y in zip(a, b))
    if isinstance(a, dict) and isinstance(b, dict):
        return list(a) == list(b) and all(same(a[k], b[k]) for k in a)
    return type(a) is type(b) and a == b


def run(func, args, files):
    """Call func in a fresh scratch folder; return (result, files afterwards)."""
    with tempfile.TemporaryDirectory() as tmp:
        for name, text in (files or {}).items():
            pathlib.Path(tmp, name).write_text(text)
        real = [a.replace("{tmp}", tmp) if isinstance(a, str) else a for a in args]
        with contextlib.redirect_stdout(io.StringIO()):
            result = func(*json.loads(json.dumps(real)))
        after = {p.name: p.read_text() for p in sorted(pathlib.Path(tmp).iterdir())}
        if isinstance(result, str):
            result = result.replace(tmp, "{tmp}")
        return result, after


def check(entry, compiled):
    if not compiled["ok"]:
        return False, compiled["error"]
    code = compiled["code"]
    if entry.get("compile"):
        compile(code, entry["name"], "exec")
        missing = [e for e in entry["expect"] if e not in code]
        return (not missing), ("compiles; contains " + ", ".join(entry["expect"])) if not missing else f"missing {missing}"
    gen = load(code, "generated")
    ref = load(entry["reference"], "reference")
    for args in entry["tests"]:
        try:
            got, got_files = run(gen, args, entry.get("files"))
        except Exception as e:  # noqa: BLE001
            return False, f"{entry['name']}{tuple(args)} raised {type(e).__name__}: {e}"
        if "check" in entry:
            if not eval(entry["check"], {"r": got}):
                return False, f"check failed: {entry['check']} with r = {got!r}"
            continue
        want, want_files = run(ref, args, entry.get("files"))
        if not same(got, want):
            return False, f"{tuple(args)} gave {got!r}, expected {want!r}"
        if got_files != want_files:
            return False, f"{tuple(args)} left files {got_files!r}, expected {want_files!r}"
    n = len(entry["tests"])
    return True, f"matches the reference on {n} input{'s' if n != 1 else ''}" if "check" not in entry else f"passes `{entry['check']}`"


def main():
    heldout = json.loads((HERE / "heldout.json").read_text()) if (HERE / "heldout.json").exists() else []
    held = {h["name"]: h["english"] for h in heldout}
    sentences = [s for e in F for s in e["english"]]
    results = iter(compile_all(sentences + [held[e["name"]] for e in F if e["name"] in held]))
    table, failures = [], 0
    for e in F:
        rows = []
        for s in e["english"]:
            c = next(results)
            ok, detail = check(e, c)
            failures += not ok
            rows.append({"english": s, "ok": ok, "detail": detail, "code": c.get("code"), "steps": c.get("steps", [])})
        table.append({"name": e["name"], "kind": e["kind"], "reference": e["reference"], "phrasings": rows,
                      "verified": "compile" if e.get("compile") else "run"})
    # held-out sentences: written without seeing the rules; measured, never used to fail the build
    held_ok = 0
    for e, t in zip(F, table):
        if e["name"] not in held:
            continue
        c = next(results)
        ok, detail = check(e, c)
        held_ok += ok
        t["heldout"] = {"english": held[e["name"]], "ok": ok, "detail": detail, "code": c.get("code")}
    (HERE / "table.json").write_text(json.dumps(table, indent=1, ensure_ascii=False) + "\n")
    write_mapping(table)
    total = len(sentences)
    print(f"{total - failures}/{total} sentences verified across {len(F)} functions")
    if held:
        print(f"held out: {held_ok}/{len(held)} new sentences work unchanged")
    for t in table:
        for r in t["phrasings"]:
            if not r["ok"]:
                print(f"  FAIL {t['name']}: {r['english']}\n       {r['detail']}")
    sys.exit(1 if failures else 0)


def write_mapping(table):
    out = ["# Eng mapping table", "",
           "Generated by `python3 eng/verify.py`. Each row is one Python function; each sentence was compiled by `eng.js` "
           "and checked against the reference implementation in `corpus.py`.", "",
           "| # | Function | Kind | English | Verified |", "|---|---|---|---|---|"]
    for i, t in enumerate(table, 1):
        for j, r in enumerate(t["phrasings"]):
            mark = ("✓ run" if t["verified"] == "run" else "✓ compile") if r["ok"] else "✗ " + r["detail"].replace("|", "\\|")
            out.append(f"| {i if j == 0 else ''} | {'`' + t['name'] + '`' if j == 0 else ''} | {t['kind'] if j == 0 else ''} | {r['english']} | {mark} |")
    (HERE / "MAPPING.md").write_text("\n".join(out) + "\n")


if __name__ == "__main__":
    main()
