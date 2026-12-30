import { Column, createApp, Link } from "compose-typescript";
import { Text } from "compose-typescript/ui";

export default createApp({
  pages: import.meta.glob("./pages/**/*.ts"), i18n: { locales: ["en", "id"] }, site: { name: "Rest", url: "https://rest.test" },
  layout: (page) => {
    for (const href of ["/docs", "/docs/guides/first steps", "/docs/pinned", "/files/2026/may/a%25b.txt", "/tools/one/two"]) Link({ href: encodeURI(decodeURI(href)) }, () => Text(href));
    Column({ as: "main" }, page);
  },
});
