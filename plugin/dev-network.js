import { AsyncLocalStorage } from "node:async_hooks";
import { readdir } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { innermost, isFrameworkFile, nodePlace, packageOf, readFrames } from "./error-place.js";
import { readReport } from "./page-report.js";
import { serverFileOf } from "./server-file.js";
import { clientAddressOf } from "./server/node-http.mjs";

/** The tab "Network" of the developer panel asks here what happened on the server. */
const ENDPOINT = "/__compose-typescript/network";
/** Tells the page that there is something to ask for. What it is goes only to who asks. */
const NEWS = "compose-typescript:network";
const TOOLS_FILE = fileURLToPath(new URL("../src/dev/network/on-server.ts", import.meta.url)).replaceAll("\\", "/");
const LOADS_FILE = fileURLToPath(new URL("../src/app/load-observer.ts", import.meta.url)).replaceAll("\\", "/");

const MAX_REQUESTS = 100;
const MAX_FETCHES = 50;
/** An answer that is longer is not read a second time. */
const MAX_ANSWER = 64_000;
let starts = 0;

/** The request that is being answered, for everything that happens because of it. */
const answering = new AsyncLocalStorage();

/** HTTP/2, which Vite speaks with a certificate, has another name for it. */
const hostOf = (headers) => headers.host ?? headers[":authority"] ?? "";
const originOf = (address) => (URL.canParse(address) ? new URL(address) : null);
/**
 * Only a page of this server. The browser says where a request comes from, and no page can change that. Vite lets every page of this
 * computer in, whatever its port is, and that may be somebody else's.
 */
const isOwnPage = ({ headers }) => {
  const from = headers["sec-fetch-site"];
  if (from) return from === "same-origin";
  return headers.origin === undefined || originOf(headers.origin)?.host === hostOf(headers);
};
const isThisComputer = (address) => /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/.test(address ?? "");

