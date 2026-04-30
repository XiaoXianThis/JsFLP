import { describe, it, expect } from "vitest";
import { BinaryReader } from "../src/binary/reader.js";
import { BinaryWriter } from "../src/binary/writer.js";
import {
  struct,
  optional,
  greedyRange,
  prefixedArray,
  prefixed,
  greedyBytes,
  greedyString,
  bytes,
  u8,
  u16le,
  u32le,
  i32le,
  f32le,
  f64le,
  flag,
  emptyCtx,
  adapter,
  ifCond,
  param,
} from "../src/binary/struct.js";

describe("struct combinator", () => {
  it("parses and builds a simple struct", () => {
    const s = struct({
      a: u8,
      b: u16le,
      c: i32le,
    });
    const w = new BinaryWriter();
    s.build(w, { a: 1, b: 0x0203, c: -1 }, emptyCtx());
    const buf = w.toBytes();
    expect(Array.from(buf)).toEqual([1, 0x03, 0x02, 0xff, 0xff, 0xff, 0xff]);

    const r = new BinaryReader(buf);
    expect(s.parse(r, emptyCtx())).toEqual({ a: 1, b: 0x0203, c: -1 });
    expect(r.eof()).toBe(true);
  });

  it("handles trailing optional fields when data is short", () => {
    const s = struct({
      a: optional(u32le),
      b: optional(u32le),
      c: optional(u32le),
    });
    // Only 4 bytes -> only `a` parses
    const r = new BinaryReader(new Uint8Array([1, 0, 0, 0]));
    const v = s.parse(r, emptyCtx());
    expect(v).toEqual({ a: 1, b: undefined, c: undefined });

    const w = new BinaryWriter();
    s.build(w, v, emptyCtx());
    expect(Array.from(w.toBytes())).toEqual([1, 0, 0, 0]);
  });

  it("greedyBytes consumes the rest", () => {
    const s = struct({
      a: u8,
      rest: greedyBytes,
    });
    const r = new BinaryReader(new Uint8Array([1, 2, 3, 4]));
    const v = s.parse(r, emptyCtx());
    expect(v.a).toBe(1);
    expect(Array.from(v.rest)).toEqual([2, 3, 4]);

    const w = new BinaryWriter();
    s.build(w, v, emptyCtx());
    expect(Array.from(w.toBytes())).toEqual([1, 2, 3, 4]);
  });

  it("greedyRange parses elements until EOF", () => {
    const s = greedyRange(struct({ a: u8, b: u8 }));
    const r = new BinaryReader(new Uint8Array([1, 2, 3, 4, 5, 6]));
    const v = s.parse(r, emptyCtx());
    expect(v).toEqual([
      { a: 1, b: 2 },
      { a: 3, b: 4 },
      { a: 5, b: 6 },
    ]);
  });

  it("prefixedArray reads count then elements", () => {
    const s = prefixedArray(u32le, u16le);
    const w = new BinaryWriter();
    s.build(w, [10, 20, 30], emptyCtx());
    const buf = w.toBytes();
    // 4-byte count + 3 * 2-byte elements
    expect(buf.length).toBe(4 + 3 * 2);

    const r = new BinaryReader(buf);
    expect(s.parse(r, emptyCtx())).toEqual([10, 20, 30]);
  });

  it("prefixed: writes length then content", () => {
    const inner = greedyString("ascii");
    const s = prefixed(u32le, inner);
    const w = new BinaryWriter();
    s.build(w, "hi", emptyCtx());
    // 4-byte length(2) + "hi"
    expect(Array.from(w.toBytes())).toEqual([2, 0, 0, 0, 0x68, 0x69]);
  });

  it("ifCond gates a field by external param", () => {
    const s = struct({
      a: u8,
      b: ifCond((ctx) => Boolean(param(ctx, "withB")), u32le),
    });
    const r = new BinaryReader(new Uint8Array([1, 0xaa, 0, 0, 0]));
    const v = s.parse(r, { params: { withB: true } });
    expect(v).toEqual({ a: 1, b: 0xaa });

    const r2 = new BinaryReader(new Uint8Array([1]));
    const v2 = s.parse(r2, { params: { withB: false } });
    expect(v2).toEqual({ a: 1, b: undefined });
  });

  it("adapter wraps inner schema with decode/encode", () => {
    const fourByteBool = adapter<number, boolean>(
      u32le,
      (i) => Boolean(i),
      (b) => (b ? 1 : 0),
    );
    const w = new BinaryWriter();
    fourByteBool.build(w, true, emptyCtx());
    expect(Array.from(w.toBytes())).toEqual([1, 0, 0, 0]);
    expect(fourByteBool.parse(new BinaryReader(w.toBytes()), emptyCtx())).toBe(true);
  });

  it("flag", () => {
    const w = new BinaryWriter();
    flag.build(w, true, emptyCtx());
    flag.build(w, false, emptyCtx());
    expect(Array.from(w.toBytes())).toEqual([1, 0]);
  });

  it("f32 and f64", () => {
    const w = new BinaryWriter();
    f32le.build(w, 1.5, emptyCtx());
    f64le.build(w, Math.PI, emptyCtx());
    const r = new BinaryReader(w.toBytes());
    expect(f32le.parse(r, emptyCtx())).toBeCloseTo(1.5);
    expect(f64le.parse(r, emptyCtx())).toBeCloseTo(Math.PI);
  });

  it("bytes(n) requires exact length on build", () => {
    expect(() =>
      bytes(3).build(new BinaryWriter(), new Uint8Array([1, 2]), emptyCtx()),
    ).toThrow();
  });
});
