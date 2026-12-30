type Pattern = (size: number) => string;
const repeat = (part: string): Pattern => (size) => part.repeat(Math.ceil(size / part.length)).slice(0, size);
/** Adds the parts for 0, 1, 2, ... until the text is long enough. */
const each = (part: (i: number) => string): Pattern => (size) => {
  const parts: string[] = [];
  for (let i = 0, length = 0; length < size; i++) length += parts[parts.push(part(i)) - 1].length;
  return parts.join("").slice(0, size);
};
const around = (before: string, middle: string, after: string): Pattern => (size) => {
  const count = Math.floor(size / (before.length + after.length));
  return before.repeat(count) + middle + after.repeat(count);
};

/** Texts that made other parsers slow, or run out of memory. */
export const KNOWN: Record<string, Pattern> = {
  "[": repeat("["), "![": repeat("!["), "]": repeat("]"), "*": repeat("*"), _: repeat("_"), "`": repeat("`"), "~": repeat("~"), ">": repeat(">"), "<": repeat("<"), "|": repeat("|"), "&": repeat("&"), "\\": repeat("\\"),
  "*a_": repeat("*a_ "), "a**b": repeat("a**b"), "*a **a": repeat("*a **a "), "~~a ~": repeat("~~a ~"), "a* a_": repeat("a* a_ "),
  "[a](": repeat("[a]("), "[a](<b": repeat("[a](<b"), "[][": repeat("[]["), "[a][b]": repeat("[a][b]"), "links in links": around("[", "a", "](u)"), "pictures in pictures": around("![", "a", "](u)"),
  "more backticks each time": each((i) => `e${"`".repeat(i + 1)}`), "marks in marks": around("*a **a ", "b", " a** a*"),
  "quotes of all depths": each((i) => `${">".repeat(i % 100)} a\n`), "deeper quote in each line": each((i) => `${">".repeat(i)}a\n`),
  "lists in one line": repeat("- "), "deeper list in each line": each((i) => `${"  ".repeat(i)}- a\n`), "many items": repeat("- a\n"), "empty items": repeat("-\n"), "lists that take turns": repeat("1. a\n1) b\n"),
  "many columns": (size) => `${"|a".repeat(size / 5)}\n${"|-".repeat(size / 5)}`, "many columns, short rows": (size) => `${"|a".repeat(size / 6)}\n${"|-".repeat(size / 6)}\n${"a\n".repeat(size / 6)}`,
  "many rows": (size) => `|a|b|\n|-|-|\n${"|c|d|\n".repeat(size / 6)}`, "rows without a head": repeat("|a|b|\n"),
  "many definitions": each((i) => `[a${i}]: u\n`), "one definition, many uses": (size) => `[a]: ${"u".repeat(size / 2)}\n\n${"[a] ".repeat(size / 8)}`, "titles that do not end": repeat("[a]: u '\n"), "[a in each line": repeat("[a\n"),
  "<!--": repeat("a <!-- "), "<?": repeat("a <? "), "<a b='": repeat("<a b='"), "<a": repeat("<a "), "many spaces": (size) => `a${" ".repeat(size)}b`, "empty lines": repeat("\n"), "short lines": repeat("a\n"), "hard breaks": repeat("a  \n"), tabs: repeat("\t"),
  "http://": repeat("http://"), "www.": repeat("www."), "a@": repeat("a@"), "a.": repeat("a."), "address and (((": (size) => `http://a.b/${"(".repeat(size)}`, "address and )))": (size) => `http://a.b/${")".repeat(size)}`,
  "address and entities": (size) => `http://a.b/${"&a;".repeat(size / 3)}`, "names of emails": repeat("a_b-c.d+"), "&#1": repeat("&#1"), "&amp;": repeat("&amp;"), "# ": repeat("# "), "# a # # #": (size) => `# a${" #".repeat(size / 2)}`, "lines with =": repeat("a\n="), NUL: repeat("\0"),
};

/** Aimed at how this parser works: at what it remembers, and at what it looks for again. */
export const OWN: Record<string, Pattern> = {
  // Definitions and their uses.
  "definitions with the same label": repeat("[a]: u\n"), "a definition that nearly ends": repeat("[a]: u 'b' c\n"), "titles of three kinds": repeat("[a]: u \"\n[b]: u '\n[c]: u (\n"), "a title over all lines": (size) => `[a]: u "${"b\n".repeat(size / 2)}`,
  "long labels": repeat(`[${"a".repeat(998)}]`), "labels that are too long": repeat(`[${"a".repeat(1100)}]`), "labels with backslashes": repeat("[\\]"), "brackets after brackets": repeat("][\\[\\["), "definitions in quotes": repeat("> [a]: u\n\n"),
  "definitions below headings": repeat("[a]: u\n===\n"), "uses of definitions with titles": (size) => `[a]: u "${"t".repeat(1000)}"\n\n${"[a]".repeat(size / 3)}`, "many labels without one": each((i) => `[a${i}] `),
  "spaces after an address": repeat(`[a](u${" ".repeat(50)}`), "open parentheses in addresses": repeat("[a](u(u(u"), "titles in links": repeat("[a](u \"[a](u '"), "links in a picture": (size) => `${"![".repeat(size / 8)}${"[a](b)".repeat(size / 8)}`,
  "pictures around links": repeat("![[a](b)"), "links after open brackets": (size) => `${"[".repeat(size / 3)}${"[a](b)".repeat(size / 9)}`, "links in links in turns": repeat("[[a](b)](c)"),
  // Tables.
  "heads of other widths": each((i) => `${"|a".repeat((i % 50) + 1)}|\n${"|-".repeat(((i + 1) % 50) + 1)}|\n`), "tables of one row": repeat("|a|\n|-|\n\n"), "escaped lines in cells": (size) => `|a|\n|-|\n|${"\\|".repeat(size / 2)}`, "lines below no head": repeat("|-|\n"),
  "cells with open marks": (size) => `|a|b|\n|-|-|\n${"|*a|`b|\n".repeat(size / 8)}`, "one wide head after the other": (size) => `${"|a".repeat(size / 20)}\n${"|-".repeat(size / 20)}\n\n`.repeat(5),
  // Lists and quotes.
  "empty lines in a deep list": (size) => `${"- ".repeat(99)}a\n${"\n".repeat(size - 200)}`, "short lines below a deep list": (size) => `${"- ".repeat(99)}a\n${"b\n".repeat(size / 2 - 100)}`, "short lines below a deep quote": (size) => `${">".repeat(99)}a\n${"b\n".repeat(size / 2 - 50)}`,
  "a deep list again and again": repeat(`${"- ".repeat(60)}a\n`), "wide spaces in a deep list": (size) => `${"- ".repeat(99)}a\n${" ".repeat(size / 100)}\n`.repeat(50), "* * * a": (size) => `${"* ".repeat(size / 2)}a`, "- - - in each line": repeat(`${"- ".repeat(150)}a\n`), "quote and list in turns": repeat("> - "), "numbers that go on": each((i) => `${i}. a\n\n`),
  "tabs in items": repeat("-\t\ta\n"), "code in items": repeat("-     a\n\n      b\n"),
  // HTML.
  "quotes that change sides": repeat(" b='<a c=\" d='"), "tags in attributes": repeat("<a b='<a c=\"<a d='"), "tag with many attributes": (size) => `<a${" b=c".repeat(size / 4)}`, "attributes that begin tags": repeat("<a b=\"'\" c='\"' "), "tag with many spaces": repeat(`<a${" ".repeat(60)}b `),
  "spaces around =": repeat("<a b   =   "), "</a": repeat("</a "), "<!a": repeat("a <!a "), "<![CDATA[": repeat("a <![CDATA["), "comments that nearly end": repeat("a <!-- --"), "blocks of HTML": repeat("<div>\n\n"), "blocks of comments": repeat("<!--\n"), "<a in each line": repeat("<a \n"), "< x ><": repeat("<x><"),
  // Addresses.
  "_www.a": repeat("_www.a"), "_http://a_b.c": repeat("_http://a_b.c"), "*www.a.b*": repeat("*www.a.b*"), "(www.a.b)": repeat("(www.a.b)"), "www..": repeat("www.. "), "long hosts": (size) => ` www.${"a.".repeat(size / 2)}`, "underscores in a host": (size) => `(www.${"a_b.".repeat(size / 4)}`, "address and ;": (size) => `www.a.b/${"a;".repeat(size / 2)}`,
  "address and ).": (size) => `www.a.b/${").".repeat(size / 2)}`, "@ in turns": repeat("a@b.c@"), "a@b_": repeat("a@b_c "), "long names before @": (size) => `${"a.".repeat(size / 2)}@`, "hosts of emails": (size) => `a@${"b.".repeat(size / 2)}`, "<a:": repeat("<ab:c"), "<a@": repeat("<a@b."), "<https://a.b> in brackets": repeat("[<ab:c>"),
  "many addresses": repeat("www.a.b "), "many addresses with https": repeat("https://a.b c "),
  // Entities and escapes.
  "&aaaa": repeat(`&${"a".repeat(31)}`), "&copy": repeat("&copy"), "&#x10ffff;": repeat("&#x10ffff;"), "escapes in an address": (size) => `[a](${"\\(".repeat(size / 2)})`, "entities in a title": (size) => `[a](b "${"&amp;".repeat(size / 5)}")`, "backslashes at line ends": repeat("a\\\n"),
  // Marks.
  "a long fence with one more": (size) => `${"`".repeat(size)}a\``, "a long fence": repeat("```"),
  "***a": repeat("***a "), "*a**b***c": repeat("*a**b***c"), "_ and * and ~~": repeat("_a *b ~~c "), "closing marks only": repeat("a** b__ c~~ "), "marks in open brackets": repeat("[*a _b "), "marks of all lengths": each((i) => `${"*".repeat((i % 40) + 1)}a `), "~~ in turns": repeat("~~a~~b"), "`a``b": repeat("`a``b"),
  "spaces before a line end": (size) => `${"a ".repeat(size / 4)}${" ".repeat(size / 2)}\nb`, "spaces and signs in a heading": (size) => `# ${" ".repeat(size / 2)}a${" ".repeat(size / 2)}#`, "headings with the same text": repeat("# a\n"), "headings that count": each((i) => `# a ${i % 5}\n# a\n`), "~~~": repeat("~~~ a\n"), "``` ` in each line": repeat("``` `\n"), "=== below text": repeat("a\n===\n"), "- - -": repeat("- - - \n"), "code that is indented": repeat("    a\n\n"),
};
