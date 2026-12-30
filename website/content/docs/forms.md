---
title: Forms
description: Values, rules, errors, and sending in one object. It works with any fields, with a look or without one.
---
`rememberFormState()` keeps what people type, says what is wrong, and sends it.

```ts
const SignUp = () => {
  const form = rememberFormState({
    initial: { email: "", agreed: false },
    rules: {
      email: [Rules.required("We need this to answer you."), Rules.email("This is not an email address.")],
      agreed: Rules.required("Please agree first."),
    },
    errorSummary: (errors) => `${errors.length} fields need another look.`,
    onSubmit: async (values) => {
      const answer = await api.signUp(values);
      if (answer.isTaken) return { errors: { email: "This address is taken." } };
    },
  });
  Form({ state: form, label: "Sign up" }, () => {
    TextField({ label: "Email", type: "email", ...form.field("email") });
    Checkbox({ label: "I agree", ...form.field("agreed") });
    Button({ type: "submit", loading: form.isSubmitting }, () => Text("Sign up"));
  });
  if (form.error) Text(form.error);
};
```

For one field, such as a search, `mutableStateOf` is enough. The page about [text fields](ui:/components/text-field) has a form that you can try.

## Fields

`form.field("email")` gives everything that a component needs: the value, the function that changes it, the error, and the name. Values that are true or false come as `checked` and `onCheckedChange`, all others as `value` and `onValueChange`. TypeScript knows the paths, and complains about a field that is not in `initial`.

`form.info("email")` tells more, such as `isTouched` and `isChecking`. `form.set("email", "")` changes a value from code.

## When errors show

An error shows once somebody has left the field, and then follows every change. Sending shows all of them. With `showErrors: "change"` they show earlier, and with `"submit"` not before the form is sent.

## Rules

A rule is a function that gives a text, or `null` when all is well. It runs again when anything it depends on changes.

```ts
const afterStart: Rule<string, { start: string; end: string }> = (end, { values }) => (end < values.start ? "This is before the start." : null);
```

| Rule | Checks |
|---|---|
| `Rules.required(text)` | that something was given. A checkbox has to be on |
| `Rules.length({ min, max }, text)` | how many characters, or how many items in a list |
| `Rules.range({ min, max }, text)` | a number, or a text with a number in it |
| `Rules.pattern(/\d{5}/, text)` | that the whole text fits |
| `Rules.email(text)` | an email address |
| `Rules.matches("password", text)` | that it is the same as the field next to it |
| `Rules.async(check)` | whatever a server knows |

