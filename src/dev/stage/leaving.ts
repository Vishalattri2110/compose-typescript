/**
 * Pages of others, such as the one where people sign in, mostly refuse to be shown in a frame. They open in the whole tab. On the way back
 * the stage comes about again by itself.
 */
type PageWindow = Window & typeof globalThis;
interface NavigateEvent extends Event {
  readonly navigationType: "push" | "replace" | "reload" | "traverse";
  readonly destination: { readonly url: string; readonly sameDocument: boolean };
  readonly downloadRequest: string | null;
  readonly formData: FormData | null;
}

const isElsewhere = (address: string, page: PageWindow): boolean => {
  const url = URL.parse?.(address, page.location.href) ?? null;
  return url !== null && /^https?:$/.test(url.protocol) && url.origin !== page.location.origin;
};

/** @param onTarget Where the page is about to go. An address of this app may lead elsewhere, and then this is all that is known of it. */
export const watchLeaving = (page: PageWindow, outside: PageWindow, onTarget: (href: string) => void): void => {
  page.addEventListener("submit", ({ target, submitter }) => {
    const form = target as HTMLFormElement;
    if (!form.target && isElsewhere((submitter as HTMLButtonElement | null)?.formAction || form.action, page)) form.target = "_top";
  }, { capture: true });
  const { navigation } = page as unknown as { navigation?: EventTarget };
  navigation?.addEventListener("navigate", (event) => {
    const { destination, downloadRequest, formData, navigationType, cancelable } = event as NavigateEvent;
    if (destination.sameDocument || downloadRequest !== null || navigationType === "traverse") return;
    onTarget(destination.url);
    if (formData || !cancelable || !isElsewhere(destination.url, page)) return;
    event.preventDefault();
    outside.location.href = destination.url;
  });
};
