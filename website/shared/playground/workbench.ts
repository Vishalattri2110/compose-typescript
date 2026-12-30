import {
  Announcement, Column, DisposableEffect, Element, LaunchedEffect, Modifier, Row, key, mutableStateOf, remember, rememberColorMode, rememberElementRef, visibleIn, type ModifierChain,
} from "compose-typescript";
import { rememberClipboard } from "compose-typescript/device";
import { Button, SegmentedButton, Select, SingleChoiceSegmentedButtonRow } from "compose-typescript/ui";
import { needsScript } from "../article/code-block.ts";
import { Text } from "../text.ts";
import { Corners, DocsColors, MONO, Type } from "../theme.ts";
import type { LogLevel } from "./messages.ts";
import { Playground } from "./playground.ts";
import { STARTERS } from "./starters/index.ts";

const HINT = "playground-hint";
const line = `1px solid ${DocsColors.line}`;
const OWN = "own";

/** The editor, the result, and what belongs to them. Side by side where there is room, one at a time on a phone. */
const Workbench = () => {
  const playground = remember(() => new Playground());
  const codePlace = rememberElementRef();
  const resultPlace = rememberElementRef();
  /** The large parts are on their way. */
  const editorState = remember(() => mutableStateOf<"loading" | "ready" | "failed">("loading"));

  LaunchedEffect(playground, async ({ signal }) => {
    try {
      const [{ createEditor }, { Sandbox }] = await Promise.all([import("./editor/editor.ts"), import("./sandbox.ts")]);
      if (signal.aborted) return;
      const editor = createEditor({
        place: codePlace.current!, code: playground.currentCode, label: "Program", descriptionId: HINT,
        onChange: (code) => playground.change(code), onRun: () => void playground.run(),
      });
      const sandbox = new Sandbox(resultPlace.current!, (event) => playground.receive(event));
      playground.attach(editor, sandbox);
      signal.addEventListener("abort", () => {
        sandbox.stop();
        editor.dispose();
        playground.attach(null, null);
      });
      editorState.value = "ready";
      await playground.open();
      const [names, { default: files, members }] = await Promise.all([import("virtual:playground-names"), import("virtual:playground-files")]);
      if (!signal.aborted) editor.offer({ ...names.default, modules: files.modules, members });
    } catch (error) {
      if (signal.aborted) return;
      console.error(error);
      if (editorState.value === "loading") editorState.value = "failed";
    }
  });
  DisposableEffect(playground, () => {
    const onHashChange = () => { if (location.hash.startsWith("#code=")) void playground.open(); };
    addEventListener("hashchange", onHashChange);
    return () => removeEventListener("hashchange", onHashChange);
  });
  const mode = rememberColorMode();
  DisposableEffect(mode, () => playground.setMode(mode));

  const pane = playground.pane.value;
  Column({ modifier: Modifier.fillMaxWidth().weight(1).css({ gap: "12px", "min-height": "auto" }).md((m) => m.css({ "min-height": "0" })), horizontalAlignment: "stretch" }, () => {
    Element("div", {}, () => {
      Toolbar(playground);
      Notices(playground);
    });
    Element("div", {
      modifier: Modifier.weight(1).border(1, DocsColors.line).borderRadius(Corners.frame)
        .css({ display: "grid", "grid-template-columns": "minmax(0, 1fr)", "grid-template-rows": "minmax(0, 1fr)", overflow: "clip", "min-height": "26rem" })
        .md((m) => m.css({ "grid-template-columns": "minmax(0, 1fr) minmax(0, 1fr)" })),
    }, () => {
      Element("section", { attrs: { "aria-label": "Code" }, modifier: paneLook(pane === "code").background(DocsColors.code) }, () => {
        Element("div", { ref: codePlace, modifier: needsScript.css({ flex: "1 1 0", "min-height": "0", "min-width": "0" }) });
        if (editorState.value !== "ready") Text(editorState.value === "failed" ? "The editor could not be downloaded. Reload the page to try again." : "Loading the editor. This page needs JavaScript.", { as: "p", style: Type.ui, modifier: Modifier.padding(16) });
        Text("Tab moves the text to the right. To leave the editor with the keyboard, press Escape and then Tab. Ctrl or Command with Enter runs the program.", {
          as: "p", style: Type.small, color: DocsColors.quiet, modifier: Modifier.id(HINT).padding({ horizontal: 12, vertical: 8 }).css({ "border-top": line }),
        });
      });
      Element("section", { attrs: { "aria-label": "Result" }, modifier: paneLook(pane === "result").background(DocsColors.stage).md((m) => m.css({ "border-inline-start": line })) }, () => {
        Problems(playground);
        const { value: status } = playground.status;
        if (status !== "running") Text(STATUS[status], { as: "p", style: Type.ui, color: DocsColors.quiet, modifier: Modifier.padding(16) });
        Element("div", { ref: resultPlace, modifier: Modifier.css({ flex: "1 1 0", "min-height": "0", display: "grid" }) });
        Console(playground);
      });
    });
  });
  Announcement(playground.spoken.value, playground.status.value);
};
export default Workbench;

const STATUS = {
  empty: "Press Run to see the result here.",
  loading: "Getting ready.",
  stopped: "Stopped. Press Run to start again.",
};

/** On a phone only one of the two is there, also for a screen reader. */
const paneLook = (isShown: boolean): ModifierChain => Modifier.css({ display: isShown ? "flex" : "none", "flex-direction": "column", "min-width": "0", "min-height": "0" }).md((m) => m.css({ display: "flex" }));

