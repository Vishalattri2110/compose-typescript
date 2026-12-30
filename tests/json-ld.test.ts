// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { buildApp as createApp } from "../src/app/create-app.ts";
import type { ArticleJsonLd, BreadcrumbListJsonLd, EventJsonLd, FaqPageJsonLd, JsonLd, LocalBusinessJsonLd, OrganizationJsonLd, PageMeta, ProductJsonLd, WebSiteJsonLd } from "../src/framework.ts";

const at = { "@context": "https://schema.org" } as const;
/** What a load() gives back: texts and numbers whose value TypeScript does not know. */
const data: { title: string; day: string; price: number; tags: string[]; isLeft: boolean } = { title: "Rain", day: "2026-12-28", price: 51.25, tags: ["a"], isLeft: true };
const FULL = [
  {
    ...at, "@type": "BlogPosting", headline: data.title, datePublished: data.day, image: ["https://shop.test/a.jpg", { "@type": "ImageObject", url: "https://shop.test/b.jpg", width: 800 }],
    author: [{ "@type": "Person", name: "Ana", url: "https://shop.test/ana" }, { "@id": "https://shop.test/#shop" }], publisher: { "@type": "Organization", name: "Shop" },
  } satisfies ArticleJsonLd,
  { ...at, "@type": "BreadcrumbList", itemListElement: data.tags.map((name, i) => ({ "@type": "ListItem" as const, position: i + 1, name, item: `https://shop.test/${name}` })) } satisfies BreadcrumbListJsonLd,
  {
    ...at, "@type": "Product", name: data.title, offers: { "@type": "Offer", price: data.price, priceCurrency: "IDR", availability: data.isLeft ? "https://schema.org/InStock" : "SoldOut" },
    aggregateRating: { "@type": "AggregateRating", ratingValue: 4.4, reviewCount: 89 }, review: { "@type": "Review", author: { "@type": "Person", name: "Ana" }, reviewRating: { "@type": "Rating", ratingValue: 4 } },
  } satisfies ProductJsonLd,
  { ...at, "@type": "Product", name: "Rain", offers: { "@type": "AggregateOffer", lowPrice: 1, priceCurrency: "IDR" }, material: "wool" } satisfies ProductJsonLd & { material: string },
  { ...at, "@type": "OnlineStore", "@id": "https://shop.test/#shop", name: "Shop", logo: "https://shop.test/logo.png", contactPoint: { "@type": "ContactPoint", telephone: "+62 21 555 0100" } } satisfies OrganizationJsonLd,
  { ...at, "@type": "NGO", name: "Shop" } satisfies OrganizationJsonLd<"NGO">,
  { ...at, "@type": "FAQPage", mainEntity: [{ "@type": "Question", name: "Why?", acceptedAnswer: { "@type": "Answer", text: "Because." } }] } satisfies FaqPageJsonLd,
  {
    ...at, "@type": "MusicEvent", name: "Rain", startDate: data.day, eventStatus: "EventPostponed", performer: { "@type": "MusicGroup", name: "Hulu" },
    location: [{ "@type": "Place", address: { "@type": "PostalAddress", addressLocality: "Bandung", addressCountry: "ID" } }, { "@type": "VirtualLocation", url: "https://shop.test/live" }],
  } satisfies EventJsonLd,
  {
    ...at, "@type": "Bakery", name: "Shop", address: { "@type": "PostalAddress", streetAddress: "Jalan Braga 1" }, geo: { "@type": "GeoCoordinates", latitude: -6.91746, longitude: 107.61912 },
    openingHoursSpecification: [{ "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "https://schema.org/Friday"], opens: "09:00", closes: "17:00" }],
  } satisfies LocalBusinessJsonLd,
  { ...at, "@type": "WebSite", name: "Shop", url: "https://shop.test/", alternateName: ["S"] } satisfies WebSiteJsonLd,
] as const;

it("describes what goes into the head, next to anything else", async () => {
  // Without a type of ours, everything is taken as before.
  const meta: PageMeta = { title: "Rain", jsonLd: [...FULL, { ...at, "@type": "Recipe", name: "</script>" }] };
  const one: PageMeta = { jsonLd: FULL[0] };
  const typed: JsonLd = FULL[0];
  expect(one.jsonLd).toBe(typed);
  const { head } = await createApp({ pages: { "./pages/index.ts": { default: () => {}, meta } } }).renderPage("/", { status: 200 });
  const found = [...head.matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/g)].map(([, text]) => JSON.parse(text));
  expect(found).toEqual(meta.jsonLd);
});

/** What the editor underlines, by line. */
const problemsOf = async (code: string): Promise<string[]> => {
  const folder = await mkdtemp(join(import.meta.dirname, "fixture/.json-ld-"));
  try {
    await writeFile(join(folder, "a.ts"), code);
    await writeFile(join(folder, "tsconfig.json"), JSON.stringify({ extends: "../../../tsconfig.json", include: ["a.ts"] }));
    const output = await new Promise<string>((done) => execFile(join(import.meta.dirname, "../node_modules/.bin/tsc"), ["-p", folder, "--pretty", "false"], (_, stdout) => done(stdout)));
    return output.split(/\n(?=\S)/).filter(Boolean).map((text) => text.replace(/^.*?a\.ts\((\d+),\d+\): error TS\d+: /, "$1 ").trim());
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
};

it("says at the right place what is wrong", async () => {
  const problems = await problemsOf(`import type { ArticleJsonLd, EventJsonLd, LocalBusinessJsonLd, ProductJsonLd } from "../../../src/framework.ts";
const at = { "@context": "https://schema.org" } as const;
export const all = [
  { ...at, "@type": "Article", headlin: "Rain" } satisfies ArticleJsonLd,
  { ...at, "@type": "Article" } satisfies ArticleJsonLd,
  { ...at, "@type": "Artikel", headline: "Rain" } satisfies ArticleJsonLd,
  { ...at, "@type": "Article", headline: "Rain", datePublished: new Date() } satisfies ArticleJsonLd,
  { "@type": "Article", headline: "Rain" } satisfies ArticleJsonLd,
  { ...at, "@type": "Product", name: "Rain", offers: { "@type": "Offer", price: 1, priceCurrency: "IDR", availability: "InStok" } } satisfies ProductJsonLd,
  { ...at, "@type": "Product", name: "Rain", offers: { "@type": "Offer", price: 1 } } satisfies ProductJsonLd,
  { ...at, "@type": "Event", name: "Rain", startDate: "2026-12-28", location: { "@type": "Place", name: "Hall" } } satisfies EventJsonLd,
  { ...at, "@type": "Bakery", name: "Shop", address: { "@type": "PostalAddress" }, openingHoursSpecification: { "@type": "OpeningHoursSpecification", dayOfWeek: "Mon", opens: "9", closes: "17" } } satisfies LocalBusinessJsonLd,
];
`);
  const expected = [
    [4, "Did you mean to write 'headline'?"], [5, "Property 'headline' is missing"], [6, `'"Artikel"' is not assignable`], [7, "Type 'Date' is not assignable to type 'string'"], [8, `Property '"@context"' is missing`],
    [9, `Did you mean '"InStock"'?`], [10, "Property 'priceCurrency' is missing"], [11, "Property 'address' is missing"], [12, `Type '"Mon"' is not assignable`],
  ] as const;
  expect(problems).toEqual(expected.map(([line, words]) => expect.stringMatching(new RegExp(`^${line} [^]*${words.replace(/[?()]/g, "\\$&")}`))));
}, 60_000);