An [editor](/docs/editor#in-a-form) gives its text as JSON, so its length has a rule of its own, `EditorRules.length()`.

All but `required` accept an empty field, so a field that may stay empty needs nothing else. A text can be a function, for apps whose language can change: `() => getString(locale, "required")`.

`Rules.async()` waits until people pause, runs after the other rules are fine, and drops an answer that comes too late.

```ts
const name = [
  Rules.required("What should we call you?"),
  Rules.async(async (value, { signal }) => ((await api.isTaken(value, signal)) ? "This name is taken." : null)),
];
```

## Lists

```ts
interface Phone { number: string }

const Phones = () => {
  const form = rememberFormState({
    initial: { phones: [] as Phone[] },
    rules: { "phones.*.number": Rules.required("Fill in the number.") },
  });
  const phones = form.list("phones");
  Column({ modifier: Modifier.then(keepFocusInside()) }, () => {
    for (const phone of phones.items) key(phone.id, () => {
      TextField({ label: "Phone", ...phone.field("number") });
      Button({ variant: "text", onClick: () => phone.remove() }, () => Text("Remove"));
    });
  });
  Button({ onClick: () => phones.add({ number: "" }) }, () => Text("Add a phone"));
};
```

`phone.remove()` and `phone.moveTo(0)` take errors along. `keepFocusInside()` keeps the focus in the list when the row that had it goes away. For a part of a form, such as an address, pass `form.at("address")` to a composable.

## Several steps

`validate()` takes the fields of a step. It shows what is wrong with them, waits for their async rules, and says whether people can go on. Fields that nobody has seen yet stay quiet.

```ts
const Order = () => {
  const step = remember(() => mutableStateOf(0));
  const form = rememberFormState({
    initial: { name: "", address: { city: "" }, note: "" },
    rules: { name: Rules.required("Who gets it?"), "address.city": Rules.required("Where to?") },
    onSubmit: (values) => console.log(values),
  });
  const next = async () => {
    if (await form.validate(["name", "address"])) step.value++;
  };
  Button({ onClick: next }, () => Text("Continue"));
};
```

A path stands for everything in it, so `"address"` includes `"address.city"`. [Stepper](ui:/components/stepper) shows where people are.

## Schemas

`schema` takes any library that follows [Standard Schema](https://standardschema.dev), such as Zod or Valibot. `onSubmit` then gets what the schema makes of the values.

> This was tested with a schema written by hand that follows the specification, and not with the libraries themselves.

## In a ViewModel

```ts
class ProfileViewModel extends ViewModel {
  readonly form = new FormState({
    initial: { name: "" },
    rules: { name: Rules.required("Fill in your name.") },
    onSubmit: (values) => api.save(values),
    scope: this.viewModelScope,
  });
}
```

## Keep it, and ask before leaving

`saveable: true` brings the values back after a reload and with the back button. They are not encrypted, so leave out what is secret: `saveable: { except: ["password"] }`.

`rememberUnsavedChangesBlocker(form)` holds people back while something is not saved.

```ts
const LeaveQuestion = (form: FormState<{ name: string }>) => {
  const blocker = rememberUnsavedChangesBlocker(form);
  AlertDialog({
    open: blocker.pending !== null, title: "Leave without saving?", confirmLabel: "Leave", dismissLabel: "Stay",
    onConfirm: blocker.proceed, onDismissRequest: blocker.stay,
  });
};
```

## Sent to the page itself

A page that is [made for every request](/docs/rendering#pages-per-request) can take its form itself. There is no API to write, and the form works without JavaScript too, for example while the script is still on its way.

```ts src/pages/contact.ts
import { Form, Rules, formAction, redirect, rememberPageForm } from "compose-typescript";
import { Button, Text, TextArea, TextField } from "compose-typescript/ui";
import { isBlocked, sendMail } from "../server/mail.ts";

export const rendering = "server";

const contact = {
  initial: { email: "", message: "" },
  rules: {
    email: [Rules.required("We need this to answer you."), Rules.email("This is not an email address.")],
    message: Rules.required("What is it about?"),
  },
};

export const actions = {
  send: formAction(contact, async (values) => {
    if (await isBlocked(values.email)) return { errors: { email: "We cannot write to this address." } };
    await sendMail(values);
    redirect("/contact/thanks");
  }),
};

const ContactPage = () => {
  const form = rememberPageForm("send", contact, { failed: "That did not work. Please try again." });
  Form({ state: form, label: "Contact" }, () => {
    TextField({ label: "Email", type: "email", ...form.field("email") });
    TextArea({ label: "Message", ...form.field("message") });
    if (form.error) Text(form.error, { as: "p" });
    Button({ type: "submit", loading: form.isSubmitting }, () => Text("Send"));
  });
};
export default ContactPage;
```

- `contact` is used on both sides. The browser checks it while people type, and the server checks it again, because anyone can send anything.
- `actions` never gets into the browser, and neither does what only it imports. A page can have several forms, each with a name of its own.
- The action gives back `{ errors }`, like `onSubmit`. It also gets what `load()` gets: `cookies`, `request`, `params`, and `locale`.
- `redirect()` leads to another page. Without it, `load()` runs again, and the form begins anew.
- `rememberPageForm` gives a form like the one above, so everything on this page works with it. `saveable: true` keeps what was typed until the form is sent, without the secrets below.

| | Without JavaScript | With JavaScript |
|---|---|---|
| Something is wrong | The page comes back with the errors, and with what was typed | The errors appear at the fields |
| All is well | A new page | The page stays, or the router goes on |
| The server fails | The error screen of the app | The text of `failed` |

**Values.** A browser only sends names and texts. What they become depends on `initial`: begin with a number for a number, with `false` for a checkbox, and with a list for several. A number that is left empty is `NaN`, so ask for it with `Rules.required`. What `initial` does not have is dropped. For lists that begin empty, check the items with a `schema`.

**Secrets.** Fields with "password" in their name never come back in the HTML. Name others in `except: ["pin"]`. Files do not come back either.

**Size.** A form may have 1 MB with its files. `maxBytes` allows more. For large files, use an [upload](/docs/files).

**Other websites** cannot send this form for a visitor. The server refuses what a browser sends from elsewhere. Behind a proxy it has to know its own address, so set `ORIGIN`.

**Messages in several languages:** `formAction(({ locale }) => contactIn(locale), ...)`, and the same function in the page.

> Without JavaScript, `SearchableSelect`, `MultiSelect`, `NumberStepper`, and calendars keep the value that they begin with, and in Compose Material `Select`, `Autocomplete`, and `NumberField` too. Text fields, `Checkbox`, `Switch`, `RadioGroup`, `Select`, `Slider`, `Rating`, and the date and time fields can be changed. Do not switch off the button while something is missing, because nothing would switch it on again.

## Good to know

- Return `{ errors }` from `onSubmit` for what the server found. Any other answer counts as saved.
- An error for a path that no field has ends up in `form.error`, so show that too.
- The second argument of `onSubmit` has `changes` with only what changed, for a PATCH request, and a `signal`.
- `form.reset()` goes back to the beginning. `form.reset(values)` begins with others, such as those that were just loaded.
