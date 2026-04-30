/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/_events.py`. Provides:
 *   - Event ID range constants
 *   - The `EventBase` hierarchy (U8 / U16 / U32 / I.. / F32 / Bool / Color / Tuple,
 *     ASCII / Unicode strings, Struct, List, Unknown)
 *   - `IndexedEvent` and the mutable `EventTree` view
 *   - A type registry that lets each domain module map IDs to event classes.
 */

import { BinaryReader } from "./binary/reader.js";
import { BinaryWriter } from "./binary/writer.js";
import { readVarInt, writeVarInt, varIntSize } from "./binary/varint.js";
import { decodeAscii, encodeAscii, decodeUtf16Le, encodeUtf16Le } from "./binary/strings.js";
import {
  emptyCtx,
  greedyBytes,
  greedyRange,
  type Schema,
  type Ctx,
} from "./binary/struct.js";
import { SortedList } from "./sortedList.js";
import { RGBA } from "./types.js";
import {
  EventIDOutOfRange,
  InvalidEventChunkSize,
  PropertyCannotBeSet,
} from "./exceptions.js";

// ---------------------------------------------------------------------------
// ID range constants
// ---------------------------------------------------------------------------

export const BYTE = 0;
export const WORD = 64;
export const DWORD = 128;
export const TEXT = 192;
export const DATA = 208;

/** Text-typed IDs that fall outside the regular `[TEXT, DATA)` range. */
export const NEW_TEXT_IDS: readonly number[] = [
  TEXT + 49, // ArrangementID.Name
  TEXT + 39, // DisplayGroupID.Name
  TEXT + 47, // TrackID.Name
];

const NEW_TEXT_ID_SET = new Set<number>(NEW_TEXT_IDS);

// ---------------------------------------------------------------------------
// Event registry (replaces Python's `EventEnum.__subclasses__()` lookup)
// ---------------------------------------------------------------------------

/** Constructor signature for events. */
export type EventCtor = new (
  id: number,
  data: Uint8Array,
  params?: Record<string, unknown>,
) => AnyEvent;

const eventRegistry = new Map<number, EventCtor>();

/**
 * Register an event class for a specific event ID. Domain modules call
 * this at module load time so the parser can pick the right class.
 */
export function registerEvent(id: number, ctor: EventCtor): void {
  eventRegistry.set(id, ctor);
}

/** Look up the registered class for an event ID, if any. */
export function getEventCtor(id: number): EventCtor | undefined {
  return eventRegistry.get(id);
}

// ---------------------------------------------------------------------------
// EventBase
// ---------------------------------------------------------------------------

/** Compute expected payload size for fixed-size event IDs. */
function fixedSize(id: number): number | null {
  if (id < BYTE) return null; // negative ids invalid
  if (id < WORD) return 1;
  if (id < DWORD) return 2;
  if (id < TEXT) return 4;
  return null; // variable
}

/**
 * Generic abstract event. Concrete subclasses provide `parseValue` and
 * `buildValue`. The base class enforces id-range validation and chunk size.
 */
export abstract class EventBase<T = unknown> {
  /** Event ID (a non-negative integer ≤ 255). */
  readonly id: number;
  /** Parsed event value; mutable. */
  value!: T;
  /** Extra parameters captured from construction (used by Struct/List events). */
  protected readonly _params: Record<string, unknown>;

  /**
   * If non-empty, restricts allowed IDs. Direct mirror of
   * `EventBase.ALLOWED_IDS` in PyFLP.
   */
  static readonly ALLOWED_IDS: readonly number[] = [];

  constructor(id: number, data: Uint8Array, params?: Record<string, unknown>) {
    const ctor = this.constructor as typeof EventBase & {
      ALLOWED_IDS: readonly number[];
    };
    if (ctor.ALLOWED_IDS.length > 0 && !ctor.ALLOWED_IDS.includes(id)) {
      throw new EventIDOutOfRange(id, ctor.ALLOWED_IDS);
    }

    if (id < TEXT) {
      const expected = fixedSize(id)!;
      if (data.length !== expected) {
        throw new InvalidEventChunkSize(expected, data.length);
      }
    }

    this.id = id;
    this._params = params ?? {};
    this.value = this.parseValue(data);
  }

  /** Parse the data payload for this event into `this.value`. */
  protected abstract parseValue(data: Uint8Array): T;

  /** Serialise `this.value` back to bytes (no ID/length prefix). */
  protected abstract buildValue(): Uint8Array;

  /** Total serialised size (id byte + optional varint length + payload). */
  get size(): number {
    if (this.id >= TEXT || NEW_TEXT_ID_SET.has(this.id)) {
      const payload = this.buildValue();
      return 1 + varIntSize(payload.length) + payload.length;
    } else if (this.id >= DWORD) {
      return 5;
    } else if (this.id >= WORD) {
      return 3;
    } else {
      return 2;
    }
  }

  /** Serialise to a flat byte array with id + (optional length) + payload. */
  toBytes(): Uint8Array {
    const payload = this.buildValue();
    const w = new BinaryWriter();
    w.writeU8(this.id);
    if (this.id >= TEXT || NEW_TEXT_ID_SET.has(this.id)) {
      writeVarInt(w, payload.length);
    }
    w.writeBytes(payload);
    return w.toBytes();
  }

  /** Equality compares ID + value (JSON-equivalent). */
  equals(o: unknown): boolean {
    if (!(o instanceof EventBase)) return false;
    if (o.id !== this.id) return false;
    return deepEqual(this.value, o.value as unknown);
  }
}

/** Convenience union for "any concrete event". */
export type AnyEvent = EventBase<unknown>;

/** Deep equality for parsed event values (objects, arrays, primitives). */
function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== typeof b) return false;
  if (a instanceof Uint8Array && b instanceof Uint8Array) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((x, i) => deepEqual(x, b[i]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const ak = Object.keys(a as object).sort();
    const bk = Object.keys(b as object).sort();
    if (ak.length !== bk.length) return false;
    for (const k of ak) {
      if (!bk.includes(k)) return false;
      if (
        !deepEqual(
          (a as Record<string, unknown>)[k],
          (b as Record<string, unknown>)[k],
        )
      )
        return false;
    }
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Byte / Word / DWord events (fixed sizes)
// ---------------------------------------------------------------------------

const BYTE_RANGE = makeRange(BYTE, WORD);
const WORD_RANGE = makeRange(WORD, DWORD);
const DWORD_RANGE = makeRange(DWORD, TEXT);
const TEXT_RANGE = makeRange(TEXT, DATA);
const TEXT_RANGE_WITH_NEW = [...TEXT_RANGE, ...NEW_TEXT_IDS];

function makeRange(lo: number, hi: number): readonly number[] {
  const out: number[] = [];
  for (let i = lo; i < hi; i++) out.push(i);
  return out;
}

/** A 1-byte boolean event. */
export class BoolEvent extends EventBase<boolean> {
  static override readonly ALLOWED_IDS = BYTE_RANGE;
  protected parseValue(data: Uint8Array): boolean {
    return data[0] !== 0;
  }
  protected buildValue(): Uint8Array {
    return new Uint8Array([this.value ? 1 : 0]);
  }
}

/** A 1-byte signed integer. */
export class I8Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = BYTE_RANGE;
  protected parseValue(data: Uint8Array): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getInt8(0);
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(1);
    new DataView(buf.buffer).setInt8(0, this.value);
    return buf;
  }
}

/** A 1-byte unsigned integer. */
export class U8Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = BYTE_RANGE;
  protected parseValue(data: Uint8Array): number {
    return data[0]!;
  }
  protected buildValue(): Uint8Array {
    return new Uint8Array([this.value & 0xff]);
  }
}

/** A 2-byte signed integer. */
export class I16Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = WORD_RANGE;
  protected parseValue(data: Uint8Array): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getInt16(0, true);
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(2);
    new DataView(buf.buffer).setInt16(0, this.value, true);
    return buf;
  }
}

/** A 2-byte unsigned integer. */
export class U16Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = WORD_RANGE;
  protected parseValue(data: Uint8Array): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint16(0, true);
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(2);
    new DataView(buf.buffer).setUint16(0, this.value, true);
    return buf;
  }
}

/** A 4-byte signed integer. */
export class I32Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = DWORD_RANGE;
  protected parseValue(data: Uint8Array): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getInt32(0, true);
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setInt32(0, this.value, true);
    return buf;
  }
}

/** A 4-byte unsigned integer. */
export class U32Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = DWORD_RANGE;
  protected parseValue(data: Uint8Array): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0, true);
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0, this.value >>> 0, true);
    return buf;
  }
}

/** A 4-byte little-endian float32. */
export class F32Event extends EventBase<number> {
  static override readonly ALLOWED_IDS = DWORD_RANGE;
  protected parseValue(data: Uint8Array): number {
    return new DataView(data.buffer, data.byteOffset, data.byteLength).getFloat32(0, true);
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setFloat32(0, this.value, true);
    return buf;
  }
}

/** A 4-byte event holding a `[u16, u16]` tuple. */
export class U16TupleEvent extends EventBase<[number, number]> {
  static override readonly ALLOWED_IDS = DWORD_RANGE;
  protected parseValue(data: Uint8Array): [number, number] {
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    return [dv.getUint16(0, true), dv.getUint16(2, true)];
  }
  protected buildValue(): Uint8Array {
    const buf = new Uint8Array(4);
    const dv = new DataView(buf.buffer);
    dv.setUint16(0, this.value[0] & 0xffff, true);
    dv.setUint16(2, this.value[1] & 0xffff, true);
    return buf;
  }
}

/** A 4-byte color event (RGBA, each component 0..1). */
export class ColorEvent extends EventBase<RGBA> {
  static override readonly ALLOWED_IDS = DWORD_RANGE;
  protected parseValue(data: Uint8Array): RGBA {
    return RGBA.fromBytes(data);
  }
  protected buildValue(): Uint8Array {
    return this.value.toBytes();
  }
}

// ---------------------------------------------------------------------------
// String events
// ---------------------------------------------------------------------------

/** Base for events whose data is a (possibly null-terminated) string. */
abstract class StrEventBase extends EventBase<string> {
  static override readonly ALLOWED_IDS: readonly number[] = TEXT_RANGE_WITH_NEW;
}

/** ASCII-encoded string with a trailing NUL byte stripped on parse. */
export class AsciiEvent extends StrEventBase {
  static override readonly ALLOWED_IDS: readonly number[] = TEXT_RANGE_WITH_NEW;
  protected parseValue(data: Uint8Array): string {
    return rstripNul(decodeAscii(data));
  }
  protected buildValue(): Uint8Array {
    return encodeAscii(this.value + "\0");
  }
}

/** UTF-16 little-endian string with a trailing NUL char stripped on parse. */
export class UnicodeEvent extends StrEventBase {
  static override readonly ALLOWED_IDS: readonly number[] = TEXT_RANGE_WITH_NEW;
  protected parseValue(data: Uint8Array): string {
    return rstripNul(decodeUtf16Le(data));
  }
  protected buildValue(): Uint8Array {
    return encodeUtf16Le(this.value + "\0");
  }
}

function rstripNul(s: string): string {
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 0) end--;
  return s.slice(0, end);
}

// ---------------------------------------------------------------------------
// Struct event base
// ---------------------------------------------------------------------------

/**
 * Base for events whose data is a fixed (or extra-padded) structured payload.
 * Subclasses must define a static `STRUCT: Schema<...>` property. Direct
 * mirror of `pyflp._events.StructEventBase`.
 */
export abstract class StructEventBase<T extends object = Record<string, unknown>>
  extends EventBase<T>
{
  /** Subclasses set this. */
  static readonly STRUCT: Schema<unknown>;

  protected parseValue(data: Uint8Array): T {
    const STRUCT = (this.constructor as unknown as { STRUCT: Schema<T> }).STRUCT;
    const reader = new BinaryReader(data);
    // Persist `len` so that the build path uses the same `len` PyFLP did:
    // PyFLP captured `len=len(data)` in `_kwds` and passed it to both parse
    // and build via construct's kwargs.
    (this._params as Record<string, unknown>)["len"] = data.length;
    const ctx: Ctx = { params: this._params };
    return STRUCT.parse(reader, ctx);
  }

  protected buildValue(): Uint8Array {
    const STRUCT = (this.constructor as unknown as { STRUCT: Schema<T> }).STRUCT;
    const writer = new BinaryWriter();
    const ctx: Ctx = { params: this._params };
    STRUCT.build(writer, this.value, ctx);
    return writer.toBytes();
  }

  /** Convenience accessor: get a parsed field. */
  get<K extends keyof T>(key: K): T[K] {
    return this.value[key];
  }

  /** Convenience setter: set a parsed field; throws if not present. */
  set<K extends keyof T>(key: K, value: T[K]): void {
    if (!(key in this.value)) {
      throw new PropertyCannotBeSet(String(key));
    }
    if (this.value[key] === undefined && value === undefined) {
      throw new PropertyCannotBeSet(String(key));
    }
    if (this.value[key] === undefined) {
      // Field was not present in the original data; PyFLP rejects setting None fields.
      throw new PropertyCannotBeSet(String(key));
    }
    this.value[key] = value;
  }
}

// ---------------------------------------------------------------------------
// List event base
// ---------------------------------------------------------------------------

/**
 * Base for events whose data is an array of fixed-size structures.
 * Subclasses must define `STRUCT: Schema<T[]>` (typically a `greedyRange(...)`).
 *
 * Mirrors `pyflp._events.ListEventBase`.
 */
export abstract class ListEventBase<T = Record<string, unknown>>
  extends EventBase<T[]>
{
  static readonly STRUCT: Schema<unknown[]>;

  protected parseValue(data: Uint8Array): T[] {
    const STRUCT = (this.constructor as unknown as { STRUCT: Schema<T[]> }).STRUCT;
    const reader = new BinaryReader(data);
    (this._params as Record<string, unknown>)["len"] = data.length;
    const ctx: Ctx = { params: this._params };
    return STRUCT.parse(reader, ctx);
  }

  protected buildValue(): Uint8Array {
    const STRUCT = (this.constructor as unknown as { STRUCT: Schema<T[]> }).STRUCT;
    const writer = new BinaryWriter();
    const ctx: Ctx = { params: this._params };
    STRUCT.build(writer, this.value, ctx);
    return writer.toBytes();
  }

  get length(): number {
    return this.value.length;
  }

  /** Iterate the items. */
  *[Symbol.iterator](): IterableIterator<T> {
    for (const item of this.value) yield item;
  }
}

// ---------------------------------------------------------------------------
// Unknown data event
// ---------------------------------------------------------------------------

/** Used for events whose structure is not yet known. */
export class UnknownDataEvent extends EventBase<Uint8Array> {
  protected parseValue(data: Uint8Array): Uint8Array {
    return greedyBytes.parse(new BinaryReader(data), emptyCtx());
  }
  protected buildValue(): Uint8Array {
    return this.value;
  }
}

// ---------------------------------------------------------------------------
// IndexedEvent + EventTree
// ---------------------------------------------------------------------------

/** Pair of (root-index, event). Sorted by `r`. */
export class IndexedEvent {
  r: number;
  e: AnyEvent;
  constructor(r: number, e: AnyEvent) {
    this.r = r;
    this.e = e;
  }
}

const indexedEventCmp = (a: IndexedEvent, b: IndexedEvent): number => a.r - b.r;

/**
 * A mutable view over a list of `IndexedEvent`s. Modelled after
 * `pyflp._events.EventTree` — propagates inserts/removes to ancestors.
 */
export class EventTree {
  /** Children trees. */
  children: EventTree[] = [];
  /** Sorted (by `r`) list of indexed events. */
  lst: SortedList<IndexedEvent>;
  /** Direct parent or null for root. */
  parent: EventTree | null;
  /** Root of the entire tree (top ancestor). */
  root: EventTree;

  constructor(parent: EventTree | null = null, init?: Iterable<IndexedEvent>) {
    this.lst = new SortedList(indexedEventCmp, init);
    this.parent = parent;
    if (parent !== null) {
      parent.children.push(this);
    }
    let cur: EventTree | null = parent;
    while (cur && cur.parent !== null) cur = cur.parent;
    this.root = cur ?? this;
  }

  has(id: number): boolean {
    for (const ie of this.lst) if (ie.e.id === id) return true;
    return false;
  }

  get size(): number {
    return this.lst.length;
  }

  /** Iterate all events in sorted order. */
  *[Symbol.iterator](): IterableIterator<AnyEvent> {
    for (const ie of this.lst) yield ie.e;
  }

  /** Distinct event IDs present in this tree. */
  get ids(): ReadonlySet<number> {
    const s = new Set<number>();
    for (const ie of this.lst) s.add(ie.e.id);
    return s;
  }

  /** Distinct root indexes for events in this tree. */
  get indexes(): ReadonlySet<number> {
    const s = new Set<number>();
    for (const ie of this.lst) s.add(ie.r);
    return s;
  }

  count(id: number): number {
    let n = 0;
    for (const ie of this.lst) if (ie.e.id === id) n++;
    return n;
  }

  /** Iterator yielding events with one of the given IDs. */
  *get(...ids: number[]): IterableIterator<AnyEvent> {
    for (const ie of this.lst) if (ids.includes(ie.e.id)) yield ie.e;
  }

  /** Iterate `IndexedEvent`s with one of the given IDs. */
  *getIndexed(...ids: number[]): IterableIterator<IndexedEvent> {
    for (const ie of this.lst) if (ids.includes(ie.e.id)) yield ie;
  }

  /** First event whose ID matches; throws if none. */
  first(id: number): AnyEvent {
    for (const ie of this.lst) {
      if (ie.e.id === id) return ie.e;
    }
    throw new RangeError(`EventTree.first: no event with id ${id}`);
  }

  /** Append at the end. */
  append(event: AnyEvent): void {
    this.insert(this.lst.length, event);
  }

  /**
   * Insert `event` at sorted position `pos`. Shifts higher root indexes
   * by +1 across the entire tree, then propagates to all ancestors.
   */
  insert(pos: number, event: AnyEvent): void {
    let rootidx = 0;
    if (this.lst.length > 0) {
      const sortedIdx = Array.from(this.indexes).sort((a, b) => a - b);
      rootidx = sortedIdx[pos] ?? sortedIdx[sortedIdx.length - 1]! + 1;
    }
    // Shift everyone with r >= rootidx by +1
    for (const ie of this.root.lst) {
      if (ie.r >= rootidx) ie.r += 1;
    }
    const ie = new IndexedEvent(rootidx, event);
    this.recursive((et) => et.lst.add(ie));
  }

  /** Pop and return the `pos`th event with `id`. Shifts higher r values down. */
  pop(id: number, pos = 0): AnyEvent {
    const matches: IndexedEvent[] = [];
    for (const ie of this.lst) if (ie.e.id === id) matches.push(ie);
    if (matches.length === 0) throw new RangeError(`pop: no event with id ${id}`);
    if (pos < 0 || pos >= matches.length) {
      throw new RangeError(`pop: pos ${pos} out of range (${matches.length})`);
    }
    const target = matches[pos]!;
    this.recursive((et) => et.lst.remove(target));
    for (const ie of this.root.lst) {
      if (ie.r >= target.r) ie.r -= 1;
    }
    return target.e;
  }

  /** Remove the event at `(id, pos)`; convenience wrapper around `pop`. */
  remove(id: number, pos = 0): void {
    this.pop(id, pos);
  }

  /** Apply `action` to self and every parent. */
  private recursive(action: (et: EventTree) => void): void {
    action(this);
    let cur = this.parent;
    while (cur !== null) {
      action(cur);
      cur = cur.parent;
    }
  }

  /**
   * Yields subtrees containing events separated by `separator` infinitely.
   * Each subtree contains events with IDs in `ids` between two separator events.
   */
  *divide(separator: number, ...ids: number[]): IterableIterator<EventTree> {
    const idSet = new Set(ids);
    let bucket: IndexedEvent[] = [];
    let first = true;
    for (const ie of this.lst) {
      if (ie.e.id === separator) {
        if (!first) {
          yield new EventTree(this, bucket);
          bucket = [];
        } else {
          first = false;
        }
      }
      if (idSet.has(ie.e.id)) bucket.push(ie);
    }
    yield new EventTree(this, bucket);
  }

  /**
   * Yields EventTrees grouping zipped occurrences of events with each of the
   * given IDs. Mirrors `EventTree.group(*ids)` in PyFLP (uses `zip_longest`).
   */
  *group(...ids: number[]): IterableIterator<EventTree> {
    const buckets: IndexedEvent[][] = ids.map(() => []);
    for (const ie of this.lst) {
      const idx = ids.indexOf(ie.e.id);
      if (idx >= 0) buckets[idx]!.push(ie);
    }
    const maxLen = Math.max(0, ...buckets.map((b) => b.length));
    for (let i = 0; i < maxLen; i++) {
      const grp: IndexedEvent[] = [];
      for (const b of buckets) {
        if (i < b.length) grp.push(b[i]!);
      }
      yield new EventTree(this, grp);
    }
  }

  /** Yields a separate EventTree per matching event with the given ID. */
  *separate(id: number): IterableIterator<EventTree> {
    for (const ie of this.lst) {
      if (ie.e.id === id) yield new EventTree(this, [ie]);
    }
  }

  /**
   * Returns a new mutable subtree view of events for which `select` returned `true`.
   * `select(e)` may also return `null`/`undefined` to skip an event without affecting later iteration.
   */
  subtree(select: (e: AnyEvent) => boolean | null | undefined): EventTree {
    const bucket: IndexedEvent[] = [];
    for (const ie of this.lst) {
      if (select(ie.e) === true) bucket.push(ie);
    }
    return new EventTree(this, bucket);
  }

  /**
   * Yields subtrees built by repeatedly running `select`. When `select` returns
   * `false`, current bucket is yielded and a new one started (with the failing
   * event prepended). `null`/`undefined` skips the event entirely.
   */
  *subtrees(
    select: (e: AnyEvent) => boolean | null | undefined,
    repeat: number,
  ): IterableIterator<EventTree> {
    let bucket: IndexedEvent[] = [];
    let remaining = repeat;
    for (const ie of this.lst) {
      if (remaining === 0) return;
      const result = select(ie.e);
      if (result === false) {
        yield new EventTree(this, bucket);
        bucket = [ie];
        remaining -= 1;
      } else if (result === true) {
        bucket.push(ie);
      }
      // null/undefined => skip
    }
    if (bucket.length > 0 && remaining !== 0) {
      yield new EventTree(this, bucket);
    }
  }
}

// ---------------------------------------------------------------------------
// Helper: compose a `Schema<T[]>` for ListEventBase via greedyRange.
// (Some PyFLP list events use SIZES heuristics; for those, custom subclasses override parseValue.)
// ---------------------------------------------------------------------------

export function listSchema<T>(item: Schema<T>): Schema<T[]> {
  return greedyRange(item);
}
