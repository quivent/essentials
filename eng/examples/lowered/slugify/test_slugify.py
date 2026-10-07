import random
import re
import unittest

from slugify import slugify

SLUG = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")


class Examples(unittest.TestCase):
    def test_accents_and_punctuation(self):
        self.assertEqual(slugify("Héllo, World!"), "hello-world")

    def test_already_slugged_with_spaces_and_hyphens(self):
        self.assertEqual(slugify("  --Already--slugged--  "), "already-slugged")

    def test_apostrophes_and_accents(self):
        self.assertEqual(slugify("C'est déjà l'été"), "c-est-deja-l-ete")

    def test_70_as_give_60_as(self):
        self.assertEqual(slugify("a" * 70), "a" * 60)

    def test_maximum_12(self):
        self.assertEqual(slugify("quick brown fox", 12), "quick-brown")

    def test_em_dash_separates(self):
        self.assertEqual(slugify("a—b"), "a-b")

    def test_only_punctuation_is_refused(self):
        with self.assertRaises(ValueError):
            slugify("!!!")

    def test_maximum_0_is_refused(self):
        with self.assertRaises(ValueError):
            slugify("anything", 0)


class Musts(unittest.TestCase):
    def test_non_ascii_must_separate_words(self):
        # Characters with no accent folding separate words like punctuation.
        self.assertEqual(slugify("fooßbar"), "foo-bar")  # ß
        self.assertEqual(slugify("x中y"), "x-y")
        self.assertEqual(slugify("中文a"), "a")

    def test_cut_never_ends_mid_word(self):
        self.assertEqual(slugify("hello world", 8), "hello")
        self.assertEqual(slugify("hello world", 5), "hello")
        self.assertEqual(slugify("hello world", 6), "hello")
        self.assertEqual(slugify("ab cd ef", 7), "ab-cd")

    def test_first_word_too_long_is_cut_hard(self):
        self.assertEqual(slugify("abcdefgh ij", 4), "abcd")

    def test_cut_never_ends_mid_word_sampled(self):
        rng = random.Random(1)
        for _ in range(500):
            words = ["".join(rng.choice("abc1") for _ in range(rng.randint(1, 6)))
                     for _ in range(rng.randint(1, 6))]
            title = " ".join(words)
            maximum = rng.randint(1, 20)
            full = "-".join(words)
            result = slugify(title, maximum)
            if len(full) <= maximum:
                self.assertEqual(result, full)
            elif len(words[0]) > maximum:
                self.assertEqual(result, words[0][:maximum])
            else:
                # Every word in the result is a whole word of the full slug.
                self.assertTrue(full.startswith(result))
                self.assertEqual(full[len(result)], "-")


def random_title(rng: random.Random) -> str:
    alphabet = (
        "abcXYZ019 -_.,!'\t"
        "éèüñÇ"   # foldable accents
        "ßø—中́"   # non-foldable, dash, CJK, bare combining mark
    )
    return "".join(rng.choice(alphabet) for _ in range(rng.randint(0, 40)))


class Properties(unittest.TestCase):
    def samples(self):
        rng = random.Random(20261007)
        for _ in range(2000):
            title = random_title(rng)
            maximum = rng.choice([None, rng.randint(1, 30)])
            try:
                result = slugify(title) if maximum is None else slugify(title, maximum)
            except ValueError:
                continue
            yield title, (60 if maximum is None else maximum), result

    def test_slugifying_the_slug_gives_the_same_slug(self):
        for title, maximum, result in self.samples():
            with self.subTest(title=title, maximum=maximum):
                self.assertEqual(slugify(result, maximum), result)

    def test_result_is_a_slug_at_most_the_maximum_long(self):
        for title, maximum, result in self.samples():
            with self.subTest(title=title, maximum=maximum):
                self.assertTrue(SLUG.fullmatch(result))
                self.assertLessEqual(len(result), maximum)


if __name__ == "__main__":
    unittest.main()
