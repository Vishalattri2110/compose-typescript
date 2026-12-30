import {
  BasicText, Column, DisposableEffect, Element, mutableStateOf, remember,
  rememberElementRef,
} from "compose-typescript";
import { defineComposableElement } from "compose-typescript/embed";
import { Rating } from "compose-typescript/ui";

const defineStars = () =>
  defineComposableElement(
    "star-rating",
    {
      properties: { value: 0, max: 5, label: "Rating" },
      events: {} as { rate: number },
      globalStyles: { body: { background: "none" } },
    },
    (element) => {
      Rating({
        label: element.label,
        value: element.value,
        max: element.max,
        onValueChange: (value) => {
          element.value = value;
          element.emit("rate", value);
        },
      });
    },
  );

/** Uses the element as any page can: with its tag, an attribute, and its event. */
const Stars = () => {
  const heard = remember(() => mutableStateOf("Press a star"));
  const page = rememberElementRef();
  DisposableEffect(true, () => {
    defineStars();
    const stars = document.createElement("star-rating");
    stars.setAttribute("value", "3");
    stars.setAttribute("label", "Food");
    stars.addEventListener("rate", (e) => {
      heard.value = `The page heard "rate" with ${(e as CustomEvent).detail}`;
    });
    page.current!.append(stars);
    return () => stars.remove();
  });
  Column(() => {
    Element("div", { ref: page });
    Element("div", { attrs: { role: "status" } }, () => BasicText(heard.value));
  });
};
export default Stars;
