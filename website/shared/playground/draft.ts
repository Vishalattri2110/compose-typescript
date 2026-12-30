/** What somebody wrote, kept in this tab until it is closed, so a reload loses nothing. */
const KEY = "compose-typescript-playground";

export interface Draft {
  code: string;
  /** The part of the address that the page was opened with. Another link is another program. */
  address: string;
  /** It came with a link and has not been run here yet. */
  isForeign: boolean;
}

export const saveDraft = (draft: Draft): void => {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // The browser keeps nothing for this site. The program is still in the editor.
  }
};

export const forgetDraft = (): void => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // There is none then.
  }
};

export const readDraft = (address: string): Draft | null => {
  try {
    const draft = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<Draft> | null;
    return draft && typeof draft.code === "string" && draft.address === address ? { code: draft.code, address, isForeign: draft.isForeign !== false } : null;
  } catch {
    return null;
  }
};
