/** Something in the composable cannot be drawn. It is always an error, because a picture that is wrong is seen by everybody but its author. */
export class CannotDraw extends Error {
  constructor(what: string) {
    super(`Share image: ${what}`);
    this.name = "CannotDraw";
  }
}
