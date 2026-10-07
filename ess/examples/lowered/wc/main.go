// Command wc counts lines, words and bytes in files or stdin.
package main

import (
	"errors"
	"flag"
	"fmt"
	"io"
	iofs "io/fs"
	"os"
	"strconv"
)

const usage = "usage: wc [-l] [-w] [-c] [file…]"

func main() {
	os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

// result holds the counts for one input; err is set if it could not be read.
type result struct {
	name                string
	lines, words, bytes int
	err                 error
}

// run is the CLI entry point; it returns the process exit code.
func run(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	fs := flag.NewFlagSet("wc", flag.ContinueOnError)
	fs.SetOutput(stderr)
	fs.Usage = func() { fmt.Fprintln(stderr, usage) }
	l := fs.Bool("l", false, "count lines")
	w := fs.Bool("w", false, "count words")
	c := fs.Bool("c", false, "count bytes")
	if err := fs.Parse(args); err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		return 2
	}
	// With no flags, show all three counts.
	if !*l && !*w && !*c {
		*l, *w, *c = true, true, true
	}

	var results []result
	exit := 0
	if fs.NArg() == 0 {
		r := result{}
		r.lines, r.words, r.bytes, r.err = count(stdin)
		results = append(results, r)
	}
	for _, name := range fs.Args() {
		r := result{name: name}
		f, err := os.Open(name)
		if err == nil {
			r.lines, r.words, r.bytes, r.err = count(f)
			f.Close()
		} else {
			r.err = err
		}
		results = append(results, r)
	}

	total := result{name: "total"}
	var ok []result
	for _, r := range results {
		if r.err != nil {
			// Exit 1 if any file could not be read, but still count the rest.
			fmt.Fprintf(stderr, "wc: %s: %v\n", r.name, reason(r.err))
			exit = 1
			continue
		}
		ok = append(ok, r)
		total.lines += r.lines
		total.words += r.words
		total.bytes += r.bytes
	}
	if len(results) > 1 {
		ok = append(ok, total)
	}

	// Right-align every column to the width of the widest number printed.
	width := 1
	for _, r := range ok {
		for _, n := range selected(r, *l, *w, *c) {
			width = max(width, len(strconv.Itoa(n)))
		}
	}
	for _, r := range ok {
		line := ""
		for i, n := range selected(r, *l, *w, *c) {
			if i > 0 {
				line += " "
			}
			line += fmt.Sprintf("%*d", width, n)
		}
		if r.name != "" {
			line += " " + r.name
		}
		fmt.Fprintln(stdout, line)
	}
	return exit
}

func selected(r result, l, w, c bool) []int {
	var out []int
	if l {
		out = append(out, r.lines)
	}
	if w {
		out = append(out, r.words)
	}
	if c {
		out = append(out, r.bytes)
	}
	return out
}

// count reads r in one streaming pass using a fixed-size buffer (constant memory).
// A word is a maximal run of non-whitespace; a line is a "\n" (a final line
// without "\n" is not counted, matching POSIX wc).
func count(r io.Reader) (lines, words, bytes int, err error) {
	buf := make([]byte, 64*1024)
	inWord := false
	for {
		n, rerr := r.Read(buf)
		bytes += n
		for _, b := range buf[:n] {
			if b == '\n' {
				lines++
			}
			if isSpace(b) {
				inWord = false
			} else if !inWord {
				inWord = true
				words++
			}
		}
		if rerr == io.EOF {
			return lines, words, bytes, nil
		}
		if rerr != nil {
			return lines, words, bytes, rerr
		}
	}
}

// isSpace reports whether b is whitespace in the POSIX "C" locale.
func isSpace(b byte) bool {
	switch b {
	case ' ', '\t', '\n', '\v', '\f', '\r':
		return true
	}
	return false
}

// reason strips the operation and path that os errors carry, leaving "no such file or directory".
func reason(err error) error {
	var pe *iofs.PathError
	if errors.As(err, &pe) {
		return pe.Err
	}
	return err
}
