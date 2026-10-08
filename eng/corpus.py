"""The Eng corpus: 100 Python functions, each written three ways in plain English.

Every phrasing must compile (eng.js) to code that behaves exactly like the reference
implementation on the listed inputs. verify.py checks this and writes table.json.

Fields:
  name        the function's usual name
  kind        a category for browsing
  english     three phrasings; the first is the canonical one
  reference   a Python implementation, defining a function called `name`
  tests       argument lists to call both versions with ("{tmp}" becomes a scratch folder)
  files       files to create in the scratch folder before each call
  check       instead of comparing to the reference, a Python expression over `r` (the result)
  compile     True when the function can't run here (network, GUI): only compile and inspect
  expect      substrings the generated code must contain (used with compile)
"""

F = []


def fn(name, kind, english, reference, tests=(), **extra):
    assert len(english) == 3, name
    F.append({"name": name, "kind": kind, "english": list(english), "reference": reference.strip() + "\n",
              "tests": [list(t) for t in tests], **extra})


# ------------------------------------------------------------------ numbers and statistics
fn("rms", "statistics", [
    "Take a vector, square each element, find the mean, and take the square root of that.",
    "Given a list of numbers, square every number, average them, then take the square root.",
    "Take a vector. Square each element. Take the mean. Take the square root.",
], """
import math
def rms(vector):
    return math.sqrt(sum(x * x for x in vector) / len(vector))
""", [[[1, 2, 3, 4]], [[3]], [[-2, 2, 5]]])

fn("mean", "statistics", [
    "Take a list of numbers and find the mean.",
    "Given some numbers, find their average.",
    "Take a list of numbers, add them up, and divide by the count.",
], """
def mean(numbers):
    return sum(numbers) / len(numbers)
""", [[[1, 2, 3, 4]], [[5]], [[-1, 1, 9]]])

fn("median", "statistics", [
    "Take a list of numbers and find the median.",
    "Given some numbers, find the middle value.",
    "Take a list of numbers and get their median.",
], """
def median(numbers):
    s = sorted(numbers)
    mid = len(s) // 2
    return s[mid] if len(s) % 2 else (s[mid - 1] + s[mid]) / 2
""", [[[3, 1, 2]], [[4, 1, 3, 2]], [[7]]])

fn("mode", "statistics", [
    "Take a list and find the mode.",
    "Given a list, find the most common item.",
    "Take a list, count how many times each item appears, and take the most common one.",
], """
def mode(items):
    counts = {}
    for x in items:
        counts[x] = counts.get(x, 0) + 1
    return max(counts, key=counts.get)
""", [[[1, 2, 2, 3]], [["a", "b", "b", "a", "c", "b"]], [[5, 4, 4, 5]]])

fn("variance", "statistics", [
    "Take a list of numbers and find the variance.",
    "Take a list of numbers, subtract the mean from each, square each, and find the mean.",
    "Given some numbers, compute their variance.",
], """
def variance(numbers):
    m = sum(numbers) / len(numbers)
    return sum((x - m) ** 2 for x in numbers) / len(numbers)
""", [[[1, 2, 3, 4]], [[2, 2, 2]], [[1, 5, 9, 13]]])

fn("std_dev", "statistics", [
    "Take a list of numbers and find the standard deviation.",
    "Take a list of numbers, find the variance, and take the square root.",
    "Given some numbers, subtract the mean from each, square each, average them, and take the square root.",
], """
import math
def std_dev(numbers):
    m = sum(numbers) / len(numbers)
    return math.sqrt(sum((x - m) ** 2 for x in numbers) / len(numbers))
""", [[[2, 4, 4, 4, 5, 5, 7, 9]], [[1, 2]], [[3, 3]]])

fn("sum_of_squares", "statistics", [
    "Take a list of numbers, square each, and sum them.",
    "Given some numbers, add up their squares.",
    "Take a vector, square every element, and add them up.",
], """
def sum_of_squares(numbers):
    return sum(x * x for x in numbers)
""", [[[1, 2, 3]], [[]], [[-4, 0.5]]])

fn("product", "statistics", [
    "Take a list of numbers and multiply them all together.",
    "Given some numbers, find their product.",
    "Take a list of numbers and multiply them.",
], """
def product(numbers):
    result = 1
    for x in numbers:
        result *= x
    return result
""", [[[1, 2, 3, 4]], [[]], [[-2, 5]]])

fn("spread", "statistics", [
    "Take a list of numbers and find the range.",
    "Take some numbers and subtract the smallest from the largest.",
    "Given a list of numbers, find the difference between the largest and the smallest.",
], """
def spread(numbers):
    return max(numbers) - min(numbers)
""", [[[3, 9, 1]], [[5]], [[-4, 4]]])

