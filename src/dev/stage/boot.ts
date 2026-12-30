/**
 * The first script of every page of the dev server, and a classic one, so it runs before anything else does. In the frame of the stage
 * it hands the page over to the stage. In a tab whose panel is open next to the page, it makes the stage out of this document: the
 * address, the history, and a reload then stay those of the page. Otherwise it does nothing.
 *
 * No import and no export at the start of a line here: a classic script cannot have them. Vite must not add any either, which it does
 * for the address of an import() that it cannot read.
 */
(() => {
  const mark = Symbol.for("compose-typescript:stage");
  type Stage = { enter(page: Window): void };
  const own = window as unknown as Record<symbol, Stage | boolean | undefined>;
  // The panel only thinks of a frame where this script was.
  own[mark] = true;

  if (window !== window.parent) {
    try {
      const outside = (window.parent as unknown as typeof own)[mark];
      if (typeof outside === "object") outside.enter(window);
    } catch {
      // A page of another origin shows this one. That is none of our business.
    }
    return;
  }
  const isWanted = (): boolean => {
    try {
      const { isOpen, isBeside } = JSON.parse(sessionStorage.getItem("compose-typescript:panel") ?? "{}") as Record<string, unknown>;
      return isOpen === true && isBeside === true;
    } catch {
      return false;
    }
  };
  if (!isWanted()) return;

  // Everything that follows becomes the text of one hidden element, so nothing of the page runs or loads here. window.stop() would do it
  // too, but Chrome never draws a document that was stopped before its body.
  document.write("<body><plaintext hidden>");
  const rest = document.querySelector("plaintext");
  document.addEventListener("DOMContentLoaded", () => rest?.remove());
  void import("./stage.ts");
})();
