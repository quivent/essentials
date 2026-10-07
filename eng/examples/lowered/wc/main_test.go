package main

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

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

func TestStdinAllCounts(t *testing.T) {
	out, errs, code := runWC(t, "one two\nthree\n")
	if out != " 2  3 14\n" || errs != "" || code != 0 {
		t.Errorf("got %q %q %d", out, errs, code)
	}
}

func TestFlagOrderIsFixed(t *testing.T) {
	out, _, _ := runWC(t, "one two\nthree\n", "-c", "-l")
	if out != " 2 14\n" {
		t.Errorf("got %q", out)
	}
	out, _, _ = runWC(t, "one two\nthree\n", "-w")
	if out != "3\n" {
		t.Errorf("got %q", out)
	}
}

func TestCombinedFlags(t *testing.T) {
	out, _, code := runWC(t, "one two\nthree\n", "-lw")
	if out != "2 3\n" || code != 0 {
		t.Errorf("got %q %d", out, code)
	}
}

func TestRightAlignedToWidest(t *testing.T) {
	dir := t.TempDir()
	a := writeFile(t, dir, "a", "x\n")
	b := writeFile(t, dir, "b", strings.Repeat("word ", 300)+"\n")
	out, _, code := runWC(t, "", a, b)
	want := "   1    1    2 " + a + "\n" +
		"   1  300 1501 " + b + "\n" +
		"   2  301 1503 total\n"
	if out != want || code != 0 {
		t.Errorf("got\n%s\nwant\n%s", out, want)
	}
}

func TestSingleFileNoTotal(t *testing.T) {
	dir := t.TempDir()
	a := writeFile(t, dir, "a", "no newline")
	out, _, _ := runWC(t, "", a)
	if out != " 0  2 10 "+a+"\n" {
		t.Errorf("got %q", out)
	}
}

func TestUnreadableFile(t *testing.T) {
	dir := t.TempDir()
	missing := filepath.Join(dir, "missing")
	out, errs, code := runWC(t, "", missing)
	if out != "" {
		t.Errorf("stdout should be empty, got %q", out)
	}
	if errs != "wc: "+missing+": no such file or directory\n" {
		t.Errorf("stderr %q", errs)
	}
	if code != 1 {
		t.Errorf("exit %d", code)
	}
}

func TestDirectoryFailsOnRead(t *testing.T) {
	dir := t.TempDir()
	out, errs, code := runWC(t, "", dir)
	if out != "" || errs != "wc: "+dir+": is a directory\n" || code != 1 {
		t.Errorf("got %q %q %d", out, errs, code)
	}
}

func TestRestStillCountedAndTotal(t *testing.T) {
	dir := t.TempDir()
	a := writeFile(t, dir, "a", "one two\nthree\n")
	missing := filepath.Join(dir, "missing")
	b := writeFile(t, dir, "b", "x\n")
	out, errs, code := runWC(t, "", a, missing, b)
	want := " 2  3 14 " + a + "\n" +
		" 1  1  2 " + b + "\n" +
		" 3  4 16 total\n"
	if out != want {
		t.Errorf("got\n%s\nwant\n%s", out, want)
	}
	if !strings.HasPrefix(errs, "wc: "+missing+": ") || code != 1 {
		t.Errorf("got %q %d", errs, code)
	}
}

func TestTotalEvenIfNoneReadable(t *testing.T) {
	dir := t.TempDir()
	out, _, code := runWC(t, "", filepath.Join(dir, "x"), filepath.Join(dir, "y"))
	if out != "0 0 0 total\n" || code != 1 {
		t.Errorf("got %q %d", out, code)
	}
}

func TestUnknownFlag(t *testing.T) {
	out, errs, code := runWC(t, "abc", "-x")
	if out != "" || errs != usage+"\n" || code != 2 {
		t.Errorf("got %q %q %d", out, errs, code)
	}
	_, _, code = runWC(t, "abc", "-lx")
	if code != 2 {
		t.Errorf("combined unknown flag exit %d", code)
	}
}