fn("normalize", "statistics", [
    "Take a list of numbers and scale it to between 0 and 1.",
    "Given some numbers, normalize them.",
    "Take a list of numbers, subtract the minimum from each, and divide each by the range.",
], """
def normalize(numbers):
    lo, hi = min(numbers), max(numbers)
    return [(x - lo) / (hi - lo) for x in numbers]
""", [[[1, 2, 3]], [[10, 0, 5, 20]]])

fn("z_scores", "statistics", [
    "Take a list of numbers and standardize it.",
    "Given some numbers, find their z-scores.",
    "Take a list of numbers, subtract the mean from each, and divide each by the standard deviation.",
], """
import statistics
def z_scores(numbers):
    m, s = statistics.mean(numbers), statistics.pstdev(numbers)
    return [(x - m) / s for x in numbers]
""", [[[1, 2, 3]], [[2, 4, 4, 4, 5, 5, 7, 9]]])

fn("dot", "vectors", [
    "Take two vectors, multiply them element by element, and sum the result.",
    "Given two vectors, find their dot product.",
    "Take two vectors, multiply them pairwise, and add the results up.",
], """
def dot(u, v):
    return sum(a * b for a, b in zip(u, v))
""", [[[1, 2, 3], [4, 5, 6]], [[0, 1], [1, 0]]])

fn("magnitude", "vectors", [
    "Take a vector and find its magnitude.",
    "Take a vector, square each element, sum them, and take the square root.",
    "Given a vector, find its euclidean norm.",
], """
import math
def magnitude(vector):
    return math.sqrt(sum(x * x for x in vector))
""", [[[3, 4]], [[1, 2, 2]], [[0]]])

fn("distance", "vectors", [
    "Take two points, subtract them, square each element, sum them, and take the square root.",
    "Given two points, find the distance between them.",
    "Take two points and find the euclidean distance between them.",
], """
import math
def distance(p, q):
    return math.sqrt(sum((a - b) ** 2 for a, b in zip(p, q)))
""", [[[0, 0], [3, 4]], [[1, 2, 3], [1, 2, 3]], [[-1, 5], [2, 1]]])

fn("running_total", "statistics", [
    "Take a list of numbers and find the running total.",
    "Given some numbers, compute the cumulative sum.",
    "Take a list of numbers and accumulate them.",
], """
def running_total(numbers):
    out, total = [], 0
    for x in numbers:
        total += x
        out.append(total)
    return out
""", [[[1, 2, 3, 4]], [[]], [[5, -5]]])

fn("factorial", "number theory", [
    "Take a number n and find its factorial.",
    "Given a number, multiply all the numbers from 1 to it.",
    "Take a number and compute n factorial.",
], """
def factorial(n):
    result = 1
    for k in range(2, n + 1):
        result *= k
    return result
""", [[0], [1], [5], [10]])

fn("fibonacci", "number theory", [
    "Take a number n and find the nth fibonacci number.",
    "Given n, compute the n-th fibonacci number.",
    "Take a number n and get fibonacci number n.",
], """
def fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
""", [[0], [1], [2], [10], [30]])

fn("is_prime", "number theory", [
    "Take a number and check if it is prime.",
    "Given a number, decide whether it is a prime number.",
    "Take a number n and test if it is prime.",
], """
def is_prime(n):
    if n < 2:
        return False
    k = 2
    while k * k <= n:
        if n % k == 0:
            return False
        k += 1
    return True
""", [[0], [1], [2], [9], [17], [97], [100]])

fn("gcd", "number theory", [
    "Take two numbers and find their greatest common divisor.",
    "Given two numbers, find the gcd.",
    "Take two numbers and find their highest common factor.",
], """
def gcd(a, b):
    while b:
        a, b = b, a % b
    return a
""", [[12, 18], [7, 5], [0, 4]])

fn("lcm", "number theory", [
    "Take two numbers and find their least common multiple.",
    "Given two numbers, find the lcm.",
    "Take two numbers and find their lowest common multiple.",
], """
def lcm(a, b):
    x, y = a, b
    while y:
        x, y = y, x % y
    return a * b // x
""", [[4, 6], [7, 5], [3, 9]])

fn("hypotenuse", "geometry", [
    "Take two numbers, square each, add them, and take the square root.",
    "Take two sides and find the hypotenuse.",
    "Given two numbers, find the hypotenuse.",
], """
def hypotenuse(a, b):
    return (a * a + b * b) ** 0.5
""", [[3, 4], [5, 12], [1, 1]])

fn("celsius_to_fahrenheit", "conversion", [
    "Take a temperature in celsius and convert it to fahrenheit.",
    "Given degrees celsius, multiply by 9, divide by 5, and add 32.",
    "Take a celsius temperature and turn it into fahrenheit.",
], """
def celsius_to_fahrenheit(celsius):
    return celsius * 9 / 5 + 32
""", [[0], [100], [-40], [37]])

