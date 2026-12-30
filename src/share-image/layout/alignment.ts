/** One word for what the CSS has several for. */
export const plainAlign = (value: string): string => value.replace(/^(safe|unsafe)\s+/, "").replace(/^(flex|self)-/, "").replace("left", "start").replace("right", "end");

/** Where a group of things begins in the free room, and how much more goes between them. */
export const spread = (how: string, free: number, count: number): { start: number; between: number } => {
  const kind = plainAlign(how);
  if (kind === "center") return { start: free / 2, between: 0 };
  if (kind === "end") return { start: free, between: 0 };
  if (free <= 0 || !count) return { start: 0, between: 0 };
  if (kind === "space-between") return { start: 0, between: count > 1 ? free / (count - 1) : 0 };
  if (kind === "space-around") return { start: free / count / 2, between: free / count };
  if (kind === "space-evenly") return { start: free / (count + 1), between: free / (count + 1) };
  return { start: 0, between: 0 };
};
