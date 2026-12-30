---
title: Markdown
description: A text in Markdown in the look of the theme, with tables on paper, tasks, and code that can be copied.
components: Markdown
looks: markdown
---
::example markdown/text

`Markdown` is in `compose-typescript/material/markdown`. It shows what `parseMarkdown()` or `rememberMarkdown()` from `compose-typescript/markdown` has read. The guide to [Markdown](framework:/docs/markdown) says how to do that without a parser in the browser, how a text from an AI grows on the page, and what happens with texts from strangers.

Tables, links, dividers, and checkboxes are those of Compose Material. What a theme says about [Table](/components/table) or [Link](/components/typography) counts here too. `headingVariants` says which [text style](/components/typography) each heading has.

`labels` changes the words of the button that copies. They are English until you do.

## Keyboard

| Key | What it does |
|---|---|
| Tab | Goes to links, to buttons that copy, and to code and tables that can scroll |
| Arrow keys | Scroll the code or the table |

## Do and do not

do: Set `headingLevel: 2` on a page that has a title, so there is only one `<h1>`.
do: Read the text in `load()` when it is known there.
not: Put a `Markdown` around every short text of an app. `Typography` is smaller.

## Colors and parts

These names work in `colors` and `parts` of the component, and for all of them at once in a [theme](/guide/changing#one-kind-everywhere).

::looks

## Options

::components
