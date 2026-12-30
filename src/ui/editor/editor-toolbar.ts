import { Box, DisposableEffect, Element, Icon, key, Modifier, mutableStateOf, remember, type Content, type WithModifier } from "../../framework.ts";
import { BasicToolbar, DEFAULT_EDITOR_TOOLBAR, editorKeysOf, isEditorCommandOffered, LocalEditor, editorToolbarItems, type EditorCommand, type EditorToolbarItem } from "../../editor/index.ts";
import { Button, IconButton } from "../button/button.ts";
import { IconToggleButton } from "../button/toggle-button.ts";
import { lookFor } from "../look/customize.ts";
import { DropdownMenu } from "../overlay/dropdown-menu.ts";
import { DropdownMenuGroup, DropdownMenuRadioItem } from "../overlay/menu-items.ts";
import { Tooltip } from "../overlay/tooltip.ts";
import { Text } from "../text/text.ts";
import { Colors, Spacing } from "../theme/theme.ts";
import { EditorIcon } from "./icons.ts";

/** Without a state of their own, these only do something. */
const ACTIONS = new Set<EditorCommand>(["undo", "redo", "indent", "outdent", "clear", "divider", "picture", "paragraph"]);
/** Switched off, but still there for the arrow keys: a button that vanished from under the focus would take it along. */
const waiting = Modifier.attr("aria-disabled", "true").css({ opacity: "0.4", cursor: "default" });

export interface EditorButtonProps extends WithModifier {
  /** Takes the place of the icon. */
  icon?: Content;
}
/** One button of a toolbar, for a command of the editor: `EditorButton("bold")`. Only this button runs again when its state changes. */
export const EditorButton = (command: EditorCommand, p: EditorButtonProps = {}): void => {
  const { state, words, isEditable, pickPictures } = LocalEditor.current;
  const canRun = isEditable && state.canRun(command);
  const isOn = state.isActive(command);
  const keys = remember(() => mutableStateOf(""));
  DisposableEffect(command, () => { keys.value = editorKeysOf(command) ?? ""; });
  const run = () => {
    if (!canRun) return;
    if (command === "picture" && !isOn) pickPictures?.();
    else state.run(command);
  };
  const shared = {
    contentDescription: words[command], size: "small", colors: { content: Colors.onSurface },
    modifier: Modifier.css({ "flex-shrink": "0" }).then(canRun ? undefined : waiting).overrideWith(lookFor("editor", {}).parts?.button).overrideWith(p.modifier),
  } as const;
  const icon = p.icon ?? (() => EditorIcon(command));
  Tooltip({ text: keys.value ? `${words[command]} (${keys.value})` : words[command] }, () => {
    if (ACTIONS.has(command)) IconButton({ ...shared, onClick: run }, icon);
    else IconToggleButton({ ...shared, checked: isOn, onCheckedChange: run }, icon);
  });
};

const STYLES: readonly EditorCommand[] = ["paragraph", "heading1", "heading2", "heading3", "heading4", "heading5", "heading6"];
/** A menu for paragraphs and headings, which says what the line with the cursor is. */
export const EditorBlockType = (p: WithModifier = {}): void => {
  const { state, words, features, isEditable } = LocalEditor.current;
  const isOpen = remember(() => mutableStateOf(false));
  const styles = STYLES.filter((command) => isEditorCommandOffered(command, features));
  const now = styles.find((command) => state.isActive(command));
  const canRun = isEditable && state.isReady;
  Box({ modifier: Modifier.position("relative").css({ "flex-shrink": "0" }) }, () => {
    Button({
      variant: "text", size: "small", colors: { content: Colors.onSurface }, onClick: () => { if (canRun) isOpen.value = true; },
      trailingIcon: () => Icon("M6 9l6 6 6-6", { size: 16 }), modifier: Modifier.attrs({ "aria-haspopup": "menu", "aria-label": `${words.blockType}: ${now ? words[now] : "–"}` }).css({ "min-width": "8.5em", "justify-content": "space-between" }).padding({ horizontal: 10 }).then(canRun ? undefined : waiting).overrideWith(p.modifier),
    }, () => Text(now ? words[now] : words.blockType, { maxLines: 1 }));
    DropdownMenu({ expanded: isOpen.value, onDismissRequest: () => { isOpen.value = false; }, label: words.blockType }, () => {
      DropdownMenuGroup({ label: words.blockType, hideLabel: true }, () => styles.forEach((command) => key(command, () => DropdownMenuRadioItem({
        selected: command === now, shortcut: editorKeysOf(command), onClick: () => {
          isOpen.value = false;
          state.run(command);
          state.focus();
        },
      }, () => Text(words[command])))));
    });
  });
};

export interface EditorToolbarProps extends WithModifier {
  /** Which buttons there are, in this order. "|" is a line, and "blockType" the menu for paragraphs and headings. What `features` switches off is left out. */
  items?: readonly EditorToolbarItem[];
}
const Separator = (): void => Element("span", { modifier: Modifier.css({ width: "1px", "align-self": "stretch", "flex-shrink": "0", margin: `4px ${Spacing.extraSmall}` }).background(Colors.outline), attrs: { "aria-hidden": "true" } });

/**
 * The bar above the text. Without content it has the usual buttons. With content, put in what you like:
 *
 *   Editor({ state, label: "Text", toolbar: () => EditorToolbar({}, () => { EditorButton("bold"); EditorButton("link"); MyButton(state); }) });
 */
export const EditorToolbar = (p: EditorToolbarProps = {}, content?: Content): void => {
  const context = LocalEditor.current;
  const { colors = {}, parts = {} } = lookFor("editor", {});
  const bar = Modifier.css({ display: "flex", "align-items": "center", gap: "2px", "overflow-x": "auto", "overscroll-behavior-x": "contain" }).sm((m) => m.css({ "flex-wrap": "wrap", "overflow-x": "visible" }))
    .padding(Spacing.extraSmall).background(colors.toolbar ?? Colors.surfaceContainer).css({ "border-bottom": `1px solid ${Colors.outline}`, "border-radius": "inherit", "border-end-start-radius": "0", "border-end-end-radius": "0" })
    // It stays in view while a long text goes by, below a bar of the page that does the same.
    .position("sticky").css({ top: "var(--k-top-bar-height,0px)", "z-index": "1" }).attrs({ "data-k-editor-bar": "", "data-k-needs-script": "" });
  BasicToolbar({ label: context.words.toolbar, modifier: bar.overrideWith(parts.toolbar).overrideWith(p.modifier) }, content ?? (() => {
    editorToolbarItems(p.items ?? DEFAULT_EDITOR_TOOLBAR, context).forEach((item, i) => key(item === "|" ? `line-${i}` : item, () => {
      if (item === "|") Separator();
      else if (item === "blockType") EditorBlockType();
      else EditorButton(item);
    }));
  }));
};