fn("fahrenheit_to_celsius", "conversion", [
    "Take a temperature in fahrenheit and convert it to celsius.",
    "Given degrees fahrenheit, subtract 32, multiply by 5, and divide by 9.",
    "Take a fahrenheit temperature and turn it into celsius.",
], """
def fahrenheit_to_celsius(fahrenheit):
    return (fahrenheit - 32) * 5 / 9
""", [[32], [212], [-40], [98.6]])

fn("clamp", "numbers", [
    "Take a number and clamp it between 0 and 100.",
    "Given a number, keep it between 0 and 100.",
    "Take a number and limit it to the range 0 to 100.",
], """
def clamp(n):
    return 0 if n < 0 else 100 if n > 100 else n
""", [[-5], [50], [150], [0]])

fn("round_two", "numbers", [
    "Take a number and round it to 2 decimal places.",
    "Given a number, round to two decimals.",
    "Take a number and round it to 2 places.",
], """
def round_two(n):
    return round(n, 2)
""", [[3.14159], [2.0], [-1.005]])

fn("percent_of", "numbers", [
    "Take two numbers, divide the first by the second, and multiply by 100.",
    "Given two numbers, find what percent the first is of the second.",
    "Take two numbers and express the first as a percentage of the second.",
], """
def percent_of(a, b):
    return a / b * 100
""", [[1, 4], [50, 200], [3, 3]])

fn("average_two", "numbers", [
    "Take two numbers and find their average.",
    "Given two numbers, add them and divide by 2.",
    "Take two numbers and find the midpoint.",
], """
def average_two(a, b):
    return (a + b) / 2
""", [[1, 2], [-4, 4], [10, 10]])

fn("is_even", "numbers", [
    "Take a number and check if it is even.",
    "Given a number, test whether it is divisible by 2.",
    "Take a number and decide if it is even.",
], """
def is_even(n):
    return n % 2 == 0
""", [[0], [7], [10], [-3]])

fn("sign", "numbers", [
    "Take a number and find its sign.",
    "Given a number, get its sign.",
    "Take a number and work out its sign.",
], """
def sign(n):
    if n > 0:
        return 1
    if n < 0:
        return -1
    return 0
""", [[5], [-2.5], [0]])

fn("sum_to_n", "number theory", [
    "Take a number n and add up the numbers from 1 to n.",
    "Given n, sum all the numbers from 1 to it.",
    "Take a number and add up all the numbers from 1 to it.",
], """
def sum_to_n(n):
    return n * (n + 1) // 2
""", [[0], [1], [10], [100]])

# ------------------------------------------------------------------ lists
fn("dedupe", "lists", [
    "Take a list and remove duplicates.",
    "Given a list, drop the repeated items while keeping the order.",
    "Take a list and keep only the first occurrence of each item.",
], """
def dedupe(items):
    seen, out = set(), []
    for x in items:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out
""", [[[3, 1, 3, 2, 1]], [[]], [["b", "a", "b"]]])

fn("flatten", "lists", [
    "Take a list of lists and flatten it.",
    "Given a nested list, join the inner lists into one list.",
    "Take a list of lists and concatenate them.",
], """
def flatten(lists):
    out = []
    for inner in lists:
        out.extend(inner)
    return out
""", [[[[1, 2], [3], []]], [[]], [[["a"], ["b", "c"]]]])

fn("reverse_list", "lists", [
    "Take a list and reverse it.",
    "Given a list, put it in reverse order.",
    "Take a list and flip its order.",
], """
def reverse_list(items):
    return list(reversed(items))
""", [[[1, 2, 3]], [[]], [["x"]]])

fn("sort_descending", "lists", [
    "Take a list of numbers and sort it in descending order.",
    "Given some numbers, sort them from largest to smallest.",
    "Take a list of numbers and order them from highest to lowest.",
], """
def sort_descending(numbers):
    return sorted(numbers, reverse=True)
""", [[[3, 1, 2]], [[]], [[5, 5, -1]]])

fn("top_three", "lists", [
    "Take a list of numbers, sort it in descending order, and take the first 3.",
    "Given some numbers, find the 3 largest.",
    "Take a list of numbers and get the three biggest.",
], """
def top_three(numbers):
    return sorted(numbers, reverse=True)[:3]
""", [[[5, 1, 9, 7, 3]], [[2, 1]], [[4, 4, 4, 4]]])

fn("counts", "lists", [
    "Take a list and count how many times each item appears.",
    "Given a list, count the occurrences of each item.",
    "Take a list and tally its items.",
], """
def counts(items):
    out = {}
    for x in items:
        out[x] = out.get(x, 0) + 1
    return out
""", [[["a", "b", "a"]], [[]], [[1, 1, 1, 2]]])

fn("count_value", "lists", [
    "Take a list and a value and count how many times the value appears in the list.",
    "Given a list and an item, count the occurrences of the item.",
    "Take a list and a value and count the matches.",
], """
def count_value(items, value):
    return sum(1 for x in items if x == value)
""", [[[1, 2, 1, 1], 1], [["a", "b"], "c"], [[], 0]])

