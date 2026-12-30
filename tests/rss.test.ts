// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import { type SiteConfig } from "../src/framework.ts";

const site = { name: "Rain & Shine", url: "https://weather.test" };
const files = (site: SiteConfig) => createApp({ pages: {}, site }).siteFiles([]);

describe("rss.xml", () => {
  it("writes nothing extra without site.rss or site.url", () => {
    expect(files(site)["rss.xml"]).toBeUndefined();
    expect(files({ name: "Notes", rss: { description: "News", items: [] } })).toEqual({});
  });

  it("can write a feed for a browser-only app without adding crawler files", () => {
    const app = createApp({
      rendering: "browser", pages: { "./pages/index.ts": { default: () => {} } },
      site: { ...site, rss: { description: "News", items: [] } },
    });
    expect(app.renderShell()?.head).toContain('title="Rain &amp; Shine" href="https://weather.test/rss.xml"');
    expect(Object.keys(app.siteFiles())).toEqual(["rss.xml"]);
  });

  it("lists only the supplied items in order and escapes the text and addresses", () => {
    const rss = files({ ...site, rss: { description: "Sun <rain>", items: [
      { path: "/news?a=1&b=2", title: "A & B", description: "5 < 6", published: "2026-06-01T01:30:00+02:00" },
      { path: "/en/sun", title: "Sun" },
    ] } })["rss.xml"];
    expect(rss).toContain("<title>Rain &amp; Shine</title>");
    expect(rss).toContain("<description>Sun &lt;rain&gt;</description>");
    const items = rss.match(/<item>.*?<\/item>/gs)!;
    expect(items).toHaveLength(2);
    expect(items[0]).toContain("<title>A &amp; B</title>");
    expect(items[0]).toContain("<link>https://weather.test/news?a=1&amp;b=2</link>");
    expect(items[0]).toContain("<guid>https://weather.test/news?a=1&amp;b=2</guid>");
    expect(items[0]).toContain("<description>5 &lt; 6</description>");
    expect(items[0]).toContain("<pubDate>Sun, 31 May 2026 23:30:00 GMT</pubDate>");
    expect(items[1]).toContain("<link>https://weather.test/en/sun</link>");
    expect(items[1]).not.toMatch(/description|pubDate/);
  });

  it("leaves out characters that XML does not know", () => {
    const feed = files({ name: "A\u0000", url: "https://a.test", rss: { description: "B\u001b", items: [{ path: "/x", title: "C\u0008\tD", description: "E\uffff" }] } })["rss.xml"];
    expect(feed).toContain("<title>A</title>");
    expect(feed).toContain("<title>C\tD</title>");
    expect(feed).not.toMatch(/[\u0000-\u0008\u001b\uffff]/);
  });

  it("treats a day as midnight UTC", () => {
    const rss = files({ ...site, rss: { description: "News", items: [{ path: "/sun", title: "Sun", published: "2026-06-01" }] } });
    expect(rss["rss.xml"]).toContain("<pubDate>Mon, 01 Jun 2026 00:00:00 GMT</pubDate>");
  });

  it.each([
    { path: "news" }, { path: "/a b" }, { path: "/news", published: "yesterday" },
    { path: "/news", published: "2026-02-30" }, { path: "/news", published: "2026-08-17T11:00:00" },
  ])("reports an invalid item %j", (item) => {
    expect(() => files({ ...site, rss: { description: "News", items: [{ title: "Today", ...item }] } })).toThrow(/site.rss/);
  });
});
