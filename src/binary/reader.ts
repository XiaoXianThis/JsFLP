/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 */

/**
 * Little-endian binary reader over a Uint8Array, with cursor tracking.
 * All multi-byte numeric reads are little-endian (FLP file format convention).
 */
export class BinaryReader {
  private readonly view: DataView;
  private cursor = 0;

  constructor(public readonly buffer: Uint8Array) {
    this.view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  }

  get length(): number {
    return this.buffer.byteLength;
  }

  tell(): number {
    return this.cursor;
  }

  seek(offset: number): void {
    if (offset < 0 || offset > this.length) {
      throw new RangeError(`seek out of bounds: ${offset} (length ${this.length})`);
    }
    this.cursor = offset;
  }

  eof(): boolean {
    return this.cursor >= this.length;
  }

  remaining(): number {
    return this.length - this.cursor;
  }

  private check(n: number): void {
    if (this.cursor + n > this.length) {
      throw new RangeError(
        `BinaryReader: tried to read ${n} byte(s) at offset ${this.cursor}, but only ${this.length - this.cursor} remaining`,
      );
    }
  }

  readU8(): number {
    this.check(1);
    return this.view.getUint8(this.cursor++);
  }
  readI8(): number {
    this.check(1);
    return this.view.getInt8(this.cursor++);
  }
  readU16(): number {
    this.check(2);
    const v = this.view.getUint16(this.cursor, true);
    this.cursor += 2;
    return v;
  }
  readI16(): number {
    this.check(2);
    const v = this.view.getInt16(this.cursor, true);
    this.cursor += 2;
    return v;
  }
  readU32(): number {
    this.check(4);
    const v = this.view.getUint32(this.cursor, true);
    this.cursor += 4;
    return v;
  }
  readI32(): number {
    this.check(4);
    const v = this.view.getInt32(this.cursor, true);
    this.cursor += 4;
    return v;
  }
  readU64(): bigint {
    this.check(8);
    const v = this.view.getBigUint64(this.cursor, true);
    this.cursor += 8;
    return v;
  }
  readI64(): bigint {
    this.check(8);
    const v = this.view.getBigInt64(this.cursor, true);
    this.cursor += 8;
    return v;
  }
  readF32(): number {
    this.check(4);
    const v = this.view.getFloat32(this.cursor, true);
    this.cursor += 4;
    return v;
  }
  readF64(): number {
    this.check(8);
    const v = this.view.getFloat64(this.cursor, true);
    this.cursor += 8;
    return v;
  }

  readBytes(n: number): Uint8Array {
    this.check(n);
    const out = this.buffer.slice(this.cursor, this.cursor + n);
    this.cursor += n;
    return out;
  }

  /** Reads all remaining bytes from the cursor to the end. */
  readGreedyBytes(): Uint8Array {
    const out = this.buffer.slice(this.cursor, this.length);
    this.cursor = this.length;
    return out;
  }

  /** Peek without advancing the cursor. */
  peekU8(): number {
    this.check(1);
    return this.view.getUint8(this.cursor);
  }
}
