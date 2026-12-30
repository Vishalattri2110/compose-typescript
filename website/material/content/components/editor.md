---
title: Editor
description: A field for texts with headings, lists, links, and pictures, with a toolbar.
components: Editor, EditorContent, EditorToolbar, EditorButton, EditorBlockType
looks: editor
---
::example editor/article

`Editor` is in `compose-typescript/material/editor`. The guide to the [editor](framework:/docs/editor) says what to install, how a text is saved and shown again, how pictures are sent, and what the editor cannot do.

## In a form

::example editor/comment

`form.field()` brings the value, the error, and the name. `maxLength` shows a counter. A text that is too long is not cut off, so add `EditorRules.length()` to the rules.

## The toolbar

`toolbar` takes the buttons in your order. `"|"` is a line, and `"blockType"` the menu for paragraphs and headings. `toolbar: false` leaves the bar out, and the keys still work. For a button of your own, draw the bar yourself:

```ts
const WithSignature = (text: EditorState) => Editor({
  state: text, label: "Mail",
  toolbar: () => EditorToolbar({}, () => {
    EditorBlockType();
    EditorButton("bold");
    EditorButton("link");
    Button({ size: "small", onClick: () => text.insert(documentFromText("Ada")) }, () => Typography("Sign"));
  }),
});
```

On a narrow screen the bar is one row that scrolls. It stays in view while a long text goes by.

## Show a saved text

`EditorContent(document)` looks like [Markdown](/components/markdown) and takes the same options. It brings nothing of the editor to the page.

## Keyboard

| Key | What it does |
|---|---|
| Tab | Goes to the toolbar, which is one stop, and to the text. In a list it moves the item one level deeper |
| Escape, then Tab | Leaves the text from anywhere |
| Arrow keys, Home, End | Move between the buttons of the toolbar |
| Ctrl or ⌘ with B, I, U, E, K | Bold, italic, underlined, code, link |

The guide has [all keys](framework:/docs/editor#typing-and-keys).

## Do and do not

do: Give every editor a `label`. `hiddenLabel` hides it from the screen only.
do: Switch off with `features` what your pages have no room for, such as headings in a comment.
not: Use it for a plain message. A text area is smaller and faster to load.

## Colors and parts

These names work in `colors` and `parts` of the component, and for all of them at once in a [theme](/guide/changing#one-kind-everywhere). The text itself looks like `Markdown`, also when a theme changes that.

::looks

## Options

::components
