package main

import (
	"bytes"
	"errors"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
)

// eg lines of fn count.
func TestCountExamples(t *testing.T) {
	cases := []struct {
		in                  string
		lines, words, bytes int
	}{
		{"", 0, 0, 0},
		{"one two\nthree\n", 2, 3, 14},
		{"no newline", 0, 2, 10},
		{"a\tb\vc", 0, 3, 5},
	}
	for _, c := range cases {
		l, w, b, err := count(strings.NewReader(c.in))
		if err != nil || l != c.lines || w != c.words || b != c.bytes {
			t.Errorf("count(%q) = (%d, %d, %d, %v), want (%d, %d, %d)", c.in, l, w, b, err, c.lines, c.words, c.bytes)
		}
	}
}

// ! a word is a maximal run of non-whitespace
func TestCountWordIsMaximalRunOfNonWhitespace(t *testing.T) {
	cases := map[string]int{
		"a":                  1,
		"  a  ":              1,
		"a\tb\nc\vd\fe\rf g": 7,
		"a,b;c.d":            1,
		" \t\n\v\f\r":        0,
		"héllo wörld":        2,
	}
	for in, want := range cases {
		if _, w, _, _ := count(strings.NewReader(in)); w != want {
			t.Errorf("words(%q) = %d, want %d", in, w, want)
		}
	}
}

// ! a line is a "\n"; a final line without "\n" is not counted
func TestCountLineIsNewline(t *testing.T) {
	cases := map[string]int{
		"\n":     1,
		"\n\n\n": 3,
		"a\nb":   1,
		"a\nb\n": 2,
		"a\rb\r": 0,
	}
	for in, want := range cases {
		if l, _, _, _ := count(strings.NewReader(in)); l != want {
			t.Errorf("lines(%q) = %d, want %d", in, l, want)
		}
	}
}

// Words and lines must be counted correctly across read-chunk boundaries.
type oneByteReader struct{ r io.Reader }

func (o oneByteReader) Read(p []byte) (int, error) {
	if len(p) == 0 {
		return 0, nil
	}
	return o.r.Read(p[:1])
}

func TestCountChunkBoundaries(t *testing.T) {
	in := "one two\nthree\n"
	l, w, b, err := count(oneByteReader{strings.NewReader(in)})
	if err != nil || l != 2 || w != 3 || b != 14 {
		t.Errorf("got (%d, %d, %d, %v), want (2, 3, 14)", l, w, b, err)
	}
}

// ! constant memory: counting 256 MiB must not allocate in proportion to input.
type patternReader struct{ left int }

func (p *patternReader) Read(b []byte) (int, error) {
	if p.left == 0 {
		return 0, io.EOF
	}
	n := min(len(b), p.left)
	for i := range b[:n] {
		b[i] = "ab \n"[i%4]
	}
	p.left -= n
	return n, nil
}

func TestCountConstantMemory(t *testing.T) {
	const size = 256 << 20
	var before, after runtime.MemStats
	runtime.GC()
	runtime.ReadMemStats(&before)
	_, _, b, err := count(&patternReader{left: size})
	runtime.ReadMemStats(&after)
	if err != nil || b != size {
		t.Fatalf("bytes = %d, err = %v", b, err)
	}
	if alloc := after.TotalAlloc - before.TotalAlloc; alloc > 1<<20 {
		t.Errorf("allocated %d bytes for %d bytes of input", alloc, size)
	}
}

func TestCountReadError(t *testing.T) {
	boom := errors.New("boom")
	_, _, _, err := count(io.MultiReader(strings.NewReader("x"), errReader{boom}))
	if !errors.Is(err, boom) {
		t.Errorf("err = %v, want boom", err)
	}
}

type errReader struct{ err error }

func (e errReader) Read([]byte) (int, error) { return 0, e.err }

// CLI behaviour.

func runWC(t *testing.T, stdin string, args ...string) (string, string, int) {
	t.Helper()
	var out, errb bytes.Buffer
	code := run(args, strings.NewReader(stdin), &out, &errb)
	return out.String(), errb.String(), code
}

func writeFile(t *testing.T, dir, name, content string) string {
	t.Helper()
	p := filepath.Join(dir, name)
	if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	return p
}

// with no flags, show all three counts; with no files, read stdin
func TestCLIStdinAllCounts(t *testing.T) {
	out, _, code := runWC(t, "one two\nthree\n")
	if code != 0 || out != " 2  3 14\n" {
		t.Errorf("got %q, code %d", out, code)
	}
}

// print the selected counts right-aligned, then the filename
func TestCLISelectedCounts(t *testing.T) {
	dir := t.TempDir()
	f := writeFile(t, dir, "a", "one two\nthree\n")
	cases := map[string][]string{
		"2 " + f + "\n":        {"-l", f},
		"3 " + f + "\n":        {"-w", f},
		"14 " + f + "\n":       {"-c", f},
		" 2 14 " + f + "\n":    {"-c", "-l", f}, // order is always lines, words, bytes
		" 2  3 14 " + f + "\n": {f},
	}
	for want, args := range cases {
		if out, _, code := runWC(t, "", args...); out != want || code != 0 {
			t.Errorf("wc %v = %q (code %d), want %q", args, out, code, want)
		}
	}
}

// if more than one file: print a "total" line
func TestCLITotal(t *testing.T) {
	dir := t.TempDir()
	a := writeFile(t, dir, "a", "one two\nthree\n")
	b := writeFile(t, dir, "b", "no newline")
	out, _, code := runWC(t, "", a, b)
	want := " 2  3 14 " + a + "\n 0  2 10 " + b + "\n 2  5 24 total\n"
	if code != 0 || out != want {
		t.Errorf("got %q, want %q", out, want)
	}
	out, _, _ = runWC(t, "", a)
	if strings.Contains(out, "total") {
		t.Errorf("single file printed total: %q", out)
	}
}

// ! exit 1 if any file could not be read, but still count the rest
func TestCLIMissingFile(t *testing.T) {
	dir := t.TempDir()
	a := writeFile(t, dir, "a", "one two\nthree\n")
	missing := filepath.Join(dir, "missing")
	out, errOut, code := runWC(t, "", missing, a)
	if code != 1 {
		t.Errorf("exit code = %d, want 1", code)
	}
	if !strings.Contains(errOut, missing) {
		t.Errorf("stderr %q does not name %s", errOut, missing)
	}
	want := " 2  3 14 " + a + "\n 2  3 14 total\n"
	if out != want {
		t.Errorf("stdout = %q, want %q", out, want)
	}
	// A directory opens but cannot be read.
	if _, _, code := runWC(t, "", dir); code != 1 {
		t.Errorf("directory: exit code = %d, want 1", code)
	}
}

func TestCLIBadFlag(t *testing.T) {
	_, errOut, code := runWC(t, "", "-x")
	if code != 2 || !strings.Contains(errOut, usage) {
		t.Errorf("code %d, stderr %q", code, errOut)
	}
}
