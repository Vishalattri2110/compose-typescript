/** What the browser says then. Only the server knows the reason, and tells the overlay. */
export const SERVER_FAILED = "The server could not load this page.";

/** The server made this page, or tried to, and could not. Tells about it once the page is read. */
export const whenServerFailed = (tell: (error: Error) => void): void => {
  const read = (): void => {
    const text = document.getElementById("compose-typescript-data")?.textContent;
    if (!text || (JSON.parse(text) as { status?: number }).status !== 500) return;
    tell(new Error(SERVER_FAILED));
  };
  if (document.readyState === "loading") addEventListener("DOMContentLoaded", read);
  else read();
};
