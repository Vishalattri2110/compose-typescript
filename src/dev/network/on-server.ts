/** What plugin/dev-network.js needs of this folder. The dev server loads it like code of the app, because Node may not read TypeScript. */
export { cover, coverBody, coverHeaders, coverText, coverUrl } from "./cover.ts";
export { emptied, parseRules, pause, pretendedFor, pretendedWords, PRETENDED, PRETEND_HEADER, pretendCookie } from "./pretend-rules.ts";
export { isTwice, isWaitingForNothing } from "./request-order.ts";
