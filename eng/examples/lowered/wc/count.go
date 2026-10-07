package main

import "io"

// Counts holds the lines, words and bytes of a stream.
type Counts struct {
	Lines, Words, Bytes int64
}

// isWhitespace reports whether b is space, tab, newline, vertical tab,
// form feed or carriage return (C locale; no unicode spaces).
func isWhitespace(b byte) bool {
	switch b {
	case ' ', '\t', '\n', '\v', '\f', '\r':
		return true
	}
	return false
}

// bufSize is the fixed read buffer; memory use stays constant regardless of input size.
const bufSize = 32 * 1024

// Count counts lines, words and bytes of r in one pass. A line is a newline
// character; a word is a maximal run of non-whitespace bytes. If reading
// fails, it returns the counts so far and the read error.
func Count(r io.Reader) (Counts, error) {
	var c Counts
	var buf [bufSize]byte
	inWord := false
	for {
		n, err := r.Read(buf[:])
		for _, b := range buf[:n] {
			if isWhitespace(b) {
				if b == '\n' {
					c.Lines++
				}
				inWord = false
			} else if !inWord {
				c.Words++
				inWord = true
			}
		}
		c.Bytes += int64(n)
		if err == io.EOF {
			return c, nil
		}
		if err != nil {
			return c, err
		}
	}
}