const Toolbar = (playground: Playground) => {
  const clipboard = rememberClipboard();
  const status = playground.status.value;
  const options = [...(playground.starter.value ? [] : [{ value: OWN, label: "Start from an example" }]), ...STARTERS.map(({ id, label }) => ({ value: id, label }))];
  Row({ wrap: true, modifier: needsScript.fillMaxWidth().css({ gap: "10px" }), verticalAlignment: "center" }, () => {
    Element("div", { modifier: Modifier.css({ flex: "1 1 12rem", "max-width": "18rem" }) }, () => {
      Select({ label: "Example", hideLabel: true, value: playground.starter.value || OWN, options, onValueChange: (id) => void playground.chooseStarter(id) });
    });
    Button({ onClick: () => void playground.run(), loading: status === "loading", loadingLabel: "Getting ready" }, () => Text("Run"));
    Button({ variant: "outlined", enabled: status === "running" || status === "loading", onClick: () => playground.stop() }, () => Text("Stop"));
    Button({ variant: "outlined", onClick: () => void playground.share((text) => clipboard.writeText(text)) }, () => Text("Copy link"));
    SingleChoiceSegmentedButtonRow({ label: "Show", modifier: visibleIn({ until: "md" }).fillMaxWidth() }, () => {
      for (const id of ["code", "result"] as const) key(id, () => {
        SegmentedButton({ selected: playground.pane.value === id, onClick: () => { playground.pane.value = id; } }, () => Text(id === "code" ? "Code" : "Result"));
      });
    });
  });
};

const note = Modifier.fillMaxWidth().margin({ top: 12 }).background(DocsColors.soft).borderRadius(Corners.small).padding({ horizontal: 16, vertical: 12 });
const Notices = (playground: Playground) => {
  if (playground.isForeign.value) {
    Element("div", { attrs: { role: "note", "data-foreign": "" }, modifier: note }, () => {
      Text("This program came with the link you opened. Anyone can write such a link, and nobody has checked it. Read it first, and press Run if you want to see it. It runs in a closed frame, without access to this page or to the internet.", { as: "p", style: Type.ui });
    });
  }
  // Always there, because screen readers only hear of changes in an element that they know.
  const { value: text } = playground.notice;
  Element("div", { attrs: { role: "status", "data-notice": "" } }, () => {
    if (text) Text(text, { as: "p", style: Type.ui, modifier: note });
  });
};

const place = (at: { line?: number }) => (at.line ? `Line ${at.line}` : "");
/** A button that looks like a part of the text and leads to the line. */
const LineLink = (playground: Playground, at: { line?: number; column?: number }) => {
  Element("button", {
    attrs: { type: "button" }, on: { click: () => playground.goTo(at) }, text: place(at),
    modifier: Modifier.color(DocsColors.link).css({ background: "none", border: "0", padding: "4px 0", font: "inherit", "text-decoration": "underline", cursor: "pointer", "flex-shrink": "0", "min-height": "24px" }),
  });
};

const Problems = (playground: Playground) => {
  const problems = playground.problems.value;
  Element("div", { attrs: { role: "alert" }, modifier: Modifier.css({ "max-height": "50%", "overflow-y": "auto", "flex-shrink": "0" }) }, () => {
    problems.forEach((problem, i) => key(i, () => {
      Row({ modifier: Modifier.padding({ horizontal: 16, vertical: 8 }).css({ gap: "12px", "border-bottom": line, "box-shadow": `inset 3px 0 ${DocsColors.bad}`, "font-size": "0.875rem" }), verticalAlignment: "baseline" }, () => {
        if (problem.line) LineLink(playground, problem);
        Text(problem.message, { modifier: Modifier.css({ "white-space": "pre-wrap", "overflow-wrap": "anywhere", "min-width": "0" }) });
      });
    }));
  });
};

const LEVEL_COLORS: Partial<Record<LogLevel, string>> = { error: DocsColors.bad, warn: DocsColors.literal, debug: DocsColors.quiet };
const Console = (playground: Playground) => {
  const lines = playground.logs.value;
  Element("section", { attrs: { "aria-label": "Console" }, modifier: Modifier.css({ "border-top": line, "max-height": "40%", display: "flex", "flex-direction": "column", "flex-shrink": "0", "min-height": "0" }).background(DocsColors.code) }, () => {
    Row({ modifier: Modifier.fillMaxWidth().padding({ left: 16, right: 4 }).heightIn({ min: 44 }).css({ "justify-content": "space-between", "flex-shrink": "0" }), verticalAlignment: "center" }, () => {
      Text(lines.length ? `Console, ${lines.length} ${lines.length === 1 ? "line" : "lines"}` : "Console", { style: Type.small, color: DocsColors.quiet });
      if (lines.length) Button({ variant: "text", size: "small", onClick: () => playground.clearLogs() }, () => Text("Clear"));
    });
    Element("div", { attrs: { role: "log", "aria-label": "Lines of the console", tabindex: lines.length ? 0 : undefined }, modifier: Modifier.css({ "overflow-y": "auto", "font-family": MONO, "font-size": "0.8125rem", "line-height": "1.5" }) }, () => {
      for (const entry of lines) key(entry.id, () => {
        Row({ modifier: Modifier.fillMaxWidth().padding({ horizontal: 16, vertical: 3 }).css({ gap: "12px", "border-top": line }), verticalAlignment: "baseline" }, () => {
          Text(entry.text, { color: LEVEL_COLORS[entry.level], modifier: Modifier.weight(1).attr("data-level", entry.level).css({ "white-space": "pre-wrap", "overflow-wrap": "anywhere", "min-width": "0" }) });
          if (entry.line) LineLink(playground, entry);
        });
      });
    });
  });
};
