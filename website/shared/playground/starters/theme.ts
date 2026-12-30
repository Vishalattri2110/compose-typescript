import { Modifier, Row, mutableStateOf, remember } from "compose-typescript";
import { Button, Card, Colors, ComposeUiTheme, SegmentedButton, SingleChoiceSegmentedButtonRow, Slider, Switch, Text, Typography } from "compose-typescript/ui";

const ACCENTS = { Teal: "#0f766e", Plum: "#86198f", Gold: "#facc15" };
type Accent = keyof typeof ACCENTS;

const ThemedCard = () => {
  const accent = remember(() => mutableStateOf<Accent>("Teal"));
  const isDark = remember(() => mutableStateOf(false));
  const volume = remember(() => mutableStateOf(60));

  // Everything inside takes these values. The text on the accent is worked out, so it can be read on each of them.
  ComposeUiTheme({ mode: isDark.value ? "dark" : "light", colors: { primary: ACCENTS[accent.value] }, corners: { medium: 20 } }, () => {
    Card({ horizontalAlignment: "stretch", modifier: Modifier.widthIn({ max: 420 }).css({ gap: "20px" }) }, () => {
      Text("One theme, three accents", { as: "h1", style: Typography.title });
      SingleChoiceSegmentedButtonRow({ label: "Accent" }, () => {
        for (const name of Object.keys(ACCENTS) as Accent[]) {
          SegmentedButton({ selected: accent.value === name, onClick: () => { accent.value = name; } }, () => Text(name));
        }
      });
      Switch({ label: "Dark", checked: isDark.value, onCheckedChange: (on) => { isDark.value = on; } });
      Slider({ label: "Volume", value: volume.value, onValueChange: (value) => { volume.value = value; } });
      Row({ modifier: Modifier.css({ gap: "12px" }) }, () => {
        Button({ onClick: () => {} }, () => Text("Save"));
        Button({ variant: "outlined", onClick: () => {} }, () => Text("Cancel", { color: Colors.onSurface }));
      });
    });
  });
};

export default ThemedCard;
