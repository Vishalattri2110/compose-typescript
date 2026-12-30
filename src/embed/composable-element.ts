import type { Composition } from "../runtime/composer.ts";
import { mutableStateOf } from "../runtime/state.ts";
import type { PageStyle } from "../style/page-css.ts";
import { renderInShadow } from "./render-isolated.ts";

type Properties = Record<string, unknown>;

export interface ComposableElementOptions<P extends Properties = {}, E = {}> extends PageStyle {
  /**
   * What the page can set, with the value that counts when it does not. That value also says the type: a text, a number, or a boolean is an
   * attribute as well, `maxPrice` as `max-price`. Anything else, such as a list, can only be set as a property of the element.
   */
  properties?: P;
  /** Names of the events with what they carry, only for TypeScript: `events: {} as { rate: number }`. */
  events?: E;
  /**
   * Makes it a field of the <form> around it, which needs a property `value`. `disabled` follows the form too, and `label` gets the words of
   * its <label>, when there are properties of these names.
   */
  formField?: boolean;
}

/** The element on the page. Its properties can be read and set from both sides, and whoever reads one while composing follows it. */
export type ComposableElement<P extends Properties = {}, E = {}> = HTMLElement & P & {
  /** Tells the page. It listens with addEventListener(), and what comes with it is in `detail`. false when a listener called preventDefault(). */
  emit<N extends keyof E & string>(name: N, ...detail: E[N] extends void ? [] : [detail: E[N]]): boolean;
  /** For a form field, like the method of an <input>: a form with a message is not sent. An empty text takes it away. */
  setCustomValidity(message: string): void;
};

const attributeOf = (name: string): string => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const isObject = (value: unknown): boolean => !["string", "number", "boolean"].includes(typeof value);

/** The type of `usual` decides. Text stays text, whatever is in it. */
const toTypeOf = (usual: unknown, value: unknown): unknown => {
  if (isObject(usual)) return value;
  if (value === null || value === undefined) return usual;
  if (typeof usual === "string") return String(value);
  if (typeof usual === "boolean") return typeof value === "string" ? value !== "false" : Boolean(value);
  const number = value === "" ? NaN : Number(value);
  return Number.isNaN(number) ? usual : number;
};

const checkNames = (tag: string, properties: Properties, formField: boolean): void => {
  for (const name in properties) {
    // "title" would show a tooltip, and "hidden" would hide the element.
    if (name in HTMLElement.prototype || name === "emit" || name === "setCustomValidity") throw new Error(`<${tag}>: every element has "${name}" already. Give the property another name.`);
  }
  if (formField && isObject(properties.value)) throw new Error(`<${tag}>: a form field needs a property "value" with a text, a number, or a boolean.`);
};

/**
 * Makes a composable an element of its own, for any page: WordPress, React, plain HTML.
 *
 *   defineComposableElement("star-rating", {
 *     properties: { value: 0, max: 5 },
 *     events: {} as { rate: number },
 *   }, (element) => {
 *     Rating({ value: element.value, max: element.max, label: "Rating", onValueChange: (value) => { element.value = value; element.emit("rate", value); } });
 *   });
 *
 *   <star-rating value="3"></star-rating>
 *
 * Elements that are on the page already come to life now. On a server, and in browsers without adoptedStyleSheets, nothing happens, and
 * people see what is written inside the element. When a page brings the same script twice, the first one counts.
 */
export const defineComposableElement = <P extends Properties = {}, E = {}>(
  tag: string, { properties = {} as P, events: _, formField = false, ...style }: ComposableElementOptions<P, E>, content: (element: ComposableElement<P, E>) => void,
): void => {
  if (typeof customElements === "undefined" || !("adoptedStyleSheets" in document)) return;
  if (customElements.get(tag)) return console.warn(`<${tag}> is defined already, so this one is not used.`);
  checkNames(tag, properties, formField);
  const names = Object.keys(properties);
  const attributes = new Map(names.filter((name) => !isObject(properties[name])).map((name) => [attributeOf(name), name]));

  class OwnElement extends HTMLElement {
    static readonly observedAttributes = [...attributes.keys()];
    static readonly formAssociated = formField;
    readonly #states = new Map(names.map((name) => [name, mutableStateOf<unknown>(properties[name])]));
    readonly #internals = formField ? this.attachInternals() : undefined;
    #composition: Composition | undefined;
    #isUpgraded = false;

    static {
      for (const name of names) {
        Object.defineProperty(this.prototype, name, {
          configurable: true, enumerable: true,
          get(this: OwnElement) { return this.#states.get(name)!.value; },
          set(this: OwnElement, value: unknown) { this.#write(name, value); },
        });
      }
    }
    #write(name: string, value: unknown): void {
      const next = toTypeOf(properties[name], value);
      this.#states.get(name)!.value = next;
      if (name === "value") this.#internals?.setFormValue(typeof next === "boolean" ? (next ? "on" : null) : String(next));
    }

    emit(name: string, detail?: unknown): boolean {
      return this.dispatchEvent(new CustomEvent(name, { detail, bubbles: true, cancelable: true }));
    }
    setCustomValidity(message: string): void {
      this.#internals?.setValidity(message ? { customError: true } : {}, message);
    }

    connectedCallback(): void {
      // It was only moved.
      if (this.#composition) return;
      if (!this.#isUpgraded) this.#upgrade();
      if ("label" in properties && !this.#states.get("label")!.value) this.#write("label", this.#wordsOfLabel());
      this.#composition = renderInShadow(this, () => content(this as unknown as ComposableElement<P, E>), style, formField);
    }
    /** What the page set before this script was there lies in front of the property of the class. */
    #upgrade(): void {
      this.#isUpgraded = true;
      if (formField) this.#write("value", this.#states.get("value")!.value);
      for (const name of names) {
        if (!Object.hasOwn(this, name)) continue;
        const value = (this as Properties)[name];
        delete (this as Properties)[name];
        this.#write(name, value);
      }
    }
    #wordsOfLabel(): string {
      return [...(this.#internals?.labels ?? [])].map((label) => label.textContent!.replace(this.textContent!, "").trim()).join(" ");
    }

    disconnectedCallback(): void {
      queueMicrotask(() => {
        if (this.isConnected) return;
        this.#composition?.dispose();
        this.#composition = undefined;
      });
    }
    /** With this, moveBefore() moves it without a word. */
    connectedMoveCallback(): void {}

    attributeChangedCallback(attribute: string, _before: string | null, value: string | null): void {
      // A <fieldset> can switch it off as well, so the form tells about that one.
      if (!(formField && attribute === "disabled")) this.#write(attributes.get(attribute)!, value);
    }
    formDisabledCallback(isDisabled: boolean): void {
      if ("disabled" in properties) this.#write("disabled", isDisabled);
    }
    formResetCallback(): void { this.#write("value", this.getAttribute("value")); }
    formStateRestoreCallback(value: string): void { this.#write("value", value); }
  }
  customElements.define(tag, OwnElement);
};
