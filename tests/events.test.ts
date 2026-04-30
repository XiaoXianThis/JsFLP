import { describe, it, expect } from "vitest";
import {
  AsciiEvent,
  BoolEvent,
  ColorEvent,
  EventTree,
  I32Event,
  U8Event,
  U16Event,
  U32Event,
  U16TupleEvent,
  UnicodeEvent,
  UnknownDataEvent,
  WORD,
  DWORD,
  IndexedEvent,
} from "../src/events.js";
import { EventIDOutOfRange, InvalidEventChunkSize } from "../src/exceptions.js";
import { RGBA } from "../src/types.js";

// Mirrors pyflp/tests/test_events.py
describe("events: id range / chunk size validation", () => {
  it("U8Event rejects ids in word range", () => {
    expect(() => new U8Event(WORD, new Uint8Array([0]))).toThrow(EventIDOutOfRange);
  });

  it("U8Event rejects wrong chunk size", () => {
    expect(() => new U8Event(0, new Uint8Array([1, 2]))).toThrow(InvalidEventChunkSize);
  });

  it("AsciiEvent rejects out-of-range id (BYTE area)", () => {
    expect(() => new AsciiEvent(0, new TextEncoder().encode("text"))).toThrow(EventIDOutOfRange);
  });
});

describe("events: round-trip primitives", () => {
  it("BoolEvent", () => {
    const e = new BoolEvent(0, new Uint8Array([1]));
    expect(e.value).toBe(true);
    e.value = false;
    expect(Array.from(e.toBytes())).toEqual([0, 0]);
  });

  it("U16Event little-endian", () => {
    const e = new U16Event(WORD + 1, new Uint8Array([0xcd, 0xab]));
    expect(e.value).toBe(0xabcd);
    expect(Array.from(e.toBytes())).toEqual([WORD + 1, 0xcd, 0xab]);
  });

  it("U32Event preserves value across round-trip", () => {
    const e = new U32Event(DWORD + 1, new Uint8Array([0xef, 0xbe, 0xad, 0xde]));
    expect(e.value).toBe(0xdeadbeef);
    expect(Array.from(e.toBytes())).toEqual([DWORD + 1, 0xef, 0xbe, 0xad, 0xde]);
  });

  it("I32Event handles negatives", () => {
    const e = new I32Event(DWORD + 5, new Uint8Array([0x00, 0x00, 0x00, 0x80]));
    expect(e.value).toBe(-2147483648);
  });

  it("U16TupleEvent", () => {
    const e = new U16TupleEvent(DWORD + 3, new Uint8Array([1, 0, 2, 0]));
    expect(e.value).toEqual([1, 2]);
    e.value = [3, 4];
    expect(Array.from(e.toBytes())).toEqual([DWORD + 3, 3, 0, 4, 0]);
  });

  it("ColorEvent", () => {
    const e = new ColorEvent(DWORD + 21, new Uint8Array([255, 128, 64, 0]));
    expect(e.value).toBeInstanceOf(RGBA);
    expect(e.value.red).toBeCloseTo(1.0);
    expect(e.value.green).toBeCloseTo(128 / 255);
    e.value = new RGBA(0, 0, 0, 1);
    expect(Array.from(e.toBytes())).toEqual([DWORD + 21, 0, 0, 0, 255]);
  });

  it("AsciiEvent strips trailing NUL", () => {
    const data = new Uint8Array([0x68, 0x69, 0x00]); // "hi\0"
    const e = new AsciiEvent(192, data);
    expect(e.value).toBe("hi");
    // Round-trip preserves NUL terminator
    const out = e.toBytes();
    expect(out[0]).toBe(192);
    expect(Array.from(out.slice(1))).toEqual([3, 0x68, 0x69, 0x00]); // varint(3) + bytes
  });

  it("UnicodeEvent UTF-16-LE", () => {
    const data = new Uint8Array([0x68, 0, 0x69, 0, 0, 0]); // "hi\0"
    const e = new UnicodeEvent(192, data);
    expect(e.value).toBe("hi");
  });

  it("UnknownDataEvent stores raw bytes", () => {
    const data = new Uint8Array([1, 2, 3, 4, 5]);
    const e = new UnknownDataEvent(208, data);
    expect(Array.from(e.value)).toEqual([1, 2, 3, 4, 5]);
    const out = e.toBytes();
    expect(out[0]).toBe(208);
    expect(Array.from(out.slice(2))).toEqual([1, 2, 3, 4, 5]); // 1 byte varint(5)
  });
});

describe("events: EventTree", () => {
  it("supports nested tree creation and parent lookup", () => {
    const root = new EventTree();
    const child = new EventTree(root);
    expect(root.children).toContain(child);
    expect(child.root).toBe(root);
  });

  it("append + first + remove propagates to ancestors", () => {
    const root = new EventTree();
    const child = new EventTree(root);
    const event = new U8Event(0, new Uint8Array([1]));
    child.append(event);
    expect(child.first(0)).toBe(event);
    expect(root.first(0)).toBe(event);
    child.remove(0);
    expect(child.size).toBe(0);
    expect(root.size).toBe(0);
  });

  it("count and ids", () => {
    const tree = new EventTree(null, [
      new IndexedEvent(0, new U8Event(0, new Uint8Array([1]))),
      new IndexedEvent(1, new U8Event(0, new Uint8Array([2]))),
      new IndexedEvent(2, new U16Event(WORD, new Uint8Array([0, 0]))),
    ]);
    expect(tree.count(0)).toBe(2);
    expect(tree.count(WORD)).toBe(1);
    expect([...tree.ids].sort()).toEqual([0, WORD]);
  });
});
