import re
import unicodedata


def slugify(title: str, maximum: int = 60) -> str:
    """Turn a title into a slug of at most `maximum` characters."""
    if maximum < 1:
        raise ValueError(f"maximum must be at least 1, got {maximum}")
    # Fold accents: decompose, then drop the combining marks (é -> e).
    text = "".join(
        ch for ch in unicodedata.normalize("NFD", title)
        if unicodedata.category(ch) != "Mn"
    )
    # Any other non-ascii character separates words, like punctuation.
    text = re.sub(r"[^\x00-\x7f]", "-", text)
    text = text.lower()
    text = re.sub(r"[^a-z0-9]+", "-", text)
    text = text.strip("-")
    if len(text) > maximum:
        cut = text[:maximum]
        if text[maximum] != "-":
            # The cut would end mid-word: back off to the last word boundary,
            # unless the first word alone is too long, which is cut hard.
            boundary = cut.rfind("-")
            if boundary != -1:
                cut = cut[:boundary]
        text = cut.strip("-")
    if not text:
        raise ValueError(f"nothing left to slugify in {title!r}")
    return text
