# Roadmap

What I want to work on after 1.0. There are no dates, and the order changes when people need something else. The [milestones](https://github.com/ahmadnathanfirdaus/compose-typescript/milestones) hold the issues for each part, and the [board](https://github.com/users/ahmadnathanfirdaus/projects/3) shows what is being worked on. Tell me what you need in [Discussions](https://github.com/ahmadnathanfirdaus/compose-typescript/discussions).

## First

**Trying 1.0 on real devices.** Everything was tried in Chromium and in the WebKit of a test tool, but not yet on real phones, in Firefox and Safari, or by ear with screen readers. What does not work there is repaired before anything new begins. The lists are in [device-checks.md](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/docs/device-checks.md).

## After that

**Speed.** The [developer panel](https://ahmadnathanfirdaus.github.io/compose-typescript/docs/dev-panel) shows what runs too often, and there is a benchmark next to React, Vue, Solid, and Svelte. Creating many elements at once is where we are still behind. Islands, where a page downloads JavaScript only for the parts that react, were tried and are not planned: on real pages the best case saved about 40% of the code but only 12 to 15% of the time until a page reacts, because the header alone needs most of it. Smaller parts of the framework help every page instead.

**Editing tables** in the editor for texts. It shows and keeps them already.

**Icons.** A set of our own, in a package of its own. An app downloads only the icons it uses.

**Viewers.** Showing PDF files, maps, and 3D models. The provider of a map is a setting: OpenStreetMap and Google Maps come first. Each viewer is separate and optional, so the framework stays small.

**Gallery.** Projects that people made with compose-typescript. [Show yours](https://github.com/ahmadnathanfirdaus/compose-typescript/issues/14).

## Not planned

What belongs to Android or is done by the browser: `AndroidView`, window insets as an API, stylus handwriting, and `Recomposer`.

## How to help

- Try the components [on a real phone](https://github.com/ahmadnathanfirdaus/compose-typescript/issues/4) or [with a screen reader](https://github.com/ahmadnathanfirdaus/compose-typescript/issues/5). Nobody has done that yet, and no code is needed.
- Before you start on something from this page, write in its issue or open a discussion, so that we agree on how it should work. [CONTRIBUTING.md](https://github.com/ahmadnathanfirdaus/compose-typescript/blob/main/CONTRIBUTING.md) has the rest.
