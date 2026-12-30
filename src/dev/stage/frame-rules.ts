/** Whether a page lets itself be shown in a frame of its own origin, and may have frames itself. */
const sourcesOf = (policy: string, ...names: string[]): string[] | null => {
  const directives = new Map(policy.split(";").map((each) => each.trim().split(/\s+/)).map(([name, ...sources]) => [name.toLowerCase(), sources]));
  for (const name of names) if (directives.has(name)) return directives.get(name)!;
  return null;
};
const allows = (sources: string[] | null, origin: string): boolean => {
  if (!sources) return true;
  const { protocol, host } = new URL(origin);
  return sources.some((source) => ["'self'", "*", protocol, origin, host].includes(source.toLowerCase().replace(/\/$/, "")));
};

/** The header that is in the way, or null. */
export const frameBan = (headers: Headers, origin: string): string | null => {
  const policies = (headers.get("content-security-policy") ?? "").split(",").filter((policy) => policy.trim());
  // Browsers ignore the older header when the newer one says something about it.
  const ancestors = policies.map((policy) => sourcesOf(policy, "frame-ancestors"));
  if (!ancestors.every((sources) => allows(sources, origin))) return "Content-Security-Policy: frame-ancestors";
  if (!ancestors.some(Boolean) && /\bdeny\b/i.test(headers.get("x-frame-options") ?? "")) return "X-Frame-Options";
  if (!policies.every((policy) => allows(sourcesOf(policy, "frame-src", "child-src", "default-src"), origin))) return "Content-Security-Policy: frame-src";
  return null;
};
