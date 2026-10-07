import random
import string
import unittest

from slugify import SLUG, slugify


class Examples(unittest.TestCase):
    def test_examples(self):
        self.assertEqual(slugify("Héllo, World!"), "hello-world")
        self.assertEqual(slugify("  --Already--slugged--  "), "already-slugged")
        self.assertEqual(slugify("C'est déjà l'été"), "c-est-deja-l-ete")
        self.assertEqual(slugify("a" * 70), "a" * 60)
        self.assertEqual(slugify("quick brown fox", max_len=12), "quick-brown")
        with self.assertRaises(ValueError):
            slugify("!!!")
        self.assertEqual(slugify("a—b"), "a-b")
        self.assertEqual(slugify("İstanbul"), "istanbul")
        with self.assertRaises(ValueError):
            slugify("ok", max_len=0)


class Invariants(unittest.TestCase):
    # stdlib only, so the invariants run over random samples instead of a property-testing library
    def samples(self):
        rng = random.Random(0)
        alphabet = string.printable + "éèàçüßØ—–… "
        for _ in range(2000):
            yield "".join(rng.choice(alphabet) for _ in range(rng.randint(0, 90)))

    def test_idempotent_and_valid(self):
        for t in self.samples():
            try:
                s = slugify(t)
            except ValueError:
                continue
            self.assertEqual(slugify(s), s, t)
            self.assertIsNotNone(SLUG.fullmatch(s), t)
            for n in (1, 5, 13):
                try:
                    self.assertLessEqual(len(slugify(t, n)), n, t)
                except ValueError:
                    pass


if __name__ == "__main__":
    unittest.main()
