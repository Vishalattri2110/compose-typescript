---
title: Editor
description: A field for texts with headings, lists, links, and pictures, and a way to show them without the code of the editor.
components: BasicEditor, BasicEditorContent, BasicToolbar
---
```bash
npm install prosemirror-commands prosemirror-history prosemirror-inputrules prosemirror-keymap prosemirror-model prosemirror-schema-list prosemirror-state prosemirror-transform prosemirror-view
```

The editor is in `compose-typescript/editor`. Its engine is ProseMirror, which only projects with an editor install. A project that only shows saved texts does not need it. Your code never sees it: the text, the state, and the look are ours.

> With a look, there is an `Editor` in [Compose UI](ui:/components/editor) and in [Compose Material](material:/components/editor). Most apps want one of those.

::example editor/own

`BasicEditor` is the text without a look. `rememberEditorState()` holds what was written, and tells a toolbar what is on.

## The state

Other fields take a `value` and give a new one. The editor can do that too, see [In a form](/docs/editor#in-a-form). Besides that it has a state of its own, because a toolbar needs more than the text: which marks are on, what can be undone, and where the cursor is.

| Name | What it is |
|---|---|
| `document` | The text as plain data |
| `isEmpty`, `length` | Whether there is anything, and how many letters |
| `isActive("bold")` | Whether the button is pressed |
| `canRun("undo")` | Whether it would do anything |
| `run("bulletList")` | Does it. The same again takes it away |
| `replace(document)` | Another text, as one step that can be undone |
| `open(document)` | Another text, with nothing to undo |
| `setLink("https://example.com")` | Links what is selected |

Each of them is read by itself. While somebody types, a button that reads `isActive("bold")` does not run.

The state lives longer than the editor on the page. When the editor goes away and comes back, the text and the steps to undo are still there. `rememberEditorState({ saveable: true })` keeps the text through a reload as well. In a ViewModel, use `new EditorState()`, and call `dispose()` in `onCleared()`.

## Save it and show it

::example editor/shown

`writeDocument(state.document)` gives JSON for a database. `readDocument()` reads it, and `BasicEditorContent` shows it. A page that only shows a text downloads nothing of the engine, and the text is in its HTML.

```ts src/pages/article.ts
import type { PageProps } from "compose-typescript";
import { readDocument } from "compose-typescript/editor";
import { EditorContent } from "compose-typescript/ui/editor";

export const load = async () => {
  const saved = await fetch("https://example.com/articles/7.json");
  return { body: readDocument(await saved.text()).document };
};

const ArticlePage = ({ data }: PageProps<typeof load>) => EditorContent(data.body, { headingLevel: 2 });
export default ArticlePage;
```

The elements are those of [Markdown](/docs/markdown), so `components`, `highlight`, and `schemes` work here too.

`readDocument()` never fails and never trusts what it gets. `problems` says what was wrong. After `"length"`, `"nodes"`, and `"unreadable"` something is missing, so do not save over the old text then.

| Limit | Default |
|---|---|
| `maxLength` | 2,000,000 letters |
| `maxDepth` | 50 quotes and lists inside of each other |
| `maxNodes` | 200,000 blocks, items, and parts of a line |

## Markdown, text, and HTML

| From | To a document | Back |
|---|---|---|
| Markdown | `documentFromMarkdown(text)` | `documentToMarkdown(document)` |
| Plain text | `documentFromText(text)` | `documentToText(document)` |
| HTML | `documentFromHtml(html)` | not there: show the document instead |

Every letter survives the way to Markdown and back. This does not, because Markdown has no sign for it:

- underlining, and the size of pictures
- empty paragraphs, tasks without a text, and spaces at both ends of a line
- new lines in headings and in tables

A mail address without a link becomes one. A picture in the middle of a line of Markdown becomes a block of its own.

`documentFromHtml()` needs the parser of a browser. On a server, give it the `body` of a document from a parser of your choice.

## In a form

The value of the field is the JSON as a text, and `""` when nothing was written. So `Rules.required()` works, and the server gets it like any other field.

```ts
const Comment = () => {
  const form = rememberFormState({
    initial: { body: "" },
    rules: { body: [Rules.required("Write something."), EditorRules.length({ max: 2000 }, "This is too long.")] },
    onSubmit: async (values) => { await api.save(values); },
  });
  Form({ state: form, label: "Comment" }, () => {
    Editor({ label: "Comment", ...form.field("body"), maxLength: 2000 });
    Button({ type: "submit" }, () => Text("Send"));
  });
};
```

- `maxLength` counts letters, not JSON. A text that is too long is not cut off. The counter and the field say so, and `EditorRules.length()` keeps the form from being sent.
- The editor follows its `value`, but an app cannot refuse a letter by keeping the old value. Use `readOnly` or `maxLength` for that.
- When the app changes the value while somebody writes, that is one step they can undo. In the middle of a word of an input method it waits until the word is done.
- Without JavaScript, people get a plain field with the text in Markdown. On the server, `documentFromField(values.body)` reads both. A browser that does run scripts sends the text it was given if the engine never arrives.

## Pictures

People can add pictures when you give the editor a queue from [createUploadManager()](/docs/files). It waits for a lost connection and tries again.

```ts
const uploads = createUploadManager<{ url: string }>({
  upload: (file, { signal, onProgress }) => {
    const body = new FormData();
    body.append("picture", file);
    return http.post("/pictures", body, { signal, onUploadProgress: onProgress, timeoutMillis: Infinity });
  },
});

const Article = (text: EditorState) => Editor({
  state: text, label: "Article",
  pictures: {
    uploads, address: ({ url }) => url, maxBytes: 20 * 1024 * 1024,
    prepare: (file, options) => processImage(file, { ...options, resize: { maxWidth: 1600 } }),
  },
});
```

A picture shows at once, with its progress. It is part of `document` when it has arrived, and until then `isUploading` is true. When it fails, it says so and offers to try again. A picture that nobody has described has a button that asks for it.

## What can be in a text

`features` switches off what you do not want. It then has no button and no key, and pasting does not bring it in either: a heading becomes a paragraph, a picture a link.

```ts
const Short = (text: EditorState) => Editor({ state: text, label: "Bio", features: { heading: false, codeBlock: false, picture: false } });
```

There are `bold`, `italic`, `underline`, `strike`, `code`, `link`, `heading`, `quote`, `bulletList`, `numberedList`, `taskList`, `codeBlock`, `divider`, `picture`, and `table`. `heading: [2, 3]` allows two levels.

## Typing and keys

Signs of Markdown become what they stand for, and Backspace directly after that takes it back. `shortcuts: false` switches them off.

| Type | For |
|---|---|
| `# ` to `###### ` | a heading |
| `- `, `1. `, `[ ] ` | a list |
| `> ` | a quote |
| three backticks and Enter | code |
| `---` | a line |
| `**bold**`, `*italic*`, `~~old~~`, and backticks around code | that mark |

| Key | What it does |
|---|---|
| Ctrl or ⌘ with B, I, U, E, K | Bold, italic, underlined, code, link |
| Ctrl+Shift or ⇧⌘ with S, B, 7, 8, 9 | Struck through, quote, numbers, bullets, tasks |
| Ctrl+Alt or ⌥⌘ with 0 to 6 | Paragraph and headings |
| Ctrl+Enter or ⌘Enter | Ticks a task, or leaves a block of code |
| Tab, Shift+Tab | In a list, one level deeper or back. Everywhere else they leave the text |
| Escape, then Tab | Leaves the text from anywhere |

Tab holds nobody: an item can go only one level below the one before it, and the next Tab leaves. The toolbar is one stop for Tab, and the arrow keys move in it. Screen readers hear what a key has changed.

## Texts from strangers

What people paste, drop, or load is read into the format of the document, and nothing else gets through. There is no HTML in a document, so there is nowhere for a script, a style, or a class to be.

- Links may begin with http, https, mailto, and tel. `schemes` changes the list.
- Pictures from other websites become links. Otherwise their server would see everybody who reads the text. `remotePictures: true` keeps them.
- Pasted text from Word, Google Docs, websites, spreadsheets, and code editors keeps its headings, marks, and lists.

Check on the server as well. `readDocument()` is made for that, and works the same there.

## An Editor for a design system of your own

Put your toolbar and your dialogs around `BasicEditor`. These bring everything but the look:

| Name | For |
|---|---|
| `rememberEditorText(props)` | The state, also when an app gives a `value` |
| `rememberEditorWords(labels)` | All words, those of the app before those in English |
| `rememberEditorLinkForm(state)` | The dialog for a link, which opens when a button or a key asks for it |
| `rememberEditorPictureForm(state)` | The dialog that asks what is in a picture |
| `LocalEditor`, `editorToolbarItems()`, `editorKeysOf()` | What the buttons need to know |

`modifiers` gives every kind of element a look, such as `heading: (level) => ...`. For texts that are only shown, `rememberEditorContent(document)` makes what your `Markdown` takes.

## What it costs

| | gzip |
|---|---|
| The engine, downloaded when an editor is shown | 84 kB |
| A page with `BasicEditor`, before that | 12 kB more |
| A page that shows a saved text, compared with one that shows Markdown | 3 kB more |
| Every other page | nothing |

Until the engine is there, the text can be read, and nothing moves when it arrives. `preloadEditor()` starts the download earlier, such as when somebody points at "Edit".

On a Mac, a text of 200 pages opened in 0.2 seconds, and a letter took about 3 ms.

## What it cannot do

- Nobody can write in a table. A table in a saved text is shown and kept. A pasted one becomes lines with `|` between the cells.
- There is no writing together at the same time, and there are no comments, no tracked changes, no menu for "/", and no names of people. The format has room for them: an older editor keeps the words of what it does not know.
- Code has no colors while it is written.
- HTML with tens of thousands of open tags can keep the browser busy for seconds when it is pasted. That is the parser of the browser, before we see any of it.

It ran in the engines of Chrome and Safari on a Mac. Japanese, Korean, and corrected words were tried in Chromium with simulated input. Nobody has tried it on a real phone, with a real keyboard for Chinese or Japanese, in Firefox, or with a screen reader yet.

## Options

::components