fn("chunks", "lists", [
    "Take a list and split it into chunks of 3.",
    "Given a list, break it into groups of 3.",
    "Take a list and divide it into pieces of size 3.",
], """
def chunks(items):
    return [items[i:i + 3] for i in range(0, len(items), 3)]
""", [[[1, 2, 3, 4, 5, 6, 7]], [[]], [[1, 2]]])

fn("pairs", "lists", [
    "Take two lists and pair them up.",
    "Given two lists, zip them together.",
    "Take two lists and match their items into pairs.",
], """
def pairs(xs, ys):
    return [(xs[i], ys[i]) for i in range(min(len(xs), len(ys)))]
""", [[[1, 2, 3], ["a", "b", "c"]], [[1, 2], [3]]])

fn("last", "lists", [
    "Take a list and get the last element.",
    "Given a list, return its final item.",
    "Take a list and take the last one.",
], """
def last(items):
    return items[len(items) - 1]
""", [[[1, 2, 3]], [["only"]]])

fn("first", "lists", [
    "Take a list and get the first element.",
    "Given a list, return its first item.",
    "Take a list and take the first one.",
], """
def first(items):
    return items[0]
""", [[[1, 2, 3]], [["only"]]])

fn("evens", "lists", [
    "Take a list of numbers and keep the even ones.",
    "Given some numbers, keep only the even numbers.",
    "Take a list of numbers and remove the odd ones.",
], """
def evens(numbers):
    return [x for x in numbers if x % 2 == 0]
""", [[[1, 2, 3, 4, 6]], [[]], [[-2, -1, 0]]])

fn("positives", "lists", [
    "Take a list of numbers and keep the positive ones.",
    "Given some numbers, keep only the numbers greater than 0.",
    "Take a list of numbers and keep those above zero.",
], """
def positives(numbers):
    return [x for x in numbers if x > 0]
""", [[[-1, 0, 2, 3.5]], [[]], [[-5]]])

fn("sum_even_squares", "lists", [
    "Take a list of numbers, keep the even ones, square each, and sum them.",
    "Given some numbers, keep only the even numbers, square every one, and add them up.",
    "Take a list of numbers, remove the odd ones, square them, and find the total.",
], """
def sum_even_squares(numbers):
    return sum(x * x for x in numbers if x % 2 == 0)
""", [[[1, 2, 3, 4]], [[]], [[5, 7]]])

fn("argmax", "lists", [
    "Take a list of numbers and find the position of the largest one.",
    "Given some numbers, find the index of the maximum.",
    "Take a list of numbers and find the index of the largest element.",
], """
def argmax(numbers):
    best = 0
    for i, x in enumerate(numbers):
        if x > numbers[best]:
            best = i
    return best
""", [[[3, 9, 2, 9]], [[1]], [[-5, -1, -3]]])

fn("rotate", "lists", [
    "Take a list and rotate it left by 2.",
    "Given a list, move the first 2 items to the end.",
    "Take a list and shift it left by 2 places.",
], """
def rotate(items):
    return items[2:] + items[:2]
""", [[[1, 2, 3, 4, 5]], [[1, 2]], [["a", "b", "c"]]])

fn("merge_sorted", "lists", [
    "Take two lists, combine them, and sort the result.",
    "Given two lists, join them together and sort it.",
    "Take two lists, concatenate them, and put them in order.",
], """
def merge_sorted(xs, ys):
    return sorted(xs + ys)
""", [[[3, 1], [2, 4]], [[], [1]]])

fn("common", "lists", [
    "Take two lists and find the items they have in common.",
    "Given two lists, keep the items of the first that are also in the second.",
    "Take two lists and find their intersection.",
], """
def common(xs, ys):
    return [x for x in xs if x in ys]
""", [[[1, 2, 3, 4], [4, 2, 9]], [["a"], ["b"]]])

fn("difference", "lists", [
    "Take two lists and find the items in the first that are not in the second.",
    "Given two lists, remove from the first anything that is in the second.",
    "Take two lists and keep the items of the first that are missing from the second.",
], """
def difference(xs, ys):
    return [x for x in xs if x not in ys]
""", [[[1, 2, 3, 4], [4, 2, 9]], [["a"], []]])

fn("all_unique", "lists", [
    "Take a list and check if all its items are different.",
    "Given a list, check whether it has no duplicates.",
    "Take a list and test if every item is unique.",
], """
def all_unique(items):
    return len(set(items)) == len(items)
""", [[[1, 2, 3]], [[1, 2, 1]], [[]]])

# ------------------------------------------------------------------ strings
fn("reverse_string", "strings", [
    "Take a string and reverse it.",
    "Given some text, write it backwards.",
    "Take a word and reverse its letters.",
], """
def reverse_string(text):
    return text[::-1]
""", [["hello"], [""], ["ab c"]])

