/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/_models.py`. Provides the abstract base classes
 * for all domain models: `ModelBase`, `EventModel`, `ItemModel`, and the
 * `ModelCollection` interface.
 */

import type { EventTree, ListEventBase, StructEventBase } from "./events.js";

/**
 * Root model base. The Python version stored extra kwargs on `_kw`. We
 * keep an equivalent property for use by descriptor helpers.
 */
export abstract class ModelBase {
  /** Extra named arguments captured from constructor (mirrors PyFLP `_kw`). */
  protected readonly _kw: Record<string, unknown>;

  constructor(kw: Record<string, unknown> = {}) {
    this._kw = kw;
  }

  /** Read-only access to the extra args. */
  kw(): Record<string, unknown> {
    return this._kw;
  }
}

/**
 * Base for "item" models — sub-objects living inside a list/struct event,
 * referencing a parent event.
 */
export class ItemModel<P extends ListEventBase<unknown> | StructEventBase<object>> extends ModelBase {
  /** The parsed item value (a single struct entry). */
  protected _item: Record<string, unknown>;
  /** 0-based index inside the parent's array (for ListEventBase). */
  protected readonly _index: number;
  /** Parent event. */
  protected readonly _parent: P;

  constructor(
    item: Record<string, unknown>,
    index: number,
    parent: P,
    kw: Record<string, unknown> = {},
  ) {
    super(kw);
    this._item = item;
    this._index = index;
    this._parent = parent;
  }

  /** Convenience: access a field on the underlying parsed item. */
  getField<T = unknown>(name: string): T | undefined {
    return this._item[name] as T | undefined;
  }

  /**
   * Set a field on the underlying parsed item; only valid for ListEventBase
   * parents (matching PyFLP's `__setitem__`).
   */
  setField(name: string, value: unknown): void {
    this._item[name] = value;
    // For ListEventBase parents, update the slot in parent.value to keep them linked.
    // (For StructEventBase the item IS the parent's value — no need.)
    const list = this._parent as unknown as { value?: unknown[] };
    if (Array.isArray(list.value)) {
      list.value[this._index] = this._item;
    }
  }
}

/**
 * Base for models backed by an `EventTree`. Property accessors operate on
 * `events` to read/write underlying event values.
 */
export class EventModel extends ModelBase {
  /** The set of events backing this model (mutable view over the project). */
  readonly events: EventTree;

  constructor(events: EventTree, kw: Record<string, unknown> = {}) {
    super(kw);
    this.events = events;
  }

  /** Equality compares the underlying event lists. */
  equals(o: unknown): boolean {
    if (!(o instanceof EventModel)) return false;
    if (this.events.size !== o.events.size) return false;
    const a = [...this.events];
    const b = [...o.events];
    for (let i = 0; i < a.length; i++) {
      if (!a[i]!.equals(b[i]!)) return false;
    }
    return true;
  }
}

/**
 * Marker interface for models that act as collections of `T` (akin to
 * PyFLP's `ModelCollection`). Subclasses must provide `[Symbol.iterator]`
 * and at least an `at(i)` accessor.
 */
export interface ModelCollection<T> extends Iterable<T> {
  /** Get an element by 0-based index. */
  at(i: number): T | undefined;
}
