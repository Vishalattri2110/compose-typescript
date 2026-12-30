import { Announcement, Element, Modifier, mutableStateOf, remember, rememberCoroutineScope, type ModifierChain } from "../../framework.ts";
import { rememberClipboard } from "../../device/index.ts";
import { IconButton } from "../button/icon-button.ts";
import { SvgIcon } from "../icon/svg-icon.ts";
import { paperModifier } from "../paper/paper.ts";
import { Colors, Shape } from "../theme/theme.ts";

/** Drawn for this package. */
const COPY = "M8 7V3h13v14h-4v4H4V7zm2 0h7v8h2V5h-9zM6 9v10h9V9z";
const COPIED = "M9.5 16.2L5.3 12l-1.4 1.4 5.6 5.6L20.6 7.9l-1.4-1.4z";
/** ms until the tick goes away. */
const SHOWN = 2000;

export interface CodeBlockProps {
  code: string;
  language?: string;
  highlight?: (code: string, language: string | undefined) => void;
  label?: string;
  copyLabel?: string;
  copiedLabel?: string;
  modifier?: ModifierChain;
}

/** Internal: some lines of code with a button that copies them. The code can have the focus, so the arrow keys scroll it. */
export const CodeBlock = ({ code, language, highlight, label = "Code", copyLabel = "Copy code", copiedLabel = "Copied", modifier }: CodeBlockProps): void => {
  const clipboard = rememberClipboard();
  const scope = rememberCoroutineScope();
  const copied = remember(() => mutableStateOf(false));
  const last = remember(() => ({ job: null as { cancel(): void } | null }));
  const copy = () => {
    last.job?.cancel();
    last.job = scope.launch(async (signal) => {
      copied.value = await clipboard.writeText(code);
      await new Promise((resolve) => setTimeout(resolve, SHOWN));
      if (!signal.aborted) copied.value = false;
    });
  };
  Element("div", { modifier: paperModifier({ variant: "outlined" }).css({ position: "relative", overflow: "hidden" }).overrideWith(modifier) }, () => {
    const room = Modifier.margin(0).padding(16).css({ "padding-right": copyLabel ? "56px" : "16px", overflow: "auto", "text-align": "left", "tab-size": "2", "outline-offset": "-2px" })
      .css({ "font-family": "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", "font-size": "0.875rem", "line-height": "1.6" });
    Element("pre", { modifier: room, attrs: { tabindex: 0, role: "group", "aria-label": label, dir: "ltr" } }, () => {
      const [m, attrs] = [Modifier.css({ "font-family": "inherit" }), { translate: "no", "data-language": language } as const];
      if (highlight) Element("code", { modifier: m, attrs }, () => highlight(code, language));
      else Element("code", { modifier: m, attrs, text: code });
    });
    if (copyLabel) {
      IconButton({
        contentDescription: copied.value ? copiedLabel : copyLabel, size: "small", shape: Shape.borderRadius, onClick: copy, modifier: Modifier.position("absolute", { top: 8, right: 8 }).css({ "background-color": Colors.backgroundPaper }),
      }, () => SvgIcon(copied.value ? COPIED : COPY, { fontSize: "small" }));
    }
    Announcement(copied.value ? copiedLabel : "");
  });
};
