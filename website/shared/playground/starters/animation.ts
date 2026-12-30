import { Box, Column, Modifier, animateDpAsState, animateFloatAsState, mutableStateOf, remember, spring } from "compose-typescript";
import { Button, Colors, Shapes, Slider, Text } from "compose-typescript/ui";

const Marble = () => {
  const isRight = remember(() => mutableStateOf(false));
  const bounce = remember(() => mutableStateOf(60));

  const motion = spring({ dampingRatio: 1 - bounce.value / 125, stiffness: 180 });
  const x = animateDpAsState(isRight.value ? 200 : 0, { animationSpec: motion });
  const turn = animateFloatAsState(isRight.value ? 180 : 0, { animationSpec: motion });

  Column({ horizontalAlignment: "stretch", modifier: Modifier.widthIn({ max: 280 }).css({ gap: "24px" }) }, () => {
    Box({
      // The values are read in here, so no composable runs while it moves.
      modifier: Modifier.size(56).background(Colors.primary).borderRadius(Shapes.small)
        .graphicsLayer(() => ({ translationX: x.value, rotationZ: turn.value })),
    });
    Slider({ label: "Bounce", value: bounce.value, valueText: (value) => `${value}%`, onValueChange: (value) => { bounce.value = value; } });
    Button({ onClick: () => { isRight.value = !isRight.value; } }, () => Text("Push it"));
  });
};

export default Marble;
