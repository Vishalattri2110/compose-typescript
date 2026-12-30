/** What the panel remembers. Its place is for good, whether it is open, what it changed on the page, and the size of the page only for this tab. */
export type Dock = "right" | "bottom" | "left";
export type Corner = "bottom-left" | "bottom-right" | "top-left" | "top-right";
export interface PageChanges {
  /** Size of the text in percent. */
  text?: number;
  isRightToLeft?: boolean;
  /** Chosen values of themes, such as { "ui:density": "compact" }. */
  choices?: Record<string, string>;
}
/** The size of the page in its frame. */
export interface StageSettings {
  /** null: as large as there is room. */
  width: number | null;
  height: number | null;
  zoom: "fit" | number;
  /** A phone, a tablet, and a desktop next to each other. */
  isSideBySide: boolean;
}
export interface Saved {
  dock: Dock;
  width: number;
  height: number;
  tab: string;
  /** Which composables the tree shows. */
  shows: "own" | "called" | "all";
  isFlashing: boolean;
  /** Where the button is. */
  corner: Corner;
  /** The start of the dev server for which the button is hidden. */
  hiddenFor: string | null;
  isOpen: boolean;
  page: PageChanges;
  /** Chosen: the panel lies over the page, and the page has no frame. */
  isOver: boolean;
  /** The page is in a frame next to the panel while that is open. src/dev/stage/boot.ts reads it as well. */
  isBeside: boolean;
  /** Why it is not, although nobody chose that. */
  whyOver: string | null;
  /** The path of a page that turned out not to work in a frame. It is not tried again there. */
  refusedAt: string | null;
  stage: StageSettings;
  /** The names of composables go into the Performance panel of the browser. */
  isMarking: boolean;
}

export const KEY = "compose-typescript:panel";
const DEFAULTS: Saved = {
  dock: "right", width: 440, height: 360, tab: "tree", shows: "own", isFlashing: true, isOpen: false, page: {},
  corner: "bottom-left", hiddenFor: null,
  isOver: false, isBeside: false, whyOver: null, refusedAt: null, stage: { width: null, height: null, zoom: "fit", isSideBySide: false }, isMarking: false,
};
const OF_THIS_TAB = ["isOpen", "page", "isBeside", "whyOver", "refusedAt", "stage", "isMarking"] as const;

const read = (storage: () => Storage): Partial<Saved> => {
  try {
    return JSON.parse(storage().getItem(KEY) ?? "{}") as Partial<Saved>;
  } catch {
    return {}; // blocked by the browser, or changed by hand
  }
};
const write = (storage: () => Storage, value: object): void => {
  try {
    storage().setItem(KEY, JSON.stringify(value));
  } catch {
    // Then it is forgotten with the next reload.
  }
};

export const readSaved = (): Saved => ({ ...DEFAULTS, ...read(() => localStorage), ...read(() => sessionStorage) });

export const save = (changes: Partial<Saved>): void => {
  const all = { ...readSaved(), ...changes };
  const ofTab = Object.fromEntries(OF_THIS_TAB.map((name) => [name, all[name]]));
  if (OF_THIS_TAB.some((name) => name in changes)) write(() => sessionStorage, ofTab);
  if (Object.keys(changes).some((name) => !(OF_THIS_TAB as readonly string[]).includes(name))) {
    write(() => localStorage, Object.fromEntries(Object.entries(all).filter(([name]) => !(name in ofTab))));
  }
};
