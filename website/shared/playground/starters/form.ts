import { Column, Form, Modifier, Rules, mutableStateOf, remember, rememberFormState } from "compose-typescript";
import { Button, Checkbox, Text, TextField } from "compose-typescript/ui";

const SignUp = () => {
  const welcome = remember(() => mutableStateOf(""));
  const form = rememberFormState({
    initial: { name: "", email: "", news: false },
    rules: {
      name: Rules.required("What should we call you?"),
      email: [Rules.required("We need this to answer you."), Rules.email("This is not an email address.")],
    },
    errorSummary: (errors) => `${errors.length} fields need another look.`,
    onSubmit: async (values) => {
      // There is no server here, so this only waits.
      await new Promise((done) => setTimeout(done, 800));
      console.log("sent", values);
      welcome.value = `Hello ${values.name}, a mail is on its way.`;
    },
  });

  Form({ state: form, label: "Sign up", modifier: Modifier.widthIn({ max: 420 }) }, () => {
    Column({ horizontalAlignment: "stretch", modifier: Modifier.css({ gap: "18px" }) }, () => {
      TextField({ label: "Name", ...form.field("name") });
      TextField({ label: "Email", type: "email", ...form.field("email") });
      Checkbox({ label: "Send me news", ...form.field("news") });
      Button({ type: "submit", loading: form.isSubmitting, loadingLabel: "Sending" }, () => Text("Sign up"));
      Text(welcome.value, { as: "p" });
    });
  });
};

export default SignUp;
