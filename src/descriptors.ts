/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Property accessor helpers — the runtime equivalent of PyFLP's
 * `_descriptors.py`. Domain models call these from getters/setters.
 */

import type { AnyEvent, EventTree, StructEventBase } from "./events.js";
import { PropertyCannotBeSet } from "./exceptions.js";

/**
 * Read the value of the first event matching any of `ids` from `tree`.
 * Returns `undefined` if no matching event is present.
 */
export function getEventValue<T = unknown>(
  tree: EventTree,
  ...ids: number[]
): T | undefined {
  for (const id of ids) {
    if (tree.has(id)) {
      return tree.first(id).value as T;
    }
  }
  return undefined;
}

/**
 * Set the value of the first event matching any of `ids`. Throws
 * `PropertyCannotBeSet` if none of the IDs are present.
 */
export function setEventValue<T>(tree: EventTree, value: T, ...ids: number[]): void {
  for (const id of ids) {
    if (tree.has(id)) {
      (tree.first(id) as { value: T }).value = value;
      return;
    }
  }
  throw new PropertyCannotBeSet(...ids);
}

/**
 * Get the first event itself (not its value) matching any `ids`, or
 * `undefined` if none.
 */
export function getEvent(tree: EventTree, ...ids: number[]): AnyEvent | undefined {
  for (const id of ids) {
    if (tree.has(id)) return tree.first(id);
  }
  return undefined;
}

/**
 * Read a field from a `StructEventBase`'s parsed value object.
 * If `ids` are given, find the matching event first. Otherwise this works on
 * a directly-supplied event.
 */
export function getStructField<T = unknown>(
  tree: EventTree,
  ids: number[],
  prop: string,
): T | undefined {
  for (const id of ids) {
    if (tree.has(id)) {
      const ev = tree.first(id) as StructEventBase;
      return (ev.value as Record<string, unknown>)[prop] as T | undefined;
    }
  }
  return undefined;
}

/** Set a struct field; raises `PropertyCannotBeSet` if no event/property. */
export function setStructField(
  tree: EventTree,
  ids: number[],
  prop: string,
  value: unknown,
): void {
  for (const id of ids) {
    if (tree.has(id)) {
      const ev = tree.first(id) as StructEventBase;
      const obj = ev.value as Record<string, unknown>;
      if (!(prop in obj)) {
        throw new PropertyCannotBeSet(prop);
      }
      if (obj[prop] === undefined) {
        // PyFLP refuses to set fields whose underlying parsed value is None.
        throw new PropertyCannotBeSet(prop);
      }
      obj[prop] = value;
      return;
    }
  }
  throw new PropertyCannotBeSet(...ids);
}

/**
 * Read a flag (single bit) from an event's struct field or scalar value.
 * `inverted` toggles the returned boolean.
 */
export function getFlag(
  tree: EventTree,
  ids: number[],
  flag: number,
  prop: string | null,
  inverted = false,
): boolean | undefined {
  for (const id of ids) {
    if (tree.has(id)) {
      const ev = tree.first(id);
      let flags: number | undefined;
      if (prop !== null) {
        const obj = (ev as StructEventBase).value as Record<string, unknown>;
        flags = obj[prop] as number | undefined;
      } else {
        flags = ev.value as unknown as number;
      }
      if (flags == null) return undefined;
      const result = (flags & flag) !== 0;
      return inverted ? !result : result;
    }
  }
  return undefined;
}

/** Set a flag (single bit) on an event's struct field or scalar value. */
export function setFlag(
  tree: EventTree,
  ids: number[],
  flag: number,
  value: boolean,
  prop: string | null,
  inverted = false,
): void {
  const effective = inverted ? !value : value;
  for (const id of ids) {
    if (tree.has(id)) {
      const ev = tree.first(id);
      if (prop !== null) {
        const obj = (ev as StructEventBase).value as Record<string, unknown>;
        const cur = (obj[prop] as number | undefined) ?? 0;
        obj[prop] = effective ? cur | flag : cur & ~flag;
      } else {
        const cur = (ev.value as unknown as number) ?? 0;
        (ev as { value: number }).value = effective ? cur | flag : cur & ~flag;
      }
      return;
    }
  }
  throw new PropertyCannotBeSet(...ids);
}
