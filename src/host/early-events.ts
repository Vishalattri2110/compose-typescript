/** What people do with finished HTML while the code of the page is still on its way. A line of script in the page writes it down. */
const NAME = "composeTypescriptEarly";
type EarlyEvents = Event[] & { stop: () => void };
type Page = { [NAME]?: EarlyEvents };

/**
 * Part of every page that comes with HTML. The browser sends a form by itself, which is right for one that goes to the server. A <Form>
 * that only its code can send has no method: the browser would load the page again, with everything that was typed in the address,
 * passwords too.
 */
export const EARLY_EVENTS_SCRIPT =
  `(function(l,t,o){o=function(e){if(e.type=="submit"){var f=e.target;if(!f.hasAttribute("novalidate")||f.hasAttribute("method")||f.hasAttribute("action"))return;e.preventDefault()}l.push(e)};` +
  `t.forEach(function(n){addEventListener(n,o,true)});l.stop=function(){t.forEach(function(n){removeEventListener(n,o,true)})};window.${NAME}=l})` +
  `([],["click","keydown","input","submit","compositionstart","compositionend"])`;

/** Empty in a page without that script, such as one of somebody else with a composable in it. */
export const earlyEvents = (): readonly Event[] => (window as Page)[NAME] ?? [];
/** What the page itself does from now on is not from a person. */
export const stopEarlyEvents = (): void => (window as Page)[NAME]?.stop();
export const forgetEarlyEvents = (): void => {
  stopEarlyEvents();
  delete (window as Page)[NAME];
};
