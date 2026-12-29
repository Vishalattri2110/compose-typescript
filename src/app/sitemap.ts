import { escapeHtml } from "../host/server.ts";
import { withBase } from "../router/urls.ts";
import { absoluteUrl, type SiteConfig } from "./head.ts";

export interface SitemapEntry {
  url: string;
  lastModified?: string;
  alternates: { locale: string; url: string }[];
}

export const renderSitemap = (site: SiteConfig, entries: SitemapEntry[]): string => {
  const loc = (path: string) => escapeHtml(absoluteUrl(site, path));
  const listed = new Set(entries.map((e) => e.url));
  const urls = entries.map((e) => {
    // A language that is not listed is no alternate of the others either.
    const alternates = e.alternates.filter((a) => listed.has(a.url));
    const links = alternates.length > 1
      ? alternates.map((a) => `<xhtml:link rel="alternate" hreflang="${a.locale}" href="${loc(a.url)}"/>`).join("")
      : "";
    return `<url><loc>${loc(e.url)}</loc>${e.lastModified ? `<lastmod>${escapeHtml(e.lastModified)}</lastmod>` : ""}${links}</url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" ` +
    `xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`;
};

export const renderRobots = (site: SiteConfig): string => {
  const rules = (site.robots?.disallow ?? []).map((path) => {
    if (!path.startsWith("/") || /[\s#]/.test(path)) {
      throw new Error(`Each path in site.robots.disallow must start with "/" and contain no whitespace or "#". Got ${JSON.stringify(path)}.`);
    }
    return `Disallow: ${withBase(path)}`;
  });
  return `User-agent: *\n${rules.join("\n") || "Allow: /"}\nSitemap: ${absoluteUrl(site, "/sitemap.xml")}\n`;
};
