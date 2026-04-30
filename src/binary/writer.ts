/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 */

/**
 * Little-endian binary writer producing a Uint8Array. Uses an internal
 * dynamically-grown buffer.
 */
export class BinaryWriter {
  private buffer: Uint8Array;
  private view: DataView;
  private cursor = 0;

  constructor(initialCapacity = 256) {
    this.buffer = new Uint8Array(initialCapacity);
    this.view = new DataView(this.buffer.buffer, this.buffer.byteOffset, this.buffer.byteLength);
  }

  get length(): number {
    return this.cursor;
  }

  private ensure(n: number): void {
    if (this.cursor + n <= this.buffer.byteLength) return;
    let cap = this.buffer.byteLength;
    while (cap < this.cursor + n) cap = cap === 0 ? 16 : cap * 2;
    const next = new Uint8Array(cap);
    next.set(this.buffer.subarray(0, this.cursor));
    this.buffer = next;
    this.view = new DataView(this.buffer.buffer, this.buffer.byteOffset, this.buffer.byteLength);
  }

  writeU8(v: number): void {
    this.ensure(1);
    this.view.setUint8(this.cursor++, v & 0xff);
  }
  writeI8(v: number): void {
    this.ensure(1);
    this.view.setInt8(this.cursor++, v);
  }
  writeU16(v: number): void {
    this.ensure(2);
    this.view.setUint16(this.cursor, v & 0xffff, true);
    this.cursor += 2;
  }
  writeI16(v: number): void {
    this.ensure(2);
    this.view.setInt16(this.cursor, v, true);
    this.cursor += 2;
  }
  writeU32(v: number): void {
    this.ensure(4);
    this.view.setUint32(this.cursor, v >>> 0, true);
    this.cursor += 4;
  }
  writeI32(v: number): void {
    this.ensure(4);
    this.view.setInt32(this.cursor, v | 0, true);
    this.cursor += 4;
  }
  writeU64(v: bigint): void {
    this.ensure(8);
    this.view.setBigUint64(this.cursor, v, true);
    this.cursor += 8;
  }
  writeI64(v: bigint): void {
    this.ensure(8);
    this.view.setBigInt64(this.cursor, v, true);
    this.cursor += 8;
  }
  writeF32(v: number): void {
    this.ensure(4);
    this.view.setFloat32(this.cursor, v, true);
    this.cursor += 4;
  }
  writeF64(v: number): void {
    this.ensure(8);
    this.view.setFloat64(this.cursor, v, true);
    this.cursor += 8;
  }

  writeBytes(bytes: Uint8Array): void {
    this.ensure(bytes.byteLength);
    this.buffer.set(bytes, this.cursor);
    this.cursor += bytes.byteLength;
  }

  /** Returns a fresh, exact-sized copy of written bytes. */
  toBytes(): Uint8Array {
    return this.buffer.slice(0, this.cursor);
  }
}
