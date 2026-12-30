import { Modifier, mutableStateListOf, mutableStateOf, remember } from "compose-typescript";
import { Button, Checkbox, Paper, Stack, TextField, Typography } from "compose-typescript/material";

const Tasks = () => {
  const text = remember(() => mutableStateOf(""));
  const tasks = remember(() => mutableStateListOf("Water the plants", "Call the bank"));

  const add = () => {
    if (!text.value.trim()) return;
    tasks.push(text.value.trim());
    text.value = "";
  };

  Paper({ elevation: 3, modifier: Modifier.padding(24).widthIn({ max: 440 }) }, () => {
    Stack({ spacing: 2 }, () => {
      Typography("Today", { variant: "h5" });
      for (const task of tasks) Checkbox({ label: task, checked: false, onCheckedChange: () => tasks.remove(task) });
      TextField({ label: "New task", value: text.value, onValueChange: (value) => { text.value = value; } });
      Button({ variant: "contained", onClick: add }, () => Typography("Add"));
    });
  });
};

export default Tasks;
