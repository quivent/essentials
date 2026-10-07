# Lowered from ../slugify.ess by an Ess interpreter, as a reference of the expected output.
import re
import unicodedata

SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


def slugify(title: str, max_len: int = 60) -> str:
    if max_len < 1:
        raise ValueError("max_len must be at least 1")
    folded = "".join(c for c in unicodedata.normalize("NFKD", title.lower()) if not unicodedata.combining(c))
    slug = re.sub(r"[^a-z0-9]+", "-", folded).strip("-")
    if len(slug) > max_len:
        cut = slug[:max_len]
        if slug[max_len] != "-" and "-" in cut:
            cut = cut[: cut.rindex("-")]
        slug = cut.strip("-")
    if not slug:
        raise ValueError("nothing to slugify")
    return slug
