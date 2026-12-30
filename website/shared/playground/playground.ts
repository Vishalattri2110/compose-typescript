import { mutableStateOf, publicUrl, type ColorMode } from "compose-typescript";
import type { Compiled } from "./compile/compile.ts";
import type { Problem } from "./compile/syntax.ts";
import { LONG_LINK, MAX_CODE, readCode, writeCode } from "./code-in-link.ts";
import { forgetDraft, readDraft, saveDraft } from "./draft.ts";
import type { Names } from "./editor/names.ts";
import { programFiles } from "./frame-document.ts";
import type { LogEntry } from "./messages.ts";
import type { Sandbox, SandboxEvent } from "./sandbox.ts";
import { STARTERS } from "./starters/index.ts";

export interface EditorOptions {
  place: HTMLElement;
  code: string;
  label: string;
  descriptionId: string;
  onChange: (code: string) => void;
  onRun: () => void;
}
export interface Editor {
  setCode(code: string): void;
  offer(names: Names): void;
  mark(problems: readonly Problem[]): void;
  goTo(place: { line?: number; column?: number }): void;
  dispose(): void;
}

/** `empty`: nothing has run yet. `stopped`: the frame is gone. */
export type Status = "empty" | "loading" | "running" | "stopped";
export interface LogLine extends LogEntry { id: number }

const MAX_LINES = 200;
const MAX_PROBLEMS = 20;
const NO_DOWNLOAD = "A part of the playground could not be downloaded. Check the connection, and press Run again.";
const EXAMPLE = /^[\w-]+(?:\/[\w-]+){1,2}$/;

/** What the page does, without how it looks. Everything large is only downloaded here, and only in a browser. */
export class Playground {
  readonly pane = mutableStateOf<"code" | "result">("code");
  readonly status = mutableStateOf<Status>("empty");
  readonly problems = mutableStateOf<readonly Problem[]>([]);
  readonly logs = mutableStateOf<readonly LogLine[]>([]);
  /** The program is of somebody else, and nobody pressed Run yet. */
  readonly isForeign = mutableStateOf(false);
  /** Something about the page and not about the program, such as a broken link. */
  readonly notice = mutableStateOf("");
  /** For screen readers. */
  readonly spoken = mutableStateOf("");
  /** The starter in the editor, or "" for anything else. */
  readonly starter = mutableStateOf("");

  private code = "";
  private address = "";
  /** The program of ours that is in the editor, as long as nobody changes it. */
  private ours = "";
  private editor: Editor | null = null;
  private sandbox: Sandbox | null = null;
  private mode: ColorMode = "system";
  private lineCount = 0;
  /** A newer run makes an older one that is still loading worthless. */
  private latestRun = 0;

  /** Shows the program that the address asks for, and runs it when it is one of ours. */
  async open(): Promise<void> {
    const { hash, search } = location;
    const example = new URLSearchParams(search).get("example");
    this.address = hash.startsWith("#code=") ? hash : example ? `?${example}` : "";
    const draft = readDraft(this.address);
    if (draft) return this.show(draft.code, { isForeign: draft.isForeign });

    const inLink = await readCode(hash);
    if (inLink?.code !== undefined) return this.show(inLink.code, { isForeign: true });
    const starter = STARTERS.find(({ id }) => id === example) ?? STARTERS[0];
    const code = example && starter.id !== example ? await this.loadExample(example) : starter.code;
    this.show(code ?? starter.code, { isOurs: true, starter: code === null || code === starter.code ? starter.id : "" });
    if (inLink) this.notice.value = inLink.problem;
    else if (code === null) this.notice.value = "There is no such example. This is the first one.";
    // The visitor came for a program that is not there, so nothing else starts by itself.
    if (!inLink && code !== null) await this.run({ isOurs: true });
  }

  attach(editor: Editor | null, sandbox: Sandbox | null): void {
    this.editor = editor;
    this.sandbox = sandbox;
  }
  get currentCode(): string { return this.code; }

  change(code: string): void {
    this.code = code;
    if (this.starter.value && code !== STARTERS.find(({ id }) => id === this.starter.value)?.code) this.starter.value = "";
    this.notice.value = "";
    // Ours comes with the address again, and runs by itself then.
    if (code === this.ours) forgetDraft();
    else saveDraft({ code, address: this.address, isForeign: this.isForeign.value });
  }

  async chooseStarter(id: string): Promise<void> {
    const starter = STARTERS.find((each) => each.id === id);
    if (!starter) return;
    this.address = `?${id}`;
    history.replaceState(history.state, "", `${location.pathname}?example=${id}`);
    this.show(starter.code, { isOurs: true, starter: id });
    await this.run({ isOurs: true });
  }

