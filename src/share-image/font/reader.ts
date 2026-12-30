/** Reads numbers from a table one after the other. Beyond its end it throws a RangeError, so a broken file cannot make it run on. */
export class Reader {
  private readonly view: DataView;
  constructor(readonly bytes: Uint8Array, public at = 0) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get length(): number { return this.bytes.length; }
  get isAtEnd(): boolean { return this.at >= this.bytes.length; }
  u8(): number { return this.view.getUint8(this.at++); }
  i8(): number { return this.view.getInt8(this.at++); }
  u16(): number { return this.view.getUint16((this.at += 2) - 2); }
  i16(): number { return this.view.getInt16((this.at += 2) - 2); }
  u32(): number { return this.view.getUint32((this.at += 4) - 4); }
  f16(): number { return this.i16() / 16384; }
  text(length: number): string { return String.fromCharCode(...this.take(length)); }
  u16At(at: number): number { return this.view.getUint16(at); }
  i16At(at: number): number { return this.view.getInt16(at); }
  u32At(at: number): number { return this.view.getUint32(at); }
  take(length: number): Uint8Array {
    if (length < 0 || this.at + length > this.bytes.length) throw new RangeError("beyond the end");
    return this.bytes.subarray(this.at, (this.at += length));
  }
  from(at: number): Reader { return new Reader(this.bytes, at); }
  /** Numbers of one to five bytes, seven bits in each. */
  base128(): number {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = this.u8();
      value = value * 128 + (byte & 127);
      if (byte < 128) return value;
    }
    throw new RangeError("a number is too long");
  }
  /** Small numbers in one byte, others in two or three. */
  u255(): number {
    const code = this.u8();
    if (code === 253) return this.u16();
    if (code === 254) return this.u8() + 506;
    if (code === 255) return this.u8() + 253;
    return code;
  }
}
