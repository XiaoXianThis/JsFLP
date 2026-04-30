/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/timemarker.py`.
 */

import { DWORD, TEXT, registerEvent, U8Event, U32Event } from "./events.js";
import { EventModel } from "./models.js";
import { getEventValue, setEventValue } from "./descriptors.js";

/** Numeric event IDs used by time markers. */
export const TimeMarkerID = {
  Numerator: 33,
  Denominator: 34,
  Position: DWORD + 20,
  Name: TEXT + 13,
} as const;

/** Set form for `id in TimeMarkerID` checks. */
export const TimeMarkerIDSet: ReadonlySet<number> = new Set(Object.values(TimeMarkerID));

// Register typed events
registerEvent(TimeMarkerID.Numerator, U8Event);
registerEvent(TimeMarkerID.Denominator, U8Event);
registerEvent(TimeMarkerID.Position, U32Event);

/** A time marker may indicate either a normal text marker or a signature. */
export const TimeMarkerType = {
  Marker: 0,
  Signature: 134217728,
} as const;
export type TimeMarkerType = typeof TimeMarkerType[keyof typeof TimeMarkerType];

/**
 * A marker in the timeline of an Arrangement. Mirrors `pyflp.timemarker.TimeMarker`.
 */
export class TimeMarker extends EventModel {
  get denominator(): number | undefined {
    return getEventValue<number>(this.events, TimeMarkerID.Denominator);
  }
  set denominator(value: number) {
    setEventValue(this.events, value, TimeMarkerID.Denominator);
  }

  get name(): string | undefined {
    return getEventValue<string>(this.events, TimeMarkerID.Name);
  }
  set name(value: string) {
    setEventValue(this.events, value, TimeMarkerID.Name);
  }

  get numerator(): number | undefined {
    return getEventValue<number>(this.events, TimeMarkerID.Numerator);
  }
  set numerator(value: number) {
    setEventValue(this.events, value, TimeMarkerID.Numerator);
  }

  /** Position offset into the timeline. Removes the signature bit when present. */
  get position(): number | undefined {
    if (!this.events.has(TimeMarkerID.Position)) return undefined;
    const raw = this.events.first(TimeMarkerID.Position).value as number;
    if (raw < TimeMarkerType.Signature) return raw;
    return raw - TimeMarkerType.Signature;
  }

  /** Whether the marker is a regular marker or a signature marker. */
  get type(): TimeMarkerType | undefined {
    if (!this.events.has(TimeMarkerID.Position)) return undefined;
    const raw = this.events.first(TimeMarkerID.Position).value as number;
    return raw >= TimeMarkerType.Signature ? TimeMarkerType.Signature : TimeMarkerType.Marker;
  }
}