// --- What load(), actions, and src/api fetch
const readJson = async (response) => {
  const reader = response.body.getReader();
  const [decoder, parts] = [new TextDecoder(), []];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { text: parts.join("") + decoder.decode(), size };
    size += value.byteLength;
    if (size > MAX_ANSWER) {
      reader.cancel().catch(() => {});
      return { text: null, size: null };
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
};
const noteAnswer = async (asked, response) => {
  if (!response.body || !/\bjson\b/i.test(response.headers.get("content-type") ?? "") || Number(response.headers.get("content-length") ?? 0) > MAX_ANSWER) return;
  // Taken at once, before whoever asked reads the body.
  const copy = response.clone();
  const { text, size } = await readJson(copy);
  Object.assign(asked, { text, size, to: performance.now() });
};
let original = null;
let users = 0;
const watchedFetch = function fetch(input, init) {
  const record = answering.getStore();
  // What a module started and never ended does not belong to the request that happened to load it.
  if (!record || record.ms !== null || record.fetches.length >= MAX_FETCHES) return original(input, init);
  const given = input instanceof Request ? input : null;
  const body = init?.body;
  const asked = {
    method: (init?.method ?? given?.method ?? "GET").toUpperCase(), url: given?.url ?? String(input), from: performance.now(), to: null, ms: null, status: null, error: null,
    headers: [...new Headers(init?.headers ?? given?.headers)], body: typeof body === "string" ? body : body instanceof URLSearchParams ? String(body) : null, text: null, size: null, trace: new Error(),
  };
  record.fetches.push(asked);
  return original(input, init).then((response) => {
    asked.ms = performance.now() - asked.from;
    asked.status = response.status;
    asked.to = performance.now();
    try {
      noteAnswer(asked, response).catch(() => {});
    } catch {
      // It cannot be copied, so there is less to show.
    }
    return response;
  }, (error) => {
    asked.to = performance.now();
    asked.ms = asked.to - asked.from;
    asked.error = error?.cause?.message ?? error?.message ?? String(error);
    throw error;
  });
};
const startWatching = () => {
  if (users++ || original) return;
  original = globalThis.fetch;
  globalThis.fetch = watchedFetch;
};
const stopWatching = () => {
  // When something else has put its own in front of it, it has to stay, and only passes on.
  if (--users || globalThis.fetch !== watchedFetch) return;
  globalThis.fetch = original;
  original = null;
};
const parsed = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const networks = new WeakMap();
/** Undefined while the developer panel is turned off. */
export const networkOf = (server) => networks.get(server);

/** Notes what the dev server does for a page, and pretends what the panel asks for. */
export const createDevNetwork = (server) => {
  const { root, base } = server.config;
  /** Another one when Vite starts itself again, because then everything counts from the beginning. */
  const start = `${Date.now().toString(36)}-${++starts}`;
  let requests = [];
  let next = 1;
  /** Goes up with every change, so that a page only gets what it does not have. */
  let version = 0;
  let serverEntry = null;
  let isStopped = false;

  const tools = () => server.ssrLoadModule(TOOLS_FILE);
  const nameOf = (file) => relative(root, file).replaceAll("\\", "/");
  /** The lines of the app in a stack, the innermost first. */
  const placesOf = (error) => {
    if (!(error instanceof Error)) return [];
    server.ssrFixStacktrace(error);
    const places = readFrames(error.stack).flatMap((frame) => {
      const place = nodePlace(frame);
      return place && !isFrameworkFile(place.file) && !packageOf(place.file) && !nameOf(place.file).startsWith("..") ? [{ ...place, name: `${nameOf(place.file)}:${place.line}:${place.column}` }] : [];
    });
    return places.filter(({ name }, i) => places.findIndex((other) => other.name === name) === i).slice(0, 3);
  };
  const changed = (record) => {
    record.version = ++version;
    // Two requests are the least that can wait for each other.
    if (!isStopped) server.environments.client.hot.send({ type: "custom", event: NEWS, data: { isWorthALook: record.fetches.length > 1 } });
  };

  // --- src/api
  /** The same folder as in server-only.js. */
  const apiFolder = () => {
    const folder = /\/index\.\w+$/.test(serverEntry) ? dirname(serverEntry) : serverEntry.replace(/\.\w+$/, "");
    return join(root, dirname(folder), "api");
  };
  const apiFiles = async () => {
    if (!serverEntry || !serverFileOf(root, serverEntry)) return [];
    const names = await readdir(apiFolder(), { recursive: true }).catch(() => []);
    return names.map((name) => name.replaceAll("\\", "/")).filter((name) => /\.tsx?$/.test(name) && !/\.(d|test|spec)\.tsx?$/.test(name)).sort().map((name) => {
      const segments = name.replace(/\.tsx?$/, "").split("/");
      if (segments.at(-1) === "index") segments.pop();
      return { file: join(apiFolder(), name).replaceAll("\\", "/"), pattern: ["/api", ...segments].join("/") };
    });
  };
  const apiRoutes = async () =>
    (await Promise.all((await apiFiles()).map(async ({ file, pattern }) => {
      const { default: route } = await server.ssrLoadModule(file).catch(() => ({}));
      return route?.methods ? [{ pattern, file: nameOf(file), methods: Object.keys(route.methods).map((name) => name.toUpperCase()) }] : [];
    }))).flat();
  const apiFileOf = async (path) => {
    const parts = path.split(/[?#]/)[0].split("/").filter(Boolean);
    const fits = ({ pattern }) => {
      const wanted = pattern.split("/").filter(Boolean);
      return wanted.length === parts.length && wanted.every((part, i) => part.startsWith("[") || part === parts[i]);
    };
    const found = (await apiFiles()).filter(fits).sort((a, b) => Number(a.pattern.includes("[")) - Number(b.pattern.includes("[")));
    return found[0] ? nameOf(found[0].file) : null;
  };

  // --- What the panel gets
  /** Everything that leaves the server goes through here. */
  const describe = (record, { coverBody, coverHeaders, coverText, coverUrl, isTwice, isWaitingForNothing }) => {
    const errorOf = (error) => error && { message: coverText(error.message), place: error.place };
    const fetches = record.fetches.map(({ method, url, ms, status, error, headers, body, text, size, from, trace }) => ({
      method, url: coverUrl(url), at: from - record.from, ms, status, error: error && coverText(error), headers: coverHeaders(headers), ...(body !== null && { body: coverBody(body) }),
      ...(text !== null && { answer: coverBody(text) }), size, places: (trace.places ??= placesOf(trace)),
    }));
    const plain = record.fetches.map((asked) => ({ ...asked, headers: Object.fromEntries(asked.headers), answer: asked.text === null ? undefined : parsed(asked.text) }));
    const hints = [];
    plain.forEach((second, j) => plain.slice(0, j).forEach((first, i) => {
      if (isTwice(first, second)) hints.push({ kind: "twice", first: i, second: j, ms: second.ms ?? 0 });
      else if (isWaitingForNothing(first, second)) hints.push({ kind: "waiting", first: i, second: j, ms: Math.min(first.to - first.from, second.ms ?? Infinity) });
    }));
    const { id, version, at, kind, method, page, file, ms, status, pretended } = record;
    return {
      id, version, at, kind, method, path: coverUrl(record.path), page, file, ms, status, pretended, error: errorOf(record.error),
      parts: record.parts.map((part) => ({ ...part, error: errorOf(part.error) })), fetches, hints,
    };
  };
  const answer = async (req, res) => {
    if (!isOwnPage(req)) {
      res.statusCode = 403;
      return void res.end();
    }
    const question = await readReport(req, res);
    if (!question) return;
    const helpers = await tools();
    const asker = clientAddressOf(req);
    const since = question.start === start && Number.isInteger(question.since) ? question.since : 0;
    // Others in the network, such as a phone, only see their own.
    const visible = requests.filter((record) => record.version > since && (isThisComputer(asker) || record.asker === asker));
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ start, version, requests: visible.map((record) => describe(record, helpers)), ...(question.api === true && { api: await apiRoutes() }) }));
  };

  // --- What dev-pages.js tells
  const observeLoads = async () => {
    const [{ observeLoads: observe }, { emptied, pause, PRETENDED }] = await Promise.all([server.ssrLoadModule(LOADS_FILE), tools()]);
    observe(async ({ name, file }, work) => {
      const record = answering.getStore();
      if (!record) return work();
      const part = { name, file: file && file.replace(/^\.?\//, ""), ms: null, error: null, leaves: null };
      const from = performance.now();
      record.parts.push(part);
      const pretended = name === "load()" ? record.pretend : null;
      try {
        if (pretended?.ms) await pause(pretended.ms, answering.getStore().signal);
        if (pretended?.result === "failed") throw Object.assign(new Error(`${PRETENDED}: load() fails.`), { isPretended: true });
        const value = await work();
        return pretended?.result === "empty" ? emptied(value) : value;
      } catch (error) {
        const type = error?.constructor?.name;
        if (type === "NotFoundError" || type === "RedirectError") part.leaves = error.message;
        else part.error = { message: String(error?.message ?? error), place: placesOf(error)[0] ?? null };
        throw error;
      } finally {
        part.ms = performance.now() - from;
      }
    });
  };
  /** Taken out of the request, so the app never sees it. Another website cannot send either of them: the cookie is for this site only. */
  const takeRules = (req, { parseRules, PRETEND_HEADER, pretendCookie }) => {
    const { headers } = req;
    const name = pretendCookie(/:(\d+)$/.exec(hostOf(headers))?.[1] ?? "");
    const cookies = (headers.cookie ?? "").split(/;\s*/).filter(Boolean);
    const own = cookies.find((cookie) => cookie.startsWith(`${name}=`));
    const sent = isOwnPage(req) ? (headers[PRETEND_HEADER] ?? own?.slice(name.length + 1)) : own?.slice(name.length + 1);
    const others = cookies.filter((cookie) => !cookie.startsWith("compose-typescript-pretend-"));
    if (others.length) headers.cookie = others.join("; ");
    else delete headers.cookie;
    delete headers[PRETEND_HEADER];
    if (!sent) return [];
    try {
      return parseRules(decodeURIComponent(sent));
    } catch {
      return [];
    }
  };

  const network = {
    /** The file with createServer(), as in the options of the plugin. src/api is next to it. */
    setServerEntry(entry) { serverEntry = entry; },
    /** `page`: the path that people see. */
    async watch(req, res, { kind, path }, work) {
      const helpers = await tools();
      const rules = takeRules(req, helpers);
      await observeLoads();
      const withoutBase = path.startsWith(base) ? `/${path.slice(base.length)}` : path;
      const wanted = kind === "load" || kind === "page" ? helpers.pretendedFor(rules, withoutBase) : null;
      // Without a connection there would be no answer at all. The page does that by itself.
      const pretend = wanted?.result === "offline" ? { ...wanted, result: null } : wanted;
      const isPretended = Boolean(pretend && (pretend.ms || pretend.result));
      const left = new AbortController();
      res.once("close", () => left.abort());
      const record = {
        id: next++, version: 0, at: Date.now(), from: performance.now(), kind, method: req.method, path: withoutBase, page: kind === "api" ? pageOf(req.headers.referer) : withoutBase.split("?")[0], file: null,
        ms: null, status: null, error: null, parts: [], fetches: [], asker: clientAddressOf(req), pretend, pretended: null, signal: left.signal,
      };
      requests = [...requests.slice(1 - MAX_REQUESTS), record];
      changed(record);
      try {
        await answering.run(record, () => work({ isPretended }));
        record.status = res.statusCode;
      } catch (error) {
        network.failed(error);
        record.status = 500;
        throw error;
      } finally {
        const ms = performance.now() - record.from;
        if (isPretended && record.parts.some(({ name }) => name === "load()")) record.pretended = helpers.pretendedWords(pretend);
        record.file = kind === "api" ? await apiFileOf(withoutBase).catch(() => null) : (record.parts.find(({ file }) => file)?.file ?? null);
        record.ms = ms;
        changed(record);
      }
    },
    /** true: made on purpose, so nobody has to hear about it. */
    failed(thrown) {
      const error = innermost(thrown);
      const record = answering.getStore();
      if (record) record.error ??= { message: String(error?.message ?? error), place: placesOf(error)[0] ?? null };
      return error?.isPretended === true;
    },
    stop() {
      if (isStopped) return;
      isStopped = true;
      stopWatching();
    },
  };
  const pageOf = (referer) => {
    const path = originOf(referer ?? "")?.pathname;
    return path === undefined ? null : path.startsWith(base) ? `/${path.slice(base.length)}` : path;
  };

  startWatching();
  networks.set(server, network);
  server.middlewares.use((req, res, next) => {
    if (!req.url?.split("?")[0].endsWith(ENDPOINT)) return next();
    answer(req, res).catch(next);
  });
  return network;
};
