import { describe, expect, it } from "vitest";
import { cover, coverBody, coverHeaders, coverUrl, isCovered } from "../src/dev/network/cover.ts";
import { covers, emptied, parseRules, pretendedFor, pretendedWords, type PretendRule } from "../src/dev/network/pretend-rules.ts";
import { isNeeded, isTwice, isWaitingForNothing, type OrderedRequest } from "../src/dev/network/request-order.ts";

describe("covering", () => {
  it("hides what sounds like a password, a token, or a key, and nothing else", () => {
    for (const name of ["password", "newPassword", "access_token", "Authorization", "Cookie", "set-cookie", "apiKey", "signingKey", "key", "x-auth", "sessionId", "sid"]) expect(isCovered(name), name).toBe(true);
    for (const name of ["keyboard", "monkey", "author", "design", "title", "shipping", "sessions"]) expect(isCovered(name), name).toBe(false);
  });

  it("works deep inside, in lists, and leaves yes and no", () => {
    expect(cover({ list: [{ name: "Ani", token: "t", hasPassword: true, password: null }], text: "Bearer abc.def" })).toEqual({ list: [{ name: "Ani", token: "[covered]", hasPassword: true, password: null }], text: "Bearer [covered]" });
    expect((cover(Array(500).fill(1)) as unknown[]).at(-1)).toBe("… 300 more");
  });

  it("reads JSON and forms, and gives nothing back of what it cannot read as a whole", () => {
    expect(coverBody('{"secret":"x","a":1}')).toEqual({ secret: "[covered]", a: 1 });
    expect(coverBody("user=ani&password=x")).toBe("user=ani&password=[covered]");
    expect(coverBody(`{"token":"${"x".repeat(70_000)}"}`)).toBeUndefined();
  });

  it("covers addresses and headers", () => {
    expect(coverUrl("https://ani:pw@a.test/x?q=1&api_key=k&token=#part")).toBe("https://[covered]@a.test/x?q=1&api_key=[covered]&token=");
    expect(coverHeaders([["authorization", "Bearer x"], ["accept", "a/b"]])).toEqual({ authorization: "[covered]", accept: "a/b" });
  });
});

describe("what is pretended", () => {
  const rule = (address: string | null, kind: PretendRule["kind"] = "failed", ms?: number): PretendRule => ({ kind, address, ...(ms && { ms }) });

  it("fits a path, a whole address, or all, without the query", () => {
    expect([null, "/api/news", "/api/*", "*news", "https://a.test/api/news"].map((address) => covers(rule(address), "https://a.test/api/news?x=1"))).toEqual([true, true, true, true, true]);
    expect(["/api", "/news", "https://b.test/api/news", "/api/news/*"].map((address) => covers(rule(address), "https://a.test/api/news"))).toEqual([false, false, false, false]);
    expect(covers(rule("/news/"), "/news")).toBe(true);
    const from = performance.now();
    covers(rule("*a".repeat(500)), "a".repeat(2000) + "b");
    expect(performance.now() - from).toBeLessThan(200);
  });

  it("puts rules together: the slowest one, and what is worst", () => {
    const found = pretendedFor([rule(null, "slow", 1000), rule("/a", "slow", 3000), rule("/a", "empty"), rule("/a", "failed"), rule("/b", "offline")], "/a")!;
    expect(found).toEqual({ ms: 3000, result: "failed" });
    expect(pretendedWords(found)).toBe("slow, 3 s, status 500");
    expect(pretendedFor([rule("/b")], "/a")).toBeNull();
    expect(pretendedFor([rule(null, "slow", 1e9)], "/a")!.ms).toBe(20_000);
  });

  it("takes nothing from a text that is not made of rules", () => {
    expect(parseRules('[{"kind":"slow","address":null,"ms":5},{"kind":"rm"},7,{"kind":"empty"},{"kind":"slow","address":null,"ms":"9"}]')).toEqual([{ kind: "slow", address: null, ms: 5 }]);
    for (const text of [null, "", "{", "{}", "null"]) expect(parseRules(text)).toEqual([]);
  });

  it("empties lists at every depth and keeps the rest", () => {
    expect(emptied({ posts: [1], page: { items: [{}], total: 4 }, title: "x" })).toEqual({ posts: [], page: { items: [], total: 4 }, title: "x" });
    expect(emptied([1, 2])).toEqual([]);
  });
});

describe("the order of requests", () => {
  const request = (url: string, from: number, to: number | null, more: Partial<OrderedRequest> = {}): OrderedRequest => ({ method: "GET", url, headers: {}, from, to, ...more });

  it("notices the same request twice at once, but not one after the other", () => {
    expect(isTwice(request("/a", 0, null), request("/a", 5, null))).toBe(true);
    expect(isTwice(request("/a", 0, 4), request("/a", 5, null))).toBe(false);
    expect(isTwice(request("/a", 0, null), request("/b", 5, null))).toBe(false);
    expect(isTwice(request("/a", 0, null, { method: "POST" }), request("/a", 5, null, { method: "POST" }))).toBe(false);
  });

  it("finds a value of the answer in the address, a header, or the body", () => {
    expect(isNeeded({ user: { id: 7 } }, request("/users/7/posts", 0, null))).toBe(true);
    expect(isNeeded([{ name: "Ani B" }], request("/find?q=Ani%20B", 0, null))).toBe(true);
    expect(isNeeded({ token: "t" }, request("/a", 0, null, { headers: { Authorization: "Bearer t" } }))).toBe(true);
    expect(isNeeded({ id: 7 }, request("/a", 0, null, { body: '{"of":7}' }))).toBe(true);
    expect(isNeeded({ id: 7 }, request("/a?page=1", 0, null))).toBe(false);
  });

  it("only calls it waiting when the next one starts at once and needs nothing", () => {
    const first = { ...request("/a", 0, 100), answer: [{ id: 7 }] as unknown };
    expect(isWaitingForNothing(first, request("/b", 101, null))).toBe(true);
    expect(isWaitingForNothing(first, request("/b/7", 101, null))).toBe(false);
    expect(isWaitingForNothing(first, request("/b", 400, null))).toBe(false);
    expect(isWaitingForNothing(first, request("/b", 50, null))).toBe(false);
    expect(isWaitingForNothing({ ...first, method: "POST" }, request("/b", 101, null))).toBe(false);
    expect(isWaitingForNothing({ ...first, answer: undefined }, request("/b", 101, null))).toBe(false);
  });
});