fn("is_palindrome", "strings", [
    "Take a string, lowercase it, remove the spaces, and check if it reads the same backwards.",
    "Given some text, check if it is a palindrome.",
    "Take a string, make it lowercase, delete the spaces, and see if it equals its reverse.",
], """
def is_palindrome(text):
    cleaned = text.lower().replace(" ", "")
    return cleaned == cleaned[::-1]
""", [["Never odd or even"], ["hello"], ["A"]])

fn("count_vowels", "strings", [
    "Take a string and count the vowels.",
    "Given some text, count how many vowels it has.",
    "Take a string and find the number of vowels in it.",
], """
def count_vowels(text):
    return sum(1 for c in text.lower() if c in "aeiou")
""", [["Hello World"], [""], ["rhythm"]])

fn("word_count", "strings", [
    "Take a string and count the words.",
    "Given a sentence, split it into words and count them.",
    "Take some text and find how many words it contains.",
], """
def word_count(text):
    return len(text.split())
""", [["the quick  brown fox"], [""], ["one"]])

fn("title_case", "strings", [
    "Take a string and capitalize each word.",
    "Given a sentence, split it into words, capitalize each, and join them with spaces.",
    "Take some text and capitalize the first letter of every word.",
], """
def title_case(text):
    return " ".join(w[:1].upper() + w[1:].lower() for w in text.split())
""", [["hello big WORLD"], [""], ["a"]])

fn("uppercase", "strings", [
    "Take a string and convert it to uppercase.",
    "Given some text, make it all capitals.",
    "Take a string and uppercase it.",
], """
def uppercase(text):
    return text.upper()
""", [["Hello"], [""], ["ß"]])

fn("slugify", "strings", [
    "Take a string, lowercase it, replace every run of non-alphanumeric characters with a hyphen, and trim the hyphens from both ends.",
    "Given a title, convert it to a slug.",
    "Take a string, make it lowercase, turn each run of characters that are not letters or digits into a hyphen, and strip hyphens from the ends.",
], """
import re
def slugify(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
""", [["Hello, World!"], ["  --Already--slugged--  "], ["C3PO & R2D2"]])

fn("strip", "strings", [
    "Take a string and trim the whitespace from both ends.",
    "Given some text, strip it.",
    "Take a string and remove the leading and trailing whitespace.",
], """
def strip(text):
    return text.strip()
""", [["  hi  "], ["\tx\n"], [""]])

fn("longest_word", "strings", [
    "Take a sentence, split it into words, and find the longest one.",
    "Given some text, find the longest word.",
    "Take a string and get its longest word.",
], """
def longest_word(text):
    best = ""
    for w in text.split():
        if len(w) > len(best):
            best = w
    return best
""", [["the quick brown fox"], ["a bb cc"], ["single"]])

fn("acronym", "strings", [
    "Take a phrase, split it into words, take the first letter of each, join them, and uppercase the result.",
    "Given a phrase, make an acronym from it.",
    "Take a phrase, take the first letter of every word, join them together, and convert to uppercase.",
], """
def acronym(phrase):
    return "".join(w[0] for w in phrase.split()).upper()
""", [["portable network graphics"], ["As Soon As Possible"]])

fn("char_counts", "strings", [
    "Take a string and count how many times each character appears.",
    "Given some text, count the occurrences of each letter.",
    "Take a string and tally its characters.",
], """
def char_counts(text):
    out = {}
    for c in text:
        out[c] = out.get(c, 0) + 1
    return out
""", [["hello"], [""], ["aaa"]])

fn("is_anagram", "strings", [
    "Take two strings, sort the letters of each, and check if they are equal.",
    "Given two words, check if they are anagrams.",
    "Take two strings and test whether one is an anagram of the other.",
], """
def is_anagram(first, second):
    return sorted(first) == sorted(second)
""", [["listen", "silent"], ["abc", "abd"], ["", ""]])

fn("replace_word", "strings", [
    "Take a string and replace 'cat' with 'dog'.",
    "Given some text, swap every 'cat' for 'dog'.",
    "Take a string and change all occurrences of 'cat' to 'dog'.",
], """
def replace_word(text):
    return text.replace("cat", "dog")
""", [["the cat sat on a cat"], ["no pets"]])

fn("starts_with_http", "strings", [
    "Take a string and check if it starts with 'http'.",
    "Given some text, test whether it begins with 'http'.",
    "Take a url and check that it starts with 'http'.",
], """
def starts_with_http(text):
    return text[:4] == "http"
""", [["https://x.org"], ["ftp://x"], [""]])

fn("snake_case", "strings", [
    "Take a camel case string and convert it to snake case.",
    "Given a camelCase name, turn it into snake_case.",
    "Take a string and convert it from camel case to snake case.",
], """
import re
def snake_case(name):
    return re.sub(r"(?<!^)(?=[A-Z])", "_", name).lower()
""", [["camelCaseName"], ["Already"], ["getHTTPResponse"]])

