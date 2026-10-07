package main

import (
	"errors"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"
)

const usage = "usage: wc [-l] [-w] [-c] [file…]"

func main() {
	os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

type result struct {
	counts Counts
	name   string
}

// run is the entry point for `wc [-l] [-w] [-c] [file…]`; it returns the exit code.
func run(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	var showLines, showWords, showBytes bool
	var files []string
	for _, a := range args {
		if len(a) > 1 && a[0] == '-' {
			// Combined flags such as -lw are allowed.
			for _, f := range a[1:] {
				switch f {
				case 'l':
					showLines = true
				case 'w':
					showWords = true
				case 'c':
					showBytes = true
				default:
					fmt.Fprintln(stderr, usage)
					return 2
				}
			}
			continue
		}
		files = append(files, a)
	}
	if !showLines && !showWords && !showBytes {
		showLines, showWords, showBytes = true, true, true
	}

	var results []result
	exit := 0
	if len(files) == 0 {
		c, err := Count(stdin)
		if err != nil {
			fmt.Fprintf(stderr, "wc: %s: %s\n", "standard input", reason(err))
			exit = 1
		} else {
			results = append(results, result{c, ""})
		}
	}
	var total Counts
	for _, name := range files {
		c, err := countFile(name)
		if err != nil {
			fmt.Fprintf(stderr, "wc: %s: %s\n", name, reason(err))
			exit = 1
			continue
		}
		total.Lines += c.Lines
		total.Words += c.Words
		total.Bytes += c.Bytes
		results = append(results, result{c, name})
	}
	if len(files) > 1 {
		results = append(results, result{total, "total"})
	}

	pick := func(c Counts) []int64 {
		var v []int64
		if showLines {
			v = append(v, c.Lines)
		}
		if showWords {
			v = append(v, c.Words)
		}
		if showBytes {
			v = append(v, c.Bytes)
		}
		return v
	}
	width := 0
	for _, r := range results {
		for _, n := range pick(r.counts) {
			if w := len(strconv.FormatInt(n, 10)); w > width {
				width = w
			}
		}
	}
	for _, r := range results {
		var parts []string
		for _, n := range pick(r.counts) {
			parts = append(parts, fmt.Sprintf("%*d", width, n))
		}
		if r.name != "" {
			parts = append(parts, r.name)
		}
		fmt.Fprintln(stdout, strings.Join(parts, " "))
	}
	return exit
}

func countFile(name string) (Counts, error) {
	f, err := os.Open(name)
	if err != nil {
		return Counts{}, err
	}
	defer f.Close()
	return Count(f)
}

// reason strips the operation and path from an OS error, leaving e.g. "no such file or directory".
func reason(err error) string {
	var pe *os.PathError
	if errors.As(err, &pe) {
		return pe.Err.Error()
	}
	return err.Error()
}
