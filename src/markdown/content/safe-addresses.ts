/** What a link in Markdown may begin with. Addresses without a scheme, such as "/about", "#top", and "../a.png", always work. */
export const MARKDOWN_SCHEMES: readonly string[] = ["http", "https", "mailto", "tel"];
/** Pictures come over the web. `data:` can be an SVG of any size, and is not needed for them. */
export const IMAGE_SCHEMES: readonly string[] = ["http", "https"];

/**
 * Whether a page may have this address. Browsers skip spaces and control characters in front of an address, and tabs and line breaks anywhere in it,
 * so those do not hide a scheme here either. What has a ":" before the first "/", "?", or "#" and is no scheme at all is no address.
 */
export const isAllowedAddress = (address: string, schemes: readonly string[]): boolean => {
  const before = /^[^/?#\\]*?:/.exec(address.replace(/[\u0000-\u0020\u007f-\u00a0\u200b-\u200f\u2028\u2029\ufeff]/g, ""));
  return !before || schemes.includes(before[0].slice(0, -1).toLowerCase());
};
