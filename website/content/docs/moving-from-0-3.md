---
title: From 0.3 to 1.0
description: Some names, options, and one order of arguments are different in 1.0. What changed, what the command does by itself, and what needs your hand.
---
In 1.0 the same thing has the same name everywhere. The old names are gone, so there is only one way to write something.

## One command

Commit your work first. The command changes your files, and with git you see what it did and can take it back.

```bash
npm install compose-typescript@latest
npx compose-typescript migrate --check
npx compose-typescript migrate
git diff
```

`--check` only says what would change. `git restore .` takes back everything since your last commit.

It also knows the steps before, so it works for a project from 0.1 or 0.2 too. From 0.1, read [Moving from 0.1](/docs/moving-from-0-1) as well.

It changes a call only when the name is imported from `compose-typescript`, and never a text, a comment, or something of yours with the same name. Where it cannot be sure, it changes nothing and lists the file, the line, and what to look for:

- options that are made in another place: `Dialog({ ...options })`
- a component that you hand on, or export under another name
- two arguments when neither is written right there: `Fade(isOpen, content, options)`

## What it does by itself

| In 0.3 | In 1.0 |
|---|---|
| `AnimatedVisibility(isOpen, content, options)`, also `AnimatedContent`, `Crossfade`, `ExpandableContent`, and in Compose Material `Collapse`, `Fade`, `Grow`, `Slide`, `Zoom` | `AnimatedVisibility(isOpen, options, content)`. Without options nothing changes |
| `StepContent(content, options)`, `TimelineSeparator(content, options)` | `StepContent(options, content)`, `TimelineSeparator(options, content)` |
| `createApp({ rendering: "app" })`, `"pages"` | `"browser"`, `"export"`, the words that a page uses |
| `rememberDelayedVisible(isBusy).value`, `rememberToday().value` | without `.value` |
| `closeOnBack` of dialogs, sheets, drawers, and `SearchBar` | `dismissOnBack` |
| `optionText`, `optionKey` of `BasicCombobox`, `rememberCombobox`, and `Autocomplete` of Compose UI | `optionLabel`, `optionId` |
| `Slider({ valueText: "40 %" })` and `VerticalSlider` of Compose UI | a function that gets the number: `valueText: (value) => value + " %"` |
| `AlertDialog({ pending })` | `loading` |
| `SecureTextField({ showLabel })` | `revealLabel` |
| `Accordion({ initiallyOpen })` of Compose UI | `initiallyExpanded` |
| `ChipGroup({ selection })`, `BasicToggleButtonGroup({ selection })` | `selectionMode` |
| `hint` of the menu items in Compose Material, also in `parts` | `shortcut` |
| `UploadItem({ isOffline })`, `UploadList({ isOffline })` | `offline` |
| `isInteractive`, `mostTableRows` of the charts | `interactive`, `maxTableRows` |
| `BasicBreadcrumbs({ wraps })` | `wrap` |
| `autoFocus` of `BasicMenuItem` and `BasicMenuRadioItem` | `autofocus` |
| `delay` of `basicMarquee()` and `Rules.async()` | `delayMillis` |
| `storedStateOf(key, initial, { expiresAfterMs })` | `expiresAfterMillis` |
| `Divider` of Compose UI | `HorizontalDivider`. It has no space of its own, and `Divider` had 0.5em above and below. The command lists each place, so you can add `Modifier.margin({ vertical: "0.5em" })` where it is missing |
| `barScroll`, `columnDrag`, `emit`, `findMatches`, `holdToRepeat`, `numberOfName`, `onReached`, `onScrollEnds`, `scrollerOf`, `scrollTabs`, `scrollToOpenTab`, `sortRowsBy`, `textProps`, and their types, from `compose-typescript` | from [`compose-typescript/building-blocks`](/docs/building-blocks) |
| `setFrameClock`, `createManualFrameClock`, and their types, from `compose-typescript` | from `compose-typescript/testing` |
| the types `TableSort`, `LazyItemKey` | `SortOrder`, `ItemKey` |
| the type `Orientation` of `compose-typescript/image` | `ExifOrientation` |
| the type `RepeatMode` of `compose-typescript/audio` | `PlaylistRepeat` |
| the type `PasskeyProblem` | `PasskeyErrorKind` |

## What needs your hand

The command lists these when it can tell what an object is. TypeScript shows all of them.

| In 0.3 | In 1.0 |
|---|---|
| `snackbar.visible.value`, `snackbar.current.value` of a `SnackbarHostState` | `snackbar.visible`, `snackbar.current` |
| `realtime.isConnected.value`, also of an event stream | `realtime.isConnected` |
| `isNavigating.value`, `direction.value`, `locale.value` of `LocalRouter.current` | without `.value` |
| `error.problem` of a `PasskeyError` | `error.kind` |
| `camera.takePhoto({ name })` | `fileName` |
| `notifications.show({ url })`. `PushMessage` stays as it is | `href` |
| `endReason` of an animation: `"Finished"`, `"BoundReached"`, `"Interrupted"`, `"Cancelled"` | `"finished"`, `"bound-reached"`, `"interrupted"`, `"cancelled"` |

These values are plain now, so `if (snackbar.visible)` does what it says. It was always true before. A composable that reads one still runs again when it changes.

## What TypeScript is stricter about

- `horizontalAlignment` of a `Column` or a `Card` takes `"flex-start"`, `"center"`, `"flex-end"`, and `"stretch"`. `verticalAlignment` of a `Row` also takes `"baseline"`. `"middle"` and `"left"` were never right, and are an error now. For a value that you hand on, there are the types `HorizontalAlignment` and `VerticalAlignment`. `Alignment.Start` and the others are what they were.
- `LocalRouter.current` has the type `Router`: the page, the language, and the ways to go somewhere. What the framework itself does with a router is no longer in it, such as `entries` and `sync()`.
- What `createApp()` and `createServer()` return is for the build. The types are `CreatedApp` and `ComposeServer`.