  /** `isOurs` starts by itself and leaves the visitor where they are. */
  async run({ isOurs = false } = {}): Promise<void> {
    const run = ++this.latestRun;
    this.sandbox?.stop();
    this.isForeign.value = false;
    this.problems.value = [];
    this.logs.value = [];
    this.editor?.mark([]);
    this.status.value = "loading";
    if (!isOurs) {
      this.pane.value = "result";
      this.change(this.code);
    }
    try {
      const [{ compile }, { default: files }, { loadFiles }] = await Promise.all([import("./compile/compile.ts"), import("virtual:playground-files"), import("./framework-files.ts")]);
      const compiled: Compiled = this.code.length > MAX_CODE ? { problems: [{ message: `The playground takes up to ${MAX_CODE} characters.` }] } : compile(this.code, files.modules);
      if (run !== this.latestRun) return;
      if (!compiled.program) {
        this.status.value = "empty";
        return this.fail(compiled.problems);
      }
      const framework = await loadFiles(files, compiled.program.modules);
      if (run === this.latestRun) this.sandbox?.run({ files: [...programFiles(compiled.program.code), ...framework], mode: this.mode });
    } catch (error) {
      if (run !== this.latestRun) return;
      console.error(error);
      this.status.value = "empty";
      this.fail([{ message: NO_DOWNLOAD }]);
    }
  }

  stop(): void {
    this.latestRun++;
    this.sandbox?.stop();
    if (this.status.value === "empty") return;
    this.status.value = "stopped";
    this.spoken.value = "Stopped.";
  }

  setMode(mode: ColorMode): void {
    this.mode = mode;
    this.sandbox?.setMode(mode);
  }
  clearLogs(): void { this.logs.value = []; }

  goTo(place: { line?: number; column?: number }): void {
    this.pane.value = "code";
    // The editor may only be shown now, and what is hidden cannot get the focus.
    requestAnimationFrame(() => this.editor?.goTo(place));
  }

  /** Puts the program into the address and copies that. */
  async share(copy: (text: string) => Promise<boolean>): Promise<void> {
    const hash = await writeCode(this.code);
    this.address = hash;
    history.replaceState(history.state, "", location.pathname + hash);
    saveDraft({ code: this.code, address: hash, isForeign: this.isForeign.value });
    const isCopied = await copy(location.href);
    const { length } = location.href;
    this.notice.value = (isCopied ? "The link is copied. It holds the whole program." : "The address of this page holds the program now. Copy it from there.") +
      (length > LONG_LINK ? ` It has ${length} characters, and some mail and chat programs cut that off.` : "");
  }

  /** What the frame says. */
  receive(event: SandboxEvent): void {
    switch (event.kind) {
      case "ready":
        this.status.value = "running";
        this.spoken.value = "The result is there.";
        return;
      case "logs": {
        const added = event.entries.map((entry) => ({ ...entry, id: this.lineCount++ }));
        this.logs.value = [...this.logs.value, ...added].slice(-MAX_LINES);
        return;
      }
      case "stopped":
        this.status.value = "stopped";
        return this.fail([event]);
      case "error":
        if (this.status.value === "loading") this.status.value = "running";
        void this.explain(event).then((problem) => this.fail([problem]));
    }
  }

  private show(code: string, { isForeign = false, isOurs = false, starter = "" } = {}): void {
    // The result of another program next to this one would be a lie.
    this.latestRun++;
    this.sandbox?.stop();
    this.status.value = "empty";
    this.problems.value = [];
    this.logs.value = [];
    this.code = code;
    this.ours = isOurs ? code : "";
    this.isForeign.value = isForeign;
    this.starter.value = starter;
    this.editor?.setCode(code);
  }

  private fail(problems: readonly Problem[]): void {
    this.problems.value = [...this.problems.value, ...problems].slice(0, MAX_PROBLEMS);
    this.editor?.mark(this.problems.value);
  }

  /** A name that nobody imported is the most frequent mistake, and we know where it is. */
  private async explain({ message, line, column }: Problem): Promise<Problem> {
    const name = /ReferenceError: (?:Can't find variable: )?([\w$]+)/.exec(message)?.[1];
    if (!name) return { message, line, column };
    const { default: { modules } } = await import("virtual:playground-files");
    const { moduleOf } = await import("./compile/imports.ts");
    const from = moduleOf(modules, name);
    return { message: from ? `${name} is not imported. Add: import { ${name} } from "${from}";` : message, line, column };
  }

  private async loadExample(name: string): Promise<string | null> {
    if (!EXAMPLE.test(name)) return null;
    const response = await fetch(publicUrl(`/playground/files/examples/${name}.txt`)).catch(() => null);
    return response?.ok ? response.text() : null;
  }
}
