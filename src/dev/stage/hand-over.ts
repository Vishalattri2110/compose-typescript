/**
 * What goes along when the page has to load again to get a frame of its own. Where it is scrolled to, and what rememberSaveable keeps, the
 * framework brings back itself, as after every reload. This is about what is in the fields.
 */
interface KeptField {
  /** Which one it is, as far as that can be told from outside. */
  id: string;
  value: string;
  isChecked: boolean;
}
interface HandOver {
  href: string;
  takesFocus: boolean;
  focused: string | null;
  fields: KeptField[];
}
type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const KEY = "compose-typescript:hand-over";
/** Pages may fetch something first, and only then show their fields. */
const PATIENCE_MS = 5000;
const isInput = (field: Field): field is HTMLInputElement => field.localName === "input";
const isTicked = (field: Field): field is HTMLInputElement => /^(checkbox|radio)$/.test(field.type);
/** Never written down, not even for a moment. */
const isSecret = (field: Field): boolean => /^(password|hidden|file)$/.test(field.type) || /\b(cc-|one-time-code|password)/.test(field.autocomplete);

const fieldsOf = (page: Document): Map<string, Field> => {
  const seen = new Map<string, number>();
  return new Map([...page.querySelectorAll<Field>("input, textarea, select")].map((field) => {
    const kind = [field.localName, field.type, field.name || field.id || field.getAttribute("aria-label") || "", isTicked(field) ? field.value : ""].join(":");
    const at = (seen.get(kind) ?? 0) + 1;
    seen.set(kind, at);
    return [`${kind}#${at}`, field];
  }));
};

/** What a reload would take away for good, in words, or null. */
export const whatWouldBeLost = (page: Document): string | null => {
  let popover: Element | null = null;
  try {
    popover = page.querySelector(":popover-open");
  } catch {
    // An older browser, which has none.
  }
  if (page.querySelector("dialog[open]")) return "The dialog that is open would close.";
  if (popover) return "What is open on the page would close.";
  const fields = [...fieldsOf(page).values()].filter(isInput);
  if (fields.some(({ type, files }) => type === "file" && files?.length)) return "The file that was chosen would be gone.";
  if (fields.some(({ type, value }) => type === "password" && value)) return "The password that was typed would be gone.";
  return null;
};

export const handOver = (page: Document, { takesFocus }: { takesFocus: boolean }): void => {
  const all = [...fieldsOf(page)].filter(([, field]) => !isSecret(field));
  const over: HandOver = {
    href: page.location.href, takesFocus, focused: all.find(([, field]) => field === page.activeElement)?.[0] ?? null,
    fields: all.map(([id, field]) => ({ id, value: field.value, isChecked: isTicked(field) && field.checked })),
  };
  try {
    sessionStorage.setItem(KEY, JSON.stringify(over));
  } catch {
    // Then the fields start again.
  }
};

/** As if somebody had typed it, so the app takes it over as well. */
const fill = (field: Field, { value, isChecked }: KeptField): void => {
  if (isTicked(field)) {
    if (field.checked !== isChecked) field.click();
    return;
  }
  if (field.value === value) return;
  field.value = value;
  for (const type of ["input", "change"]) field.dispatchEvent(new Event(type, { bubbles: true }));
};

/**
 * @param isReady Whether the app has taken over the page. Before that it would not notice.
 * @param onFocused Gets the field that had the focus.
 */
export const takeOver = (page: Document, isReady: () => boolean, onFocused: (field: HTMLElement) => void): Pick<HandOver, "takesFocus"> | null => {
  let over: HandOver | null = null;
  try {
    over = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as HandOver | null;
    sessionStorage.removeItem(KEY);
  } catch {
    // Blocked, or changed by hand.
  }
  if (!over || over.href !== page.location.href) return null;
  const waiting = new Map(over.fields.map((field) => [field.id, field]));
  const { focused, takesFocus } = over;
  const until = Date.now() + PATIENCE_MS;
  let isTouched = false;
  const stop = new AbortController();
  // Whoever types already knows better.
  page.addEventListener("beforeinput", ({ isTrusted }) => { isTouched ||= isTrusted; }, { capture: true, signal: stop.signal });
  const look = (): void => {
    if (isReady()) {
      for (const [id, field] of fieldsOf(page)) {
        const kept = waiting.get(id);
        if (!kept) continue;
        waiting.delete(id);
        fill(field, kept);
        if (id !== focused) continue;
        onFocused(field);
        if (!takesFocus) field.focus({ preventScroll: true });
      }
    }
    if (waiting.size && !isTouched && Date.now() < until) setTimeout(look, 100);
    else stop.abort();
  };
  look();
  return { takesFocus };
};