fn("truncate", "strings", [
    "Take a string and truncate it to 10 characters with an ellipsis.",
    "Given some text, cut it to at most 10 characters, adding an ellipsis.",
    "Take a string and limit it to 10 characters with an ellipsis.",
], """
def truncate(text):
    return text if len(text) <= 10 else text[:7] + "..."
""", [["short"], ["exactly 10"], ["this is far too long"]])

fn("caesar", "strings", [
    "Take a string and shift each letter by 3.",
    "Given some text, apply a caesar cipher with a shift of 3.",
    "Take a string and rotate every letter forward by 3.",
], """
def caesar(text):
    out = []
    for c in text:
        if "a" <= c <= "z":
            out.append(chr((ord(c) - 97 + 3) % 26 + 97))
        elif "A" <= c <= "Z":
            out.append(chr((ord(c) - 65 + 3) % 26 + 65))
        else:
            out.append(c)
    return "".join(out)
""", [["Hello, xyz!"], [""]])

fn("numbers_in_text", "strings", [
    "Take a string and find all the numbers in it.",
    "Given some text, extract every number.",
    "Take a string and pull out all the integers.",
], """
import re
def numbers_in_text(text):
    return [int(n) for n in re.findall(r"[0-9]+", text)]
""", [["3 apples and 12 pears"], ["none"], ["a1b22c333"]])

fn("emails", "strings", [
    "Take a string and find all the email addresses in it.",
    "Given some text, extract the email addresses.",
    "Take a string and pull out every email.",
], """
import re
def emails(text):
    return re.findall(r"[\\w.+-]+@[\\w-]+\\.[\\w.-]+", text)
""", [["write to ann@example.com or bob.smith@mail.co.uk"], ["nobody here"]])

fn("reverse_words", "strings", [
    "Take a sentence, split it into words, reverse them, and join them with spaces.",
    "Given a sentence, reverse the order of its words.",
    "Take a sentence and put its words in reverse order.",
], """
def reverse_words(sentence):
    return " ".join(reversed(sentence.split()))
""", [["one two three"], [""], ["solo"]])

# ------------------------------------------------------------------ dictionaries
fn("invert", "dictionaries", [
    "Take a dictionary and swap its keys and values.",
    "Given a mapping, invert it.",
    "Take a dictionary and flip the keys and the values.",
], """
def invert(mapping):
    return {v: k for k, v in mapping.items()}
""", [[{"a": 1, "b": 2}], [{}]])

fn("sort_by_value", "dictionaries", [
    "Take a dictionary and sort it by value.",
    "Given a mapping, order its entries by their values.",
    "Take a dictionary and sort its items by value.",
], """
def sort_by_value(mapping):
    return dict(sorted(mapping.items(), key=lambda kv: kv[1]))
""", [[{"b": 2, "a": 3, "c": 1}], [{}]])

fn("merge_dicts", "dictionaries", [
    "Take two dictionaries and merge them.",
    "Given two mappings, combine them into one, with the second winning.",
    "Take two dictionaries and join them together.",
], """
def merge_dicts(first, second):
    out = dict(first)
    out.update(second)
    return out
""", [[{"a": 1, "b": 2}, {"b": 3, "c": 4}], [{}, {"x": 1}]])

fn("keys", "dictionaries", [
    "Take a dictionary and get its keys.",
    "Given a mapping, list its keys.",
    "Take a dictionary and return the keys.",
], """
def keys(mapping):
    return [k for k in mapping]
""", [[{"a": 1, "b": 2}], [{}]])

fn("filter_dict", "dictionaries", [
    "Take a dictionary and keep the entries whose value is greater than 10.",
    "Given a mapping, keep only the items with a value above 10.",
    "Take a dictionary and remove the entries with a value of 10 or less.",
], """
def filter_dict(mapping):
    return {k: v for k, v in mapping.items() if v > 10}
""", [[{"a": 5, "b": 10, "c": 11}], [{}]])

fn("group_by_letter", "dictionaries", [
    "Take a list of words and group them by their first letter.",
    "Given some words, group them by first letter.",
    "Take a list of words and sort them into groups by their first letter.",
], """
def group_by_letter(words):
    out = {}
    for w in words:
        out.setdefault(w[0], []).append(w)
    return out
""", [[["apple", "bean", "avocado", "beet", "corn"]], [[]]])

fn("dict_from_lists", "dictionaries", [
    "Take two lists and pair them up into a dictionary.",
    "Given a list of keys and a list of values, zip them into a dictionary.",
    "Take two lists and turn them into a dictionary.",
], """
def dict_from_lists(keys, values):
    return {k: v for k, v in zip(keys, values)}
""", [[["a", "b"], [1, 2]], [[], []]])

