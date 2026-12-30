import { LocalLocale } from "../i18n/locale.ts";
import type { PageProps, ShareCard } from "../router/page.ts";
import { CompositionLocalProvider } from "../runtime/composition-local.ts";
import { checkedSize, renderShareImage, type ShareImageOptions } from "./render-share-image.ts";

/** Files and language come from the page, and the style from the app, unless the card has another one. */
export type ShareCardOptions = Omit<ShareImageOptions, "readFile" | "language">;

/**
 * The picture that others see when they share a link to this page:
 *
 *   export const shareImage = shareCard<typeof load>(({ data }) => ArticleCard(data.article));
 *
 * The build draws it as a PNG and names it in the head of the page. A page that is made per request gets it from the server, which draws it when
 * somebody asks and keeps it for an hour. It needs `site.url` in createApp(), because other websites only take a full address.
 */
export const shareCard = <L = undefined>(content: (props: PageProps<L>) => void, options: ShareCardOptions = {}): ShareCard => {
  const { width, height } = checkedSize(options);
  return {
    width, height,
    draw: (props, { style, readFile }) => renderShareImage(
      () => CompositionLocalProvider([LocalLocale.provides(props.locale)], () => content(props as PageProps<L>)),
      { style, ...options, language: props.locale, readFile },
    ),
  };
};
