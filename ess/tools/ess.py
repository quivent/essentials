#!/usr/bin/env python3
"""Run Ess (or its English cousin, Eng) through Claude.

    ess.py lower FILE.ess [-o DIR]   write the generated files and the report into DIR
                                     (a .eng file uses the Eng interpreter prompt instead)
    ess.py lift FILE... [-o OUT.ess] write Ess lifted from existing code (OUT.eng, or --lang eng, for Eng)
    ess.py check FILE.ess            list gaps and ambiguities in an Ess or Eng source

Needs `pip install anthropic` and credentials (ANTHROPIC_API_KEY, or an `ant auth login` profile).
"""
import argparse
import re
import sys
from pathlib import Path

import anthropic

ROOT = Path(__file__).resolve().parent.parent.parent
PROMPTS = {".ess": ROOT / "ess" / "INTERPRETER.md", ".eng": ROOT / "eng" / "INTERPRETER.md"}
MODEL = "claude-opus-5-5"

# A file in the model's answer: a line naming a path in backticks, then a fenced block.
FILE_BLOCK = re.compile(r"^[#*\s]*`([^`\s]+)`[*:\s]*\n+```[^\n]*\n(.*?)^```\s*$", re.M | re.S)


def ask(mode: str, sources: list[Path], model: str, effort: str, prompt: Path) -> str:
    parts = [f"Mode: {mode}"]
    for path in sources:
        parts.append(f"`{path.name}`\n```\n{path.read_text()}\n```")
    client = anthropic.Anthropic()
    with client.beta.messages.stream(
        model=model,
        max_tokens=64000,
        system=prompt.read_text(),
        thinking={"type": "adaptive"},
        output_config={"effort": effort},
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        messages=[{"role": "user", "content": "\n\n".join(parts)}],
    ) as stream:
        for text in stream.text_stream:
            print(text, end="", flush=True, file=sys.stderr)
        message = stream.get_final_message()
    print(file=sys.stderr)
    if message.stop_reason == "refusal":
        sys.exit("ess: the model declined this request")
    if message.stop_reason == "max_tokens":
        sys.exit("ess: output was cut off at max_tokens; split the source into modules and retry")
    return "".join(block.text for block in message.content if block.type == "text")


def write_files(answer: str, out: Path) -> list[Path]:
    """Write each file block under `out`, refusing paths that would land outside it."""
    out = out.resolve()
    written = []
    for name, body in FILE_BLOCK.findall(answer):
        target = (out / name).resolve()
        if not target.is_relative_to(out):
            print(f"ess: skipped {name}: outside {out}", file=sys.stderr)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(body)
        written.append(target)
    (out / "LOWERING.md").write_text(answer)
    return written


def main() -> None:
    p = argparse.ArgumentParser(description="Run Ess or Eng through Claude.")
    p.add_argument("mode", choices=["lower", "lift", "check"])
    p.add_argument("files", nargs="+", type=Path)
    p.add_argument("-o", "--out", type=Path, help="lower: output directory; lift: output .ess or .eng file")
    p.add_argument("--model", default=MODEL)
    p.add_argument("--effort", default="high", choices=["low", "medium", "high", "xhigh", "max"])
    p.add_argument("--lang", choices=["ess", "eng"], help="lift: which language to write (default ess)")
    args = p.parse_args()

    if args.mode != "lift" and len(args.files) != 1:
        p.error(f"{args.mode} takes exactly one .ess or .eng file")

    if args.mode == "lift":
        suffix = "." + (args.lang or (args.out.suffix.lstrip(".") if args.out else "ess"))
    else:
        suffix = args.files[0].suffix
    if suffix not in PROMPTS:
        p.error(f"unknown language {suffix!r}: expected .ess or .eng")
    answer = ask(args.mode, args.files, args.model, args.effort, PROMPTS[suffix])

    if args.mode == "lower":
        out = args.out or args.files[0].with_suffix("")
        out.mkdir(parents=True, exist_ok=True)
        for path in write_files(answer, out):
            print(path)
        print(out / "LOWERING.md")
    elif args.mode == "lift" and args.out:
        blocks = re.findall(r"```(?:ess|eng)?\n(.*?)^```", answer, re.M | re.S)
        args.out.write_text(blocks[0] if blocks else answer)
        print(args.out)
    else:
        print(answer)


if __name__ == "__main__":
    main()
