/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 */

/**
 * A sorted list backed by a sorted array. Replaces `sortedcontainers.SortedList`
 * from the Python implementation.
 *
 * Uses a stable comparator: items with equal keys preserve insertion order
 * by inserting before any equal element (mimics Python SortedList behaviour
 * which also preserves insertion order for equal keys).
 */
export class SortedList<T> implements Iterable<T> {
  private items: T[] = [];
  private readonly cmp: (a: T, b: T) => number;

  constructor(cmp: (a: T, b: T) => number, initial?: Iterable<T>) {
    this.cmp = cmp;
    if (initial) {
      for (const it of initial) this.add(it);
    }
  }

  get length(): number {
    return this.items.length;
  }

  /** Direct read-only access to the underlying sorted array. */
  toArray(): T[] {
    return this.items.slice();
  }

  /** Find leftmost insertion index where `target` can be placed to keep order. */
  bisectLeft(target: T): number {
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.cmp(this.items[mid]!, target) < 0) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  /** Find rightmost insertion index. */
  bisectRight(target: T): number {
    let lo = 0;
    let hi = this.items.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.cmp(this.items[mid]!, target) <= 0) {
        lo = mid + 1;
      } else {
        hi = mid;
      }
    }
    return lo;
  }

  add(item: T): void {
    const idx = this.bisectRight(item);
    this.items.splice(idx, 0, item);
  }

  /** Remove first occurrence of an item that is `===` to `item`. */
  remove(item: T): boolean {
    // Find via comparator-equal range, then linear scan for identity.
    const lo = this.bisectLeft(item);
    const hi = this.bisectRight(item);
    for (let i = lo; i < hi; i++) {
      if (this.items[i] === item) {
        this.items.splice(i, 1);
        return true;
      }
    }
    // Fallback: linear scan in case external mutation altered ordering.
    for (let i = 0; i < this.items.length; i++) {
      if (this.items[i] === item) {
        this.items.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  /** Get item by sorted index. */
  at(index: number): T | undefined {
    return this.items[index];
  }

  contains(item: T): boolean {
    const lo = this.bisectLeft(item);
    const hi = this.bisectRight(item);
    for (let i = lo; i < hi; i++) {
      if (this.items[i] === item) return true;
    }
    return false;
  }

  *[Symbol.iterator](): IterableIterator<T> {
    for (const it of this.items) yield it;
  }
}
