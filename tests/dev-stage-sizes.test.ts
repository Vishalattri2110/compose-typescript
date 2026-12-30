import { describe, expect, it } from "vitest";
import { frameBan } from "../src/dev/stage/frame-rules.ts";
import { deviceOf, fitInto, fitTogether, isHandheld, nextStep, stretchAt, stretchesOf } from "../src/dev/stage/sizes.ts";
import { breakpoints } from "../src/dev/panel/page-view.ts";
import { setBreakpoints } from "../src/style/breakpoints.ts";

describe("the breakpoints of the app on the ruler", () => {
  it("have the widths of createApp({ breakpoints }), and the width just below each", () => {
    setBreakpoints({ sm: 600, md: "50em", lg: 1100, xl: "1400px" });
    try {
      expect(stretchesOf(breakpoints(), 16)).toEqual([
        { name: "below sm", from: 0, to: 599 }, { name: "sm", from: 600, to: 799 }, { name: "md", from: 800, to: 1099 }, { name: "lg", from: 1100, to: 1399 }, { name: "xl", from: 1400, to: null },
      ]);
      // Larger letters in the settings of the browser move everything that is not in px.
      expect(stretchesOf(breakpoints(), 20).map(({ from }) => from)).toEqual([0, 750, 1000, 1375, 1400]);
    } finally {
      setBreakpoints();
    }
  });

  it("leave out what nobody can tell, and names that no width has", () => {
    expect(stretchesOf([{ name: "sm", query: "(min-width:calc(10rem + 5vw))" }], 16)).toEqual([]);
    const same = stretchesOf([{ name: "sm", query: "(min-width:40rem)" }, { name: "md", query: "(min-width:40rem)" }], 16);
    expect(same.map(({ name }) => name)).toEqual(["below sm", "md"]);
  });

  it("are found by width, and one after the other", () => {
    const stretches = stretchesOf(breakpoints(), 16);
    expect([639, 640, 5000].map((width) => stretchAt(stretches, width)?.name)).toEqual(["below sm", "sm", "xl"]);
    expect([nextStep(stretches, 640, 1), nextStep(stretches, 640, -1), nextStep(stretches, 700, -1), nextStep(stretches, 1280, 1)]).toEqual([768, undefined, 640, undefined]);
  });
});

describe("the size of the page", () => {
  const room = { width: 800, height: 600 };
  it("fills the room, or is drawn smaller when it does not fit", () => {
    expect(fitInto(room, { width: null, height: null }, "fit")).toEqual({ width: 800, height: 600, zoom: 1 });
    expect(fitInto(room, { width: 400, height: null }, "fit")).toEqual({ width: 400, height: 600, zoom: 1 });
    expect(fitInto(room, { width: 1600, height: 900 }, "fit")).toEqual({ width: 1600, height: 900, zoom: 0.5 });
    expect(fitInto(room, { width: 1600, height: null }, "fit")).toEqual({ width: 1600, height: 1200, zoom: 0.5 });
    expect(fitInto(room, { width: 1600, height: 900 }, 1).zoom).toBe(1);
  });
  it("has one zoom when there are several, and never one at which nothing can be seen", () => {
    expect(fitTogether(room, [{ width: 390, height: 800 }, { width: 1190, height: 800 }], 10)).toBe(0.5);
    expect(fitTogether({ width: 100, height: 100 }, [{ width: 1440, height: 900 }], 10)).toBe(0.25);
  });
  it("belongs to a device also when that is turned", () => {
    expect([deviceOf({ width: 844, height: 390 })?.name, deviceOf({ width: 844, height: null })]).toEqual(["Phone", undefined]);
    expect([isHandheld({ width: 390, height: 844 }), isHandheld({ width: 1440, height: 900 }), isHandheld({ width: null, height: null })]).toEqual([true, false, false]);
  });
});

describe("a page that may not be in a frame", () => {
  const ban = (headers: Record<string, string>) => frameBan(new Headers(headers), "http://localhost:5173");
  it("is known by its headers", () => {
    expect(ban({ "x-frame-options": "DENY" })).toBe("X-Frame-Options");
    expect(ban({ "content-security-policy": "default-src 'self'; frame-ancestors 'none'" })).toContain("frame-ancestors");
    expect(ban({ "content-security-policy": "frame-ancestors https://other.test" })).toContain("frame-ancestors");
    expect(ban({ "content-security-policy": "frame-src 'none'" })).toContain("frame-src");
    expect(ban({ "content-security-policy": "default-src 'none'" })).toContain("frame-src");
    expect(ban({ "content-security-policy": "default-src 'self', frame-ancestors 'none'" })).toContain("frame-ancestors");
  });
  it("and one that allows its own origin is none", () => {
    expect([
      {}, { "x-frame-options": "SAMEORIGIN" }, { "content-security-policy": "default-src 'self'; frame-ancestors 'self'" }, { "content-security-policy": "frame-ancestors http://localhost:5173" },
      // The older header does not count next to the newer one.
      { "x-frame-options": "DENY", "content-security-policy": "frame-ancestors 'self'" }, { "content-security-policy": "default-src 'none'; frame-src 'self'" },
    ].map((headers) => ban(headers as Record<string, string>))).toEqual([null, null, null, null, null, null]);
  });
});