fn("total_values", "dictionaries", [
    "Take a dictionary and add up its values.",
    "Given a mapping, sum the values.",
    "Take a dictionary and find the total of its values.",
], """
def total_values(mapping):
    return sum(mapping.values())
""", [[{"a": 1, "b": 2.5}], [{}]])

# ------------------------------------------------------------------ files and formats
FILES = {"notes.txt": "first line\nsecond line\nthird\n", "data.json": '{"name": "Ess", "tags": ["a", "b"]}',
         "table.csv": "name,age\nann,31\nbob,27\n"}

fn("read_text", "files", [
    "Take a path and read the file.",
    "Given a file path, read its contents.",
    "Take a file and return its text.",
], """
def read_text(path):
    with open(path) as f:
        return f.read()
""", [["{tmp}/notes.txt"]], files=FILES)

fn("read_lines", "files", [
    "Take a path and read the file's lines.",
    "Given a file, read it and split it into lines.",
    "Take a path and get the lines of the file.",
], """
def read_lines(path):
    with open(path) as f:
        return f.read().splitlines()
""", [["{tmp}/notes.txt"]], files=FILES)

fn("count_lines", "files", [
    "Take a path, read the file, split it into lines, and count them.",
    "Given a file, count its lines.",
    "Take a file path and find how many lines the file has.",
], """
def count_lines(path):
    with open(path) as f:
        return len(f.read().splitlines())
""", [["{tmp}/notes.txt"]], files=FILES)

fn("write_text", "files", [
    "Take a text and a path, and write the text to the path.",
    "Given some text and a file path, save the text to the file.",
    "Take a string and a path and write it to the file at the path.",
], """
def write_text(text, path):
    with open(path, "w") as f:
        f.write(text)
""", [["hello there", "{tmp}/out.txt"]], files={})

fn("append_line", "files", [
    "Take a line and a path, and append the line to the file.",
    "Given a line of text and a path, add it to the end of the file.",
    "Take a string and a file path and append it to the file as a line.",
], """
def append_line(line, path):
    with open(path, "a") as f:
        f.write(line + "\\n")
""", [["fourth", "{tmp}/notes.txt"]], files=FILES)

fn("read_json", "files", [
    "Take a path, read the file, and parse it as json.",
    "Given a json file, load it.",
    "Take a path and read the json in the file.",
], """
import json
def read_json(path):
    with open(path) as f:
        return json.load(f)
""", [["{tmp}/data.json"]], files=FILES)

fn("write_json", "files", [
    "Take some data and a path, and write the data to the path as json.",
    "Given a dictionary and a file path, save it as json.",
    "Take a value and a path and dump it to the file as json.",
], """
import json
def write_json(data, path):
    with open(path, "w") as f:
        json.dump(data, f)
""", [[{"a": [1, 2]}, "{tmp}/out.json"]], files={})

fn("read_csv", "files", [
    "Take a path, read the file, and parse it as csv.",
    "Given a csv file, read its rows.",
    "Take a path and load the csv rows from the file.",
], """
import csv
def read_csv(path):
    with open(path, newline="") as f:
        return list(csv.reader(f))
""", [["{tmp}/table.csv"]], files=FILES)

fn("list_dir", "files", [
    "Take a directory and list its files.",
    "Given a folder, list the names of the files in it, sorted.",
    "Take a directory path and get the sorted list of its entries.",
], """
import os
def list_dir(directory):
    return os.listdir(directory)
""", [["{tmp}"]], files=FILES, check="sorted(r) == sorted(['notes.txt', 'data.json', 'table.csv'])")

fn("exists", "files", [
    "Take a path and check if it exists.",
    "Given a file path, test whether the file exists.",
    "Take a path and see whether there is a file there.",
], """
import os
def exists(path):
    return os.path.exists(path)
""", [["{tmp}/notes.txt"], ["{tmp}/missing.txt"]], files=FILES)

fn("file_size", "files", [
    "Take a path and get the file's size.",
    "Given a file, find its size in bytes.",
    "Take a path and measure how many bytes the file has.",
], """
import os
def file_size(path):
    return os.stat(path).st_size
""", [["{tmp}/notes.txt"]], files=FILES)

# ------------------------------------------------------------------ system
fn("reserve_memory", "system", [
    "Reserve 4096 bytes of memory from the kernel.",
    "Ask the operating system for 4096 bytes of memory.",
    "Allocate 4096 bytes from the kernel.",
], """
import mmap
def reserve_memory():
    return mmap.mmap(-1, 4096)
""", [[]], check="len(r) == 4096")

