import type { ColorMode } from "compose-typescript";
import { FRAME_DOCUMENT } from "./frame-document.ts";
import { readMessage, type FrameMessage, type PageMessage, type Start } from "./messages.ts";

/** How often the frame is asked whether it still works, and how long it may take to answer. */
const ASK_MS = 1000;
const PATIENCE_MS = 5000;
/** The first time it has to read the framework before it can answer. */
const PATIENCE_AT_START_MS = 20_000;
/** A program that writes to the console sends about ten a second. */
const MAX_MESSAGES_PER_SECOND = 200;

export type SandboxEvent =
  | Exclude<FrameMessage, { kind: "answer" | "stopped" }>
  /** The frame is gone. */
  | { kind: "stopped"; message: string; line?: number; column?: number };

/** The frame may only show what we put into it. Without this it could go to any page, and that page would look like the result. */
const forbidOtherPages = (): void => {
  if (document.querySelector("meta[data-playground]")) return;
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "frame-src blob:";
  policy.dataset.playground = "";
  document.head.append(policy);
};

/**
 * Runs a program where it cannot reach this page: in a frame with an origin of its own, without a connection, and without a word that
 * we would believe. Every run gets a new frame.
 */
export class Sandbox {
  private end: (() => void) | null = null;
  private port: MessagePort | null = null;

  constructor(private readonly place: HTMLElement, private readonly onEvent: (event: SandboxEvent) => void) {}

  run(start: Start): void {
    this.stop();
    forbidOtherPages();
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("allow", "");
    frame.referrerPolicy = "no-referrer";
    frame.title = "Result";
    frame.style.cssText = "width:100%;height:100%;border:0;min-height:0";
    const address = URL.createObjectURL(new Blob([FRAME_DOCUMENT], { type: "text/html" }));
    const { port1: port, port2 } = new MessageChannel();
    let loads = 0;
    let messages = 0;
    let hasAnswered = false;
    let answeredAt = performance.now();
    let askedAt = answeredAt;

    const stopWith = (message: string, place?: { line?: number; column?: number }) => {
      this.stop();
      this.onEvent({ kind: "stopped", message, ...place });
    };
    frame.onload = () => {
      URL.revokeObjectURL(address);
      if (++loads > 1) return stopWith("The program tried to leave the result, so it was stopped.");
      // An origin of its own has no name, so "*" is the only way to reach it. Nothing else has been in this frame yet.
      frame.contentWindow!.postMessage(start, "*", [port2]);
    };
    port.onmessage = ({ data }) => {
      // Closing the channel also drops what is waiting in it.
      if (++messages > MAX_MESSAGES_PER_SECOND) return stopWith("The program sent more messages than can be shown, so it was stopped.");
      const message = readMessage(data);
      if (!message) return;
      hasAnswered = true;
      answeredAt = performance.now();
      if (message.kind === "stopped") stopWith(message.message, message);
      else if (message.kind !== "answer") this.onEvent(message);
    };
    const timer = setInterval(() => {
      messages = 0;
      const now = performance.now();
      // This page was asleep or busy itself, so the frame had no chance either.
      if (now - askedAt > ASK_MS * 2) answeredAt = now;
      askedAt = now;
      if (now - answeredAt > (hasAnswered ? PATIENCE_MS : PATIENCE_AT_START_MS)) return stopWith("The program did not answer, so it was stopped. Look for a loop that never ends.");
      this.tell({ kind: "ask" });
    }, ASK_MS);

    this.port = port;
    this.end = () => {
      clearInterval(timer);
      port.close();
      frame.onload = null;
      frame.remove();
      URL.revokeObjectURL(address);
      this.port = this.end = null;
    };
    frame.src = address;
    this.place.append(frame);
  }

  setMode(mode: ColorMode): void { this.tell({ kind: "colors", mode }); }
  stop(): void { this.end?.(); }

  private tell(message: PageMessage): void { this.port?.postMessage(message); }
}
