/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Equivalent of `construct.VarInt`: a variable-length unsigned integer
 * encoded with 7 bits per byte; high bit set means "more bytes follow".
 */

import type { BinaryReader } from "./reader.js";
import type { BinaryWriter } from "./writer.js";

/**
 * Reads a VarInt from the reader and returns it as a number.
 *
 * The FLP format does not use VarInts large enough to overflow `number`
 * (used for chunk lengths and similar size markers). We assume the result
 * fits in a safe JS integer.
 */
export function readVarInt(reader: BinaryReader): number {
  let result = 0;
  let mult = 1;
  while (true) {
    const byte = reader.readU8();
    result += (byte & 0x7f) * mult;
    if ((byte & 0x80) === 0) break;
    mult *= 128;
    if (mult > Number.MAX_SAFE_INTEGER) {
      throw new RangeError("readVarInt: value exceeds Number.MAX_SAFE_INTEGER");
    }
  }
  return result;
}

/** Writes a VarInt encoded form of `value` (must be a non-negative integer). */
export function writeVarInt(writer: BinaryWriter, value: number): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new RangeError(`writeVarInt expects non-negative integer; got ${value}`);
  }
  let v = value;
  while (v >= 0x80) {
    writer.writeU8((v & 0x7f) | 0x80);
    v = Math.floor(v / 128);
  }
  writer.writeU8(v & 0x7f);
}

/** Returns the number of bytes that would be used to encode `value`. */
export function varIntSize(value: number): number {
  if (value < 0) throw new RangeError("varIntSize expects non-negative");
  let n = 1;
  let v = Math.floor(value / 128);
  while (v > 0) {
    n++;
    v = Math.floor(v / 128);
  }
  return n;
}
