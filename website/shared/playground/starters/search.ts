import { AnimatedItems, Column, Modifier, derivedStateOf, mutableStateOf, remember } from "compose-typescript";
import { Card, Colors, Text, TextField, Typography } from "compose-typescript/ui";

interface Mountain { name: string; island: string; height: number }

const MOUNTAINS: Mountain[] = [
  { name: "Kerinci", island: "Sumatra", height: 3805 },
  { name: "Rinjani", island: "Lombok", height: 3726 },
  { name: "Semeru", island: "Java", height: 3676 },
  { name: "Slamet", island: "Java", height: 3428 },
  { name: "Agung", island: "Bali", height: 3142 },
  { name: "Tambora", island: "Sumbawa", height: 2722 },
];

const Mountains = () => {
  const query = remember(() => mutableStateOf(""));
  const found = remember(() => derivedStateOf(() => {
    const words = query.value.trim().toLowerCase();
    return MOUNTAINS.filter(({ name, island }) => `${name} ${island}`.toLowerCase().includes(words));
  }));

  Column({ horizontalAlignment: "stretch", modifier: Modifier.widthIn({ max: 480 }).css({ gap: "16px" }) }, () => {
    TextField({ label: "Mountain or island", type: "search", value: query.value, onValueChange: (text) => { query.value = text; } });
    Text(`${found.value.length} of ${MOUNTAINS.length}`, { color: Colors.muted, modifier: Modifier.semantics({ role: "status" }) });
    Column({ horizontalAlignment: "stretch", modifier: Modifier.css({ gap: "10px" }) }, () => {
      AnimatedItems(found.value, { key: (mountain) => mountain.name }, (mountain) => {
        Card({ horizontalAlignment: "stretch" }, () => {
          Text(mountain.name, { style: Typography.title });
          Text(`${mountain.island}, ${mountain.height} m`);
        });
      });
    });
  });
};

export default Mountains;
