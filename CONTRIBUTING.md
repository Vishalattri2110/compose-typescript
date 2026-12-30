# Contributing

Thank you for looking at this. The framework is young and few people have used it, so a report of what confused you is worth as much as code.

## Without writing code

- **Try it and tell us** where you got stuck, also when it turned out to be your own mistake. Then a page or an error message is missing something.
- **Try the documentation on a real phone, or with a screen reader.** Nobody has done that yet. [What was tested and what was not](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/browsers) says where to look.
- **Correct a text.** English is not the first language of the author.

Questions and ideas go to [Discussions](https://github.com/ahmadnathanfirdaus/compose-typescript/discussions), mistakes to [Issues](https://github.com/ahmadnathanfirdaus/compose-typescript/issues), and security problems [there](SECURITY.md).

## Before you write code

A small repair can come as a pull request right away. For a new component, a new option, or a change in behavior, open a discussion or an issue first. It would be a pity if you wrote something that does not fit.

What usually does not fit:

- a new dependency. The browser gets none, except one for reading QR codes, which is only loaded with the scanner;
- something that an app can do in a few lines;
- code, icons, or texts from another project, unless its license allows it and it is named in `NOTICE`.

## Set up

You need [Bun](https://bun.sh) 1.3 or newer, and Node 22.12 or newer.

```bash
git clone https://github.com/ahmadnathanfirdaus/compose-typescript.git
cd compose-typescript
bun install
bun run typecheck
bun run test
```

All tests take a few minutes. While you work, run only the ones that fit: `bunx vitest run tests/forms`.

The documentation is the best place to see a change. It uses the framework from the folder above:

```bash
cd website
bun install
bun run dev            # the framework
bun run dev:ui         # Compose UI
bun run dev:material   # Compose Material
```

## Rules

`CLAUDE.md` has the rules of the code, for people and for AI assistants. The most important ones:

- Everything is in English.
- The framework has no look. Compose UI (`src/ui`) and Compose Material (`src/material`) are drawn on it and do not know each other. A test watches this border.
- Every component works from the keyboard, says what it is to a screen reader, and gives the same HTML on the server and in the browser.
- Compose Material looks and is named like Material UI, but has no code of it.
- A repair comes with a test that fails without it.
- A change that people notice gets a line in `CHANGELOG.md`, under "Next".

happy-dom, in which the tests run, has no layout. Look at anything that can be seen in a real browser too: light and dark, wide and narrow.

After changing a public name or option, run `node scripts/make-skill-api.mjs`, which writes the list of names for AI assistants, and `node scripts/public-names.mjs`, which writes down what is promised until 2.0. A test fails when something of that list is gone. What is public only because another part of the framework needs it begins its description with `@internal`.

## Pull requests

Start from `next`, and send it to `next`. `main` is what is published. Say what was wrong and how you checked the change; a picture helps when it can be seen.

You may use AI tools. Read and try what they wrote before you send it, and say so in the pull request. You answer for it, not the tool.

By sending a change you agree that it is published under the [Apache License 2.0](LICENSE).
