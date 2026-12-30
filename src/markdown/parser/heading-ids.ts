/** "What `remember` keeps" becomes "what-remember-keeps". Letters of every alphabet stay. */
const slugOf = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]+/gu, "").trim().replace(/[\s-]+/g, "-") || "section";

/** Gives every heading of a text an id of its own, always the same for the same text. */
export class HeadingIds {
  constructor(private readonly prefix: string, private readonly used: Map<string, number> = new Map()) {}

  next(text: string): string {
    const slug = slugOf(text);
    let count = this.used.get(slug);
    if (count === undefined) {
      this.used.set(slug, 1);
      return this.prefix + slug;
    }
    // "# a", "# a 1", and "# a" again: the last one is "a-2".
    let id = `${slug}-${count++}`;
    while (this.used.has(id)) id = `${slug}-${count++}`;
    this.used.set(slug, count);
    this.used.set(id, 1);
    return this.prefix + id;
  }
  copy(): HeadingIds {
    return new HeadingIds(this.prefix, new Map(this.used));
  }
}
