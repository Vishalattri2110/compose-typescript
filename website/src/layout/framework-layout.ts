import { Link, Modifier, type Content } from "compose-typescript";
import { Colors, Text } from "compose-typescript/ui";
import { version } from "../../../package.json";
import { SiteLayout } from "../../shared/compose-ui/site-layout.ts";
import { BrandMark } from "../../shared/layout/brand-mark.ts";
import { DocsColors, Type, Width } from "../../shared/theme.ts";
import { SITE } from "../site.ts";
import { PageTree } from "./page-tree.ts";

const LINKS = [
  { href: "/docs/getting-started", label: "Documentation", section: "/docs" },
  { href: "/components", label: "Components", section: "/components" },
  { href: "/samples", label: "Samples", section: "/samples" },
  { href: "ui:/", label: "Compose UI" },
  { href: "material:/", label: "Compose Material" },
];

export const FrameworkLayout = (page: Content) => SiteLayout({ site: SITE, wordmark: Wordmark, links: LINKS, PageTree, footer: Footer, widePages: ["/playground"], searchHint: "Type a word, such as remember, Row, or upload." }, page);

const Wordmark = () => {
  Link({ href: "/", modifier: Modifier.color(Colors.onSurface).css({ display: "flex", "align-items": "center", gap: "8px", "text-decoration": "none", "white-space": "nowrap", "min-height": "44px" }) }, () => {
    BrandMark({ front: DocsColors.brandFront, back: DocsColors.brandBack });
    // Smaller on the narrowest phones, where three buttons share the line with it.
    Text("Compose TypeScript", { fontSize: "clamp(0.8125rem, calc(0.8125rem + (100vw - 20rem) * 0.1), 1.0625rem)", fontWeight: 700, letterSpacing: "-0.015em" });
  });
};

const Footer = () => {
  Text(`Version ${version}, a prototype. These pages are made with Compose TypeScript and describe the copy they were built with. It does not come from Microsoft, Google, or JetBrains.`, {
    as: "p", style: Type.small, color: Colors.muted, modifier: Modifier.widthIn({ max: Width.measure }),
  });
};
