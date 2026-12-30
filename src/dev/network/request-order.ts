/** Finds requests that somebody waits for without a reason. The dev server uses this file too, for what load() asks. */

/** What is compared of a request. */
export interface OrderedRequest {
  method: string;
  url: string;
  headers: Record<string, string>;
  body?: string | null;
  /** Milliseconds on one clock. */
  from: number;
  /** When its answer was there and read. null: it is not, or it failed. */
  to: number | null;
}

/** Between the end of one request and the start of the next, when nothing but `await` is in between. */
export const AT_ONCE_MS = 20;
const MAX_VALUES = 5000;

/** Everything in an answer that a next request could need, such as an id. */
const valuesIn = (answer: unknown, out = new Set<string>()): Set<string> => {
  if (out.size >= MAX_VALUES || answer === null || answer === undefined || typeof answer === "boolean" || answer === "") return out;
  if (typeof answer !== "object") return out.add(String(answer));
  for (const part of Object.values(answer)) valuesIn(part, out);
  return out;
};
const decode = (text: string): string => {
  try {
    return decodeURIComponent(text.replaceAll("+", " "));
  } catch {
    return text;
  }
};
const partsOf = ({ url, headers, body }: OrderedRequest): string[] => {
  const sent = [...url.split(/[/?&=#,:]+/).map(decode), ...Object.values(headers).flatMap((value) => [value, ...value.split(/[\s,;=]+/)])];
  if (!body) return sent;
  try {
    return [...sent, ...valuesIn(JSON.parse(body))];
  } catch {
    return [...sent, ...body.split(/[&=\s]+/).map(decode)];
  }
};

/** Something of the answer is in the next request, in the address, a header, or the body. A long list may hide it, and then it counts as needed. */
export const isNeeded = (answer: unknown, next: OrderedRequest): boolean => {
  const values = valuesIn(answer);
  if (values.size >= MAX_VALUES) return true;
  return partsOf(next).some((part) => part !== "" && values.has(part));
};

/** The same thing, asked while the first answer was still on its way. */
export const isTwice = (first: OrderedRequest, second: OrderedRequest): boolean =>
  first.method === "GET" && second.method === "GET" && first.url === second.url && second.from >= first.from && (first.to === null || second.from < first.to);

/** The second began when the first was done, and does not look as if it had to. After a change, or for one, the order may matter. */
export const isWaitingForNothing = (first: OrderedRequest & { answer: unknown }, second: OrderedRequest): boolean =>
  first.method === "GET" && second.method === "GET" && first.url !== second.url && first.to !== null && second.from >= first.to &&
  second.from - first.to <= AT_ONCE_MS && first.answer !== undefined && !isNeeded(first.answer, second);
