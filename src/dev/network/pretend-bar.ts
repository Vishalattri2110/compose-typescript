import { withObserver } from "../../runtime/state.ts";
import { button, el, refill } from "../panel/elements.ts";
import { findRouter } from "../panel/page-view.ts";
import { pretendRules, setPretendRules } from "./pretend.ts";
import { ruleWords, type PretendKind, type PretendRule } from "./pretend-rules.ts";
import type { NetworkNotes } from "./watch-network.ts";

const CHOICES: Record<string, { label: string; rule: { kind: PretendKind; ms?: number } }> = {
  slow1: { label: "Slow, 1 second", rule: { kind: "slow", ms: 1000 } },
  slow3: { label: "Slow, 3 seconds", rule: { kind: "slow", ms: 3000 } },
  slow15: { label: "Slow, 15 seconds", rule: { kind: "slow", ms: 15_000 } },
  offline: { label: "Offline", rule: { kind: "offline" } },
  failed: { label: "Status 500", rule: { kind: "failed" } },
  empty: { label: "Empty lists", rule: { kind: "empty" } },
};
/** Without the query, and without the site when it is this one. */
const addressOf = (url: string): string => url.replace(location.origin, "").split(/[?#]/)[0] || "/";

/** Switches on what is pretended, and says what is on. */
export const createPretendBar = ({ calls, server }: NetworkNotes) => {
  const kind = el("select", { "aria-label": "What to pretend", value: "slow3" }, ...Object.entries(CHOICES).map(([value, { label }]) => el("option", { value }, label)));
  const proposals = el("datalist", { id: "pretend-addresses" });
  const address = el("input", { type: "text", placeholder: "all requests", "aria-label": "For which address. Empty: all requests", list: "pretend-addresses", spellcheck: "false", autocomplete: "off", title: "Such as /api/news, or /api/* for everything in it. Empty: all requests" });
  const form = el("form", {}, el("span", {}, "Pretend"), kind, el("span", {}, "for"), address, el("button", { type: "submit" }, "Start"));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = address.value.trim();
    const { rule } = CHOICES[kind.value];
    const next: PretendRule = { ...rule, address: !text ? null : /^(\/|\*|\w+:\/\/)/.test(text) ? text : `/${text}` };
    // Another speed for the same address takes the place of the one before.
    setPretendRules([...pretendRules().filter((other) => other.address !== next.address || other.kind !== next.kind), next]);
    address.value = "";
    update();
  });

  const rules = el("ul", { "aria-label": "Pretended now" });
  const again = el("div", { class: "buttons" });
  const status = el("p", { class: "muted", role: "status" });
  const element = el("div", { class: "pretend", role: "group", "aria-label": "Pretend" }, form, rules, again, status);
  let drawn = "";

  const update = (): void => {
    const now = pretendRules();
    const known = [...new Set([...calls.all.map(({ url }) => addressOf(url)), ...server.all.filter(({ kind: type }) => type === "load" || type === "page").map(({ path }) => addressOf(path))])].sort();
    const router = findRouter();
    // The code of a page that failed may never have been downloaded.
    const hasData = Boolean(router && withObserver(null, () => router.match.route?.module?.load || router.match.error));
    const next = JSON.stringify([now, known, hasData]);
    if (next === drawn) return;
    drawn = next;
    element.classList.toggle("on", now.length > 0);
    proposals.replaceChildren(...known.map((each) => el("option", { value: each })));
    rules.hidden = again.hidden = !now.length;
    refill(rules, ...now.map((rule, i) => el("li", {}, el("span", {}, ruleWords(rule)),
      button("Stop", () => {
        setPretendRules(pretendRules().filter((_, j) => j !== i));
        update();
      }, { "aria-label": `Stop: ${ruleWords(rule)}`, "data-id": `stop:${i}` }))));
    status.textContent = now.length ? "Counts for the next requests of this tab, until you stop it or close the tab." : "";
    refill(again, button("Load the page again", () => location.reload(), { "data-id": "reload" }),
      hasData && button("Only load() again", loadAgain, { "data-id": "again", title: "As after a click on a link to this page" }));
  };
  const loadAgain = (): void => {
    const router = findRouter();
    if (!router) return;
    // What was fetched ahead was not pretended.
    router["prefetched"].clear();
    router.retry();
  };
  element.append(proposals);
  return { element, update };
};
