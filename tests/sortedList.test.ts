import { describe, it, expect } from "vitest";
import { SortedList } from "../src/sortedList.js";

describe("SortedList", () => {
  it("maintains sorted order on insertion", () => {
    const sl = new SortedList<number>((a, b) => a - b);
    [3, 1, 2, 5, 4].forEach((n) => sl.add(n));
    expect(sl.toArray()).toEqual([1, 2, 3, 4, 5]);
  });

  it("preserves insertion order for equal items", () => {
    type T = { k: number; tag: string };
    const sl = new SortedList<T>((a, b) => a.k - b.k);
    const a = { k: 1, tag: "a" };
    const b = { k: 1, tag: "b" };
    const c = { k: 1, tag: "c" };
    sl.add(a);
    sl.add(b);
    sl.add(c);
    expect(sl.toArray().map((x) => x.tag)).toEqual(["a", "b", "c"]);
  });

  it("removes by identity", () => {
    type T = { k: number; tag: string };
    const sl = new SortedList<T>((a, b) => a.k - b.k);
    const a = { k: 1, tag: "a" };
    const b = { k: 1, tag: "b" };
    sl.add(a);
    sl.add(b);
    sl.remove(a);
    expect(sl.toArray()).toEqual([b]);
  });

  it("supports iteration in sorted order", () => {
    const sl = new SortedList<number>((a, b) => a - b, [10, 5, 7, 1, 9]);
    expect([...sl]).toEqual([1, 5, 7, 9, 10]);
  });

  it("contains uses identity", () => {
    type T = { k: number };
    const sl = new SortedList<T>((a, b) => a.k - b.k);
    const a = { k: 1 };
    const b = { k: 1 };
    sl.add(a);
    expect(sl.contains(a)).toBe(true);
    expect(sl.contains(b)).toBe(false);
  });
});
