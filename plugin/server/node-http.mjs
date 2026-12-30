import { Readable } from "node:stream";

/** Between the requests of node:http and the ones of the web platform. Part of the build output, so it imports nothing but Node. */

/** A request may name a whole address, or start with "//elsewhere". Only its path counts; the site is the one that was asked. */
export const pathOf = (url) => {
  if (url.startsWith("/")) return url;
  if (!URL.canParse(url)) return "/";
  const { pathname, search } = new URL(url);
  return pathname + search;
};

/**
 * Every proxy adds whom it was asked by to X-Forwarded-For, at the end. What is in front of that was sent by the visitor, who can write
 * anything, so it takes the number of proxies to know which one to believe.
 */
export const clientAddressOf = (req, proxies = 0) => {
  const passed = String(req.headers["x-forwarded-for"] ?? "").split(",").map((one) => one.trim()).filter(Boolean);
  return (proxies > 0 ? passed.at(-proxies) : undefined) ?? req.socket?.remoteAddress ?? null;
};

/** `origin` is the public address, for servers behind a proxy. */
export const toRequest = (req, { origin, url = req.url } = {}) => {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (name.startsWith(":")) continue; // HTTP/2
    for (const one of [value].flat()) if (one !== undefined) headers.append(name, one);
  }
  const base = origin ?? `${req.socket?.encrypted ? "https" : "http"}://${req.headers.host ?? "localhost"}`;
  const closed = new AbortController();
  return {
    request: new Request(new URL(new URL(base).origin + pathOf(url)), {
      method: req.method, headers, signal: closed.signal, ...(!["GET", "HEAD"].includes(req.method) && { body: Readable.toWeb(req), duplex: "half" }),
    }),
    abort: () => closed.abort(),
  };
};

/** Calls `leave` once when the visitor is gone before everything was sent. Node tells the response about it, and Bun only the request. */
export const onLeave = (res, leave) => {
  let isTold = false;
  const tell = () => {
    if (isTold || res.writableFinished) return;
    isTold = true;
    leave();
  };
  res.once("close", tell);
  res.req?.once("aborted", tell);
};

export const sendResponse = async (response, res, abort = () => {}) => {
  res.statusCode = response.status;
  for (const [name, value] of response.headers) if (name !== "set-cookie") res.setHeader(name, value);
  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  if (!response.body) return void res.end();

  const reader = response.body.getReader();
  let isClosed = false;
  const closed = new Promise((resolve) => onLeave(res, () => {
    isClosed = true;
    abort();
    reader.cancel().catch(() => {});
    resolve();
  }));
  for (;;) {
    const { done, value } = await reader.read();
    if (done || isClosed) break;
    if (!res.write(value)) await Promise.race([closed, new Promise((resolve) => res.once("drain", resolve))]);
  }
  res.end();
};
