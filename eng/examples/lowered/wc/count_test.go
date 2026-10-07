package main

import (
	"errors"
	"io"
	"os"
	"strings"
	"testing"
)

func TestCountExamples(t *testing.T) {
	cases := []struct {
		in   string
		want Counts
	}{
		{"", Counts{0, 0, 0}},
		{"one two\nthree\n", Counts{2, 3, 14}},
		{"no newline", Counts{0, 2, 10}},
		{"a\tb\vc", Counts{0, 3, 5}},
	}
	for _, c := range cases {
		got, err := Count(strings.NewReader(c.in))
		if err != nil {
			t.Fatalf("Count(%q): %v", c.in, err)
		}
		if got != c.want {
			t.Errorf("Count(%q) = %v, want %v", c.in, got, c.want)
		}
	}
}

func TestCountAllWhitespaceKinds(t *testing.T) {
	got, _ := Count(strings.NewReader("a b\tc\nd\ve\ff\rg"))
	if got.Words != 7 || got.Lines != 1 {
		t.Errorf("got %v", got)
	}
	// Non-ASCII spaces (U+00A0) are not whitespace.
	got, _ = Count(strings.NewReader("a b"))
	if got.Words != 1 {
		t.Errorf("NBSP split word: %v", got)
	}
}

// oneByteReader forces words to span read boundaries.
type oneByteReader struct{ r io.Reader }

func (o oneByteReader) Read(p []byte) (int, error) { return o.r.Read(p[:1]) }

func TestCountWordAcrossReads(t *testing.T) {
	got, _ := Count(oneByteReader{strings.NewReader("one two\nthree\n")})
	if got != (Counts{2, 3, 14}) {
		t.Errorf("got %v", got)
	}
}

type failReader struct{}

func (failReader) Read([]byte) (int, error) { return 0, errors.New("boom") }

func TestCountRefusesOnReadError(t *testing.T) {
	if _, err := Count(failReader{}); err == nil {
		t.Fatal("expected read error")
	}
	d, err := os.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := Count(d); err == nil {
		t.Fatal("expected read error on directory")
	}
}

// zeroReader yields n bytes of "ab \n" repeated.
type patternReader struct{ left int }

func (p *patternReader) Read(b []byte) (int, error) {
	if p.left == 0 {
		return 0, io.EOF
	}
	n := min(len(b), p.left)
	for i := range n {
		b[i] = "ab \n"[i%4]
	}
	p.left -= n
	return n, nil
}

// Memory use must stay constant: allocations do not grow with input size.
func TestCountConstantMemory(t *testing.T) {
	small := testing.AllocsPerRun(5, func() { Count(&patternReader{left: 1 << 10}) })
	large := testing.AllocsPerRun(5, func() { Count(&patternReader{left: 64 << 20}) })
	if large > small {
		t.Errorf("allocations grew with input: %v -> %v", small, large)
	}
}
