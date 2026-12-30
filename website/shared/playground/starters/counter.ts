import { Arrangement, Row, mutableStateOf, remember } from "compose-typescript";
import { Button, Text } from "compose-typescript/ui";

const Counter = () => {
  const count = remember(() => mutableStateOf(0));

  Row({ horizontalArrangement: Arrangement.spacedBy(16), verticalAlignment: "center" }, () => {
    Button({ onClick: () => count.value++ }, () => Text("Add one"));
    Text(`Pressed ${count.value} times`);
  });
};

export default Counter;
