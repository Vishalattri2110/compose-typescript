/**
 * What went wrong, for the answer that a person gets:
 * "type" cannot be read here, "broken" file, "size" more bytes or pixels than allowed, "time" took too long, "memory", "busy" too many are waiting.
 */
export class PictureError extends Error {
  constructor(kind, message, options) {
    super(message, options);
    this.name = "PictureError";
    this.kind = kind;
  }
}

/** Errors lose their class on the way out of a worker. */
export const toPlainError = (error) => ({ kind: error?.kind ?? "broken", message: String(error?.message ?? error) });
export const fromPlainError = ({ kind, message }) => new PictureError(kind, message);