fn("native_window", "system", [
    "Render an Apple native window.",
    "Open a native macOS window titled 'Hello'.",
    "Show a Cocoa window that is 800 by 600.",
], """
import AppKit
def native_window():
    app = AppKit.NSApplication.sharedApplication()
    window = AppKit.NSWindow.alloc().initWithContentRect_styleMask_backing_defer_(
        AppKit.NSMakeRect(0, 0, 640, 400), AppKit.NSWindowStyleMaskTitled, AppKit.NSBackingStoreBuffered, False)
    window.makeKeyAndOrderFront_(None)
    app.run()
""", compile=True, expect=["AppKit.NSWindow", "makeKeyAndOrderFront_", "app.run()"])

fn("run_command", "system", [
    "Take a command, run it, and return its output.",
    "Given a shell command, execute it and capture what it prints.",
    "Take a command and get its output.",
], """
import subprocess
def run_command(command):
    return subprocess.check_output(command, shell=True, text=True)
""", [["echo hi"], ["printf 'a\\nb'"]])

fn("env_var", "system", [
    "Get the environment variable 'HOME'.",
    "Read the HOME environment variable.",
    "Look up the value of the 'HOME' environment variable.",
], """
import os
def env_var():
    return os.environ.get("HOME")
""", [[]])

fn("now", "system", [
    "Get the current time.",
    "Find out what time it is now.",
    "Return the current date and time.",
], """
import datetime
def now():
    return datetime.datetime.now()
""", [[]], check="isinstance(r, __import__('datetime').datetime)")

fn("wait", "system", [
    "Take a number of seconds and wait that long.",
    "Given some seconds, sleep for that many seconds.",
    "Take a duration in seconds and pause for it.",
], """
import time
def wait(seconds):
    time.sleep(seconds)
""", [[0], [0.01]])

fn("cpu_count", "system", [
    "Count the cpu cores.",
    "Find how many processors the machine has.",
    "Get the number of cpus.",
], """
import os
def cpu_count():
    return os.cpu_count()
""", [[]])

fn("fetch", "system", [
    "Take a url and fetch it.",
    "Given a url, download the page and return its text.",
    "Take a web address and get its contents.",
], """
import urllib.request
def fetch(url):
    return urllib.request.urlopen(url).read().decode()
""", compile=True, expect=["urllib.request.urlopen("])

fn("sha256", "system", [
    "Take a string and hash it with sha256.",
    "Given some text, compute its sha256 digest in hex.",
    "Take a string and find its sha-256 hash.",
], """
import hashlib
def sha256(text):
    return hashlib.sha256(text.encode()).hexdigest()
""", [["hello"], [""]])

fn("base64_encode", "system", [
    "Take a string and encode it in base64.",
    "Given some text, convert it to base64.",
    "Take a string and base64 encode it.",
], """
import base64
def base64_encode(text):
    return base64.b64encode(text.encode()).decode()
""", [["hello"], [""]])

fn("roll_die", "system", [
    "Roll a six-sided die.",
    "Pick a random number between 1 and 6.",
    "Generate a random integer from 1 to 6.",
], """
import random
def roll_die():
    return random.randint(1, 6)
""", [[]], check="r in range(1, 7)")

assert len(F) == 100, len(F)
assert len({f["name"] for f in F}) == 100

# ------------------------------------------------------------------ sentences that define their own words
# Each defines a verb ("To <verb> a <noun>: ...") and then uses it. Checked like the functions above.
DEFINITIONS = [
    {"name": "mean_of_normalized", "english": "To normalize a vector: subtract the minimum from each, and divide each by the range. Take a vector, normalize it, and find the mean.",
     "reference": "def mean_of_normalized(v):\n    lo, hi = min(v), max(v)\n    return sum((x - lo) / (hi - lo) for x in v) / len(v)\n", "tests": [[[1, 2, 3, 4]], [[10, 0, 5]]]},
    {"name": "sum_of_fourth_powers", "english": "To quad a number: multiply it by itself, and multiply that by itself again. Take some numbers, quad each, and add them up.",
     "reference": "def sum_of_fourth_powers(v):\n    return sum((x * x) * (x * x) for x in v)\n", "tests": [[[1, 2, 3]], [[]]]},
    {"name": "fahrenheit_spread", "english": "To warm a number: convert it to fahrenheit. Take some numbers, warm each, and find the range.",
     "reference": "def fahrenheit_spread(v):\n    f = [x * 9 / 5 + 32 for x in v]\n    return max(f) - min(f)\n", "tests": [[[0, 100]], [[-40, 37, 20]]]},
    {"name": "layered", "english": "To tidy a number: double it, and add 1. To finish a number: tidy it, and halve it. Take a number and finish it.",
     "reference": "def layered(n):\n    return (n * 2 + 1) / 2\n", "tests": [[3], [0], [-2.5]]},
    {"name": "rms_by_definition", "english": "To square-average a vector: square each element, and find the mean. Take a vector, square-average it, and take the square root.",
     "reference": "import math\ndef rms_by_definition(v):\n    return math.sqrt(sum(x * x for x in v) / len(v))\n", "tests": [[[1, 2, 3, 4]], [[3]]]},
]
