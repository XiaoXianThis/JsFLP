/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Numeric / value adapters used by struct event schemas. Direct ports of
 * `pyflp/_adapters.py`.
 */

import { adapter, u32le, u16le, i32le, fixedArray, type Schema } from "./binary/struct.js";
import { MusicalTime } from "./types.js";

/**
 * Map an integer schema to a string label using a key→label dictionary.
 * Mirrors `c.Enum(intSchema, A=0, B=1, ...)` behaviour from construct.
 */
export function enumString(
  inner: Schema<number>,
  mapping: Record<string, number>,
): Schema<string> {
  const intToStr = new Map<number, string>();
  for (const [k, v] of Object.entries(mapping)) intToStr.set(v, k);
  return adapter<number, string>(
    inner,
    (i) => intToStr.get(i) ?? String(i),
    (s) => {
      if (!(s in mapping)) throw new Error(`enumString: unknown label ${s}`);
      return mapping[s]!;
    },
  );
}

/** Boolean stored as a 4-byte little-endian integer. */
export const fourByteBool: Schema<boolean> = adapter<number, boolean>(
  u32le,
  (i) => Boolean(i),
  (b) => (b ? 1 : 0),
);

/** A 2-element `Int32ul[2]` represented as `[number, number]`. */
export function list2TupleInt32ul(): Schema<[number, number]> {
  return adapter<number[], [number, number]>(
    fixedArray(u32le, 2),
    (a) => [a[0]!, a[1]!],
    (t) => [t[0], t[1]],
  );
}

/** A 2-element `Int16ul[2]` represented as `[number, number]`. */
export function list2TupleInt16ul(): Schema<[number, number]> {
  return adapter<number[], [number, number]>(
    fixedArray(u16le, 2),
    (a) => [a[0]!, a[1]!],
    (t) => [t[0], t[1]],
  );
}

/** A 2-element `Int32sl[2]` represented as `[number, number]`. */
export function list2TupleInt32sl(): Schema<[number, number]> {
  return adapter<number[], [number, number]>(
    fixedArray(i32le, 2),
    (a) => [a[0]!, a[1]!],
    (t) => [t[0], t[1]],
  );
}

/**
 * Linear musical-time encoding used by `Time stretching`:
 * - `bars * 768 + beats * 48 + ticks * 0.2` (encoded value)
 */
export const linearMusical: Schema<MusicalTime> = adapter<number, MusicalTime>(
  u32le,
  (n) => {
    const bars = Math.trunc(n / 768);
    const remainder1 = n % 768;
    const beats = Math.trunc(remainder1 / 48);
    const ticks = (remainder1 % 48) * 5;
    return new MusicalTime(bars, beats, ticks);
  },
  (mt) => mt.bars * 768 + mt.beats * 48 + Math.trunc(mt.ticks * 0.2),
);

/**
 * `value = 2 ** (encoded / factor)` and `encoded = factor * log2(value)`.
 */
export function log2Adapter(factor: number): Schema<number> {
  return adapter<number, number>(
    i32le,
    (i) => Math.pow(2, i / factor),
    (v) => Math.trunc(factor * Math.log2(v)),
  );
}

/**
 * LogNormal: `[encoded, 63]` <-> float in `[0.0, 1.0]`.
 *
 * - decode: 0 if first byte is 0, else `clamp(2 ** (i/4096) / 32768)` in [0,1]
 * - encode: `[clamp(int(4096 * (log2(v) + 15)), lo, hi), 63]`
 */
export function logNormal(bounds: [number, number]): Schema<number> {
  const [lo, hi] = bounds;
  return adapter<number[], number>(
    fixedArray(u16le, 2),
    (arr) => {
      if (arr[0] === 0) return 0.0;
      if (arr[1] !== 63) {
        throw new Error(`Not a LogNormal, 2nd int must be 63; not ${arr[1]}`);
      }
      const v = Math.pow(2, arr[0]! / 4096) / 32768;
      return Math.max(0.0, Math.min(1.0, v));
    },
    (v) => {
      if (v < 0.0 || v > 1.0) {
        throw new RangeError(`Expected a value between 0.0 to 1.0; got ${v}`);
      }
      if (v === 0) return [0, 0];
      const raw = Math.trunc(4096 * (Math.log2(v) + 15));
      const clamped = Math.max(lo, Math.min(hi, raw));
      return [clamped, 63];
    },
  );
}
