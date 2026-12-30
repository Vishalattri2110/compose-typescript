import { el } from "../panel/elements.ts";

/** The address of this page in the local network, with a QR code of it as one path. See plugin/dev-panel.js. */
interface NetworkAddress {
  address: string;
  /** Width of the code in squares, with its quiet zone. */
  side: number;
  path: string;
}

const ask = async (page: string): Promise<NetworkAddress[]> => {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}__compose-typescript/inspect`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ network: page }),
    });
    return ((await response.json()) as { network?: NetworkAddress[] }).network ?? [];
  } catch {
    return [];
  }
};

/** Dark on white in both color modes: many scanners cannot read it the other way round. */
const code = ({ address, side, path }: NetworkAddress): SVGSVGElement => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [name, value] of Object.entries({ viewBox: `0 0 ${side} ${side}`, class: "code", role: "img", "aria-label": `QR code of ${address}`, "shape-rendering": "crispEdges" })) svg.setAttribute(name, value);
  svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "path")).setAttribute("d", path);
  return svg;
};

/** What a frame cannot show, and the way to a device that can. */
export const createPhoneView = () => {
  const place = el("div", { class: "codes", "aria-live": "polite" });
  const element = el("div", { class: "phone" },
    el("p", {}, "The frame has the size of a device and nothing else of it. The browser engine, the keyboard on the screen, and the safe areas are those of this browser."),
    place);
  /** Counts the questions, because the page may have changed before the answer comes. */
  let asked = 0;
  const update = async (href: string): Promise<void> => {
    const { pathname, search, hash } = new URL(href);
    const now = ++asked;
    const found = await ask(pathname + search + hash);
    if (now !== asked) return;
    place.replaceChildren(...(found.length
      ? [el("p", {}, "Open this page on a phone or tablet in the same network:"), ...found.map((each) => el("figure", {}, code(each), el("figcaption", {}, each.address)))]
      : [el("p", {}, "For a real phone, start the dev server with ", el("code", {}, "--host"), ". Its address in your network is then here as a QR code. Everybody in that network can open the page.")]));
  };
  return { element, update };
};
