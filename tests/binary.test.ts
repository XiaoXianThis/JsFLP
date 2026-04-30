import { describe, it, expect } from "vitest";
import { BinaryReader } from "../src/binary/reader.js";
import { BinaryWriter } from "../src/binary/writer.js";
import { readVarInt, writeVarInt, varIntSize } from "../src/binary/varint.js";
import { decodeAscii, encodeAscii, decodeUtf16Le, encodeUtf16Le } from "../src/binary/strings.js";

describe("BinaryReader / BinaryWriter", () => {
  it("round-trips primitive integers little-endian", () => {
    const w = new BinaryWriter();
    w.writeU8(0xab);
    w.writeI8(-1);
    w.writeU16(0xbeef);
    w.writeI16(-12345);
    w.writeU32(0xdeadbeef);
    w.writeI32(-2147483648);
    w.writeF32(1.5);
    w.writeF64(Math.PI);
    w.writeU64(0x1122334455667788n);
    w.writeI64(-9_000_000_000n);

    const r = new BinaryReader(w.toBytes());
    expect(r.readU8()).toBe(0xab);
    expect(r.readI8()).toBe(-1);
    expect(r.readU16()).toBe(0xbeef);
    expect(r.readI16()).toBe(-12345);
    expect(r.readU32()).toBe(0xdeadbeef);
    expect(r.readI32()).toBe(-2147483648);
    expect(r.readF32()).toBeCloseTo(1.5);
    expect(r.readF64()).toBeCloseTo(Math.PI);
    expect(r.readU64()).toBe(0x1122334455667788n);
    expect(r.readI64()).toBe(-9_000_000_000n);
    expect(r.eof()).toBe(true);
  });

  it("supports seek/tell/eof/remaining", () => {
    const r = new BinaryReader(new Uint8Array([1, 2, 3, 4]));
    expect(r.tell()).toBe(0);
    expect(r.remaining()).toBe(4);
    r.readU8();
    expect(r.tell()).toBe(1);
    r.seek(3);
    expect(r.tell()).toBe(3);
    expect(r.remaining()).toBe(1);
    r.readU8();
    expect(r.eof()).toBe(true);
  });

  it("readBytes / readGreedyBytes", () => {
    const r = new BinaryReader(new Uint8Array([1, 2, 3, 4, 5]));
    const a = r.readBytes(2);
    expect(Array.from(a)).toEqual([1, 2]);
    const rest = r.readGreedyBytes();
    expect(Array.from(rest)).toEqual([3, 4, 5]);
    expect(r.eof()).toBe(true);
  });

  it("throws when reading out of bounds", () => {
    const r = new BinaryReader(new Uint8Array([1]));
    r.readU8();
    expect(() => r.readU8()).toThrow(RangeError);
  });
});

describe("VarInt", () => {
  it("encodes 0..127 as a single byte", () => {
    for (const v of [0, 1, 63, 127]) {
      const w = new BinaryWriter();
      writeVarInt(w, v);
      const bytes = w.toBytes();
      expect(bytes.length).toBe(1);
      expect(bytes[0]).toBe(v);
      expect(varIntSize(v)).toBe(1);
    }
  });

  it("round-trips multi-byte values", () => {
    const cases = [128, 255, 16383, 16384, 1_000_000, 100_000_000];
    for (const v of cases) {
      const w = new BinaryWriter();
      writeVarInt(w, v);
      const bytes = w.toBytes();
      expect(bytes.length).toBe(varIntSize(v));
      const r = new BinaryReader(bytes);
      expect(readVarInt(r)).toBe(v);
      expect(r.eof()).toBe(true);
    }
  });

  it("rejects negative values on write", () => {
    const w = new BinaryWriter();
    expect(() => writeVarInt(w, -1)).toThrow(RangeError);
  });
});

describe("string codecs", () => {
  it("ASCII round-trip", () => {
    const s = "Hello, FL Studio!";
    const enc = encodeAscii(s);
    expect(decodeAscii(enc)).toBe(s);
  });

  it("UTF-16-LE round-trip with non-ASCII", () => {
    const s = "Tëst Ž音乐 🎹"; // includes BMP chars; surrogate pairs not validated here
    const enc = encodeUtf16Le(s);
    expect(decodeUtf16Le(enc)).toBe(s);
  });

  it("UTF-16-LE encodes 2 bytes per BMP char", () => {
    const enc = encodeUtf16Le("AB");
    expect(Array.from(enc)).toEqual([0x41, 0x00, 0x42, 0x00]);
  });
});
