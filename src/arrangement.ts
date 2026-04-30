/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/arrangement.py`.
 */

import {
  DATA,
  DWORD,
  EventTree,
  ListEventBase,
  StructEventBase,
  TEXT,
  U16Event,
  U16TupleEvent,
  U8Event,
  WORD,
  registerEvent,
  type AnyEvent,
} from "./events.js";
import {
  bytes,
  flag,
  greedyBytes,
  greedyRange,
  ifCond,
  optional,
  param,
  struct,
  u32le,
  type Schema,
} from "./binary/struct.js";
import { fourByteBool } from "./adapters.js";
import { EventModel, ItemModel, type ModelCollection } from "./models.js";
import { getEventValue } from "./descriptors.js";
import { TimeMarker, TimeMarkerID, TimeMarkerIDSet } from "./timemarker.js";
import {
  Channel,
  ChannelRack,
} from "./channel.js";
import { Pattern, Patterns } from "./pattern.js";
import { ModelNotFound, NoModelsFound, PropertyCannotBeSet } from "./exceptions.js";
import { FLVersion, RGBA } from "./types.js";

// ===========================================================================
// Track motion / press / sync enums
// ===========================================================================

export const TrackMotion = {
  Stay: 0,
  OneShot: 1,
  MarchWrap: 2,
  MarchStay: 3,
  MarchStop: 4,
  Random: 5,
  ExclusiveRandom: 6,
} as const;
export type TrackMotion = typeof TrackMotion[keyof typeof TrackMotion];

export const TrackPress = {
  Retrigger: 0,
  HoldStop: 1,
  HoldMotion: 2,
  Latch: 3,
} as const;
export type TrackPress = typeof TrackPress[keyof typeof TrackPress];

export const TrackSync = {
  Off: 0,
  QuarterBeat: 1,
  HalfBeat: 2,
  Beat: 3,
  TwoBeats: 4,
  FourBeats: 5,
  Auto: 6,
} as const;
export type TrackSync = typeof TrackSync[keyof typeof TrackSync];

// ===========================================================================
// Struct events
// ===========================================================================

export interface PLSelectionValue {
  start?: number;
  end?: number;
}
export class PLSelectionEvent extends StructEventBase<PLSelectionValue> {
  static override readonly STRUCT: Schema<PLSelectionValue> = struct({
    start: optional(u32le),
    end: optional(u32le),
  });
}

export interface PlaylistItemValue {
  position: number;
  pattern_base: number;
  item_index: number;
  length: number;
  track_rvidx: number;
  group: number;
  _u1: Uint8Array;
  item_flags: number;
  _u2: Uint8Array;
  start_offset: number;
  end_offset: number;
  _u3?: Uint8Array;
}

const playlistItemSchema: Schema<PlaylistItemValue> = struct({
  position: u32le,
  pattern_base: { parse: (r) => r.readU16(), build: (w, v: number) => w.writeU16(v) },
  item_index: { parse: (r) => r.readU16(), build: (w, v: number) => w.writeU16(v) },
  length: u32le,
  track_rvidx: { parse: (r) => r.readU16(), build: (w, v: number) => w.writeU16(v) },
  group: { parse: (r) => r.readU16(), build: (w, v: number) => w.writeU16(v) },
  _u1: bytes(2),
  item_flags: { parse: (r) => r.readU16(), build: (w, v: number) => w.writeU16(v) },
  _u2: bytes(4),
  start_offset: { parse: (r) => r.readF32(), build: (w, v: number) => w.writeF32(v) },
  end_offset: { parse: (r) => r.readF32(), build: (w, v: number) => w.writeF32(v) },
  _u3: ifCond((c) => Boolean(param(c, "new")), bytes(28)),
});

/**
 * `PlaylistEvent` — list of playlist items. The struct size is 32 bytes
 * (legacy) or 60 bytes (FL Studio 21+). Detection: if data length is
 * not divisible by 60, assume legacy (32-byte) entries.
 */
export class PlaylistEvent extends ListEventBase<PlaylistItemValue> {
  static override readonly STRUCT: Schema<PlaylistItemValue[]> = greedyRange(playlistItemSchema);

  protected override parseValue(data: Uint8Array): PlaylistItemValue[] {
    // Re-create with the correct `new` parameter.
    const newFmt = data.length % 60 === 0 && data.length > 0;
    (this._params as Record<string, unknown>)["new"] = newFmt;
    return super.parseValue(data);
  }
}

export interface TrackEventValue {
  iid?: number;
  color?: number;
  icon?: number;
  enabled?: boolean;
  height?: number;
  locked_height?: number;
  content_locked?: boolean;
  motion?: number;
  press?: number;
  trigger_sync?: number;
  queued?: boolean;
  tolerant?: boolean;
  position_sync?: number;
  grouped?: boolean;
  locked?: boolean;
  _u1?: Uint8Array;
}
export class TrackEvent extends StructEventBase<TrackEventValue> {
  static override readonly STRUCT: Schema<TrackEventValue> = struct({
    iid: optional(u32le),
    color: optional(u32le),
    icon: optional(u32le),
    enabled: optional(flag),
    height: optional({
      parse: (r) => r.readF32(),
      build: (w, v: number) => w.writeF32(v),
    }),
    locked_height: optional({
      parse: (r) => r.readI32(),
      build: (w, v: number) => w.writeI32(v),
    }),
    content_locked: optional(flag),
    motion: optional(u32le),
    press: optional(u32le),
    trigger_sync: optional(u32le),
    queued: optional(fourByteBool),
    tolerant: optional(fourByteBool),
    position_sync: optional(u32le),
    grouped: optional(flag),
    locked: optional(flag),
    _u1: optional(greedyBytes),
  });
}

// ===========================================================================
// Arrangement enums
// ===========================================================================

export const ArrangementsID = {
  TimeSigNum: 17,
  TimeSigBeat: 18,
  Current: WORD + 36,
  _LoopPos: DWORD + 24,
  PLSelection: DATA + 9,
} as const;
export const ArrangementsIDSet: ReadonlySet<number> = new Set(Object.values(ArrangementsID));

export const ArrangementID = {
  New: WORD + 35,
  Name: TEXT + 49,
  Playlist: DATA + 25,
} as const;
export const ArrangementIDSet: ReadonlySet<number> = new Set(Object.values(ArrangementID));

export const TrackID = {
  Name: TEXT + 47,
  Data: DATA + 30,
} as const;
export const TrackIDSet: ReadonlySet<number> = new Set(Object.values(TrackID));

registerEvent(ArrangementsID.TimeSigNum, U8Event);
registerEvent(ArrangementsID.TimeSigBeat, U8Event);
registerEvent(ArrangementsID.Current, U16Event);
registerEvent(ArrangementsID._LoopPos, U16TupleEvent);
registerEvent(ArrangementsID.PLSelection, PLSelectionEvent);
registerEvent(ArrangementID.New, U16Event);
registerEvent(ArrangementID.Playlist, PlaylistEvent);
registerEvent(TrackID.Data, TrackEvent);

// ===========================================================================
// Playlist items
// ===========================================================================

export class PLItemBase extends ItemModel<PlaylistEvent> {
  get group(): number | undefined {
    return this.getField<number>("group");
  }
  get length(): number | undefined {
    return this.getField<number>("length");
  }
  get muted(): boolean | undefined {
    const f = this.getField<number>("item_flags");
    if (f == null) return undefined;
    // PyFLP's `muted` was StructProp[bool]() — directly the value's truthiness.
    return Boolean(f & 0x2000); // approximation; PyFLP didn't define the bit publicly
  }
  get offsets(): [number, number] {
    return [this.getField<number>("start_offset") ?? 0, this.getField<number>("end_offset") ?? 0];
  }
  set offsets(value: [number, number]) {
    this.setField("start_offset", value[0]);
    this.setField("end_offset", value[1]);
  }
  get position(): number | undefined {
    return this.getField<number>("position");
  }
}

export class ChannelPLItem extends PLItemBase {
  get channel(): Channel | undefined {
    return this._kw["channel"] as Channel | undefined;
  }
  set channel(channel: Channel) {
    this._kw["channel"] = channel;
    if (channel.iid != null) this.setField("item_index", channel.iid);
  }
}

export class PatternPLItem extends PLItemBase {
  get pattern(): Pattern | undefined {
    return this._kw["pattern"] as Pattern | undefined;
  }
  set pattern(pattern: Pattern) {
    this._kw["pattern"] = pattern;
    const base = this.getField<number>("pattern_base") ?? 0;
    if (pattern.iid != null) this.setField("item_index", pattern.iid + base);
  }
}

// ===========================================================================
// Track / Arrangement / Arrangements
// ===========================================================================

interface TrackKW extends Record<string, unknown> {
  items?: PLItemBase[];
}

export class Track extends EventModel implements ModelCollection<PLItemBase> {
  constructor(events: EventTree, kw: TrackKW) {
    super(events, kw);
  }
  at(i: number): PLItemBase | undefined {
    return (this._kw["items"] as PLItemBase[] | undefined)?.[i];
  }
  *[Symbol.iterator](): IterableIterator<PLItemBase> {
    for (const it of (this._kw["items"] as PLItemBase[] | undefined) ?? []) yield it;
  }
  private trackData(): TrackEvent | undefined {
    if (!this.events.has(TrackID.Data)) return undefined;
    return this.events.first(TrackID.Data) as TrackEvent;
  }
  private trackField<T = unknown>(prop: keyof TrackEventValue): T | undefined {
    return this.trackData()?.value[prop] as T | undefined;
  }
  get color(): RGBA | undefined {
    const v = this.trackField<number>("color");
    if (v == null) return undefined;
    const buf = new Uint8Array(4);
    new DataView(buf.buffer).setUint32(0, v >>> 0, true);
    return RGBA.fromBytes(buf);
  }
  get content_locked(): boolean | undefined {
    return this.trackField<boolean>("content_locked");
  }
  get enabled(): boolean | undefined {
    return this.trackField<boolean>("enabled");
  }
  get grouped(): boolean | undefined {
    return this.trackField<boolean>("grouped");
  }
  get height(): string | undefined {
    const f = this.trackField<number>("height");
    if (f == null) return undefined;
    return `${Math.trunc(f * 100)}%`;
  }
  get icon(): number | undefined {
    return this.trackField<number>("icon");
  }
  get iid(): number | undefined {
    return this.trackField<number>("iid");
  }
  get locked(): boolean | undefined {
    return this.trackField<boolean>("locked");
  }
  get motion(): TrackMotion | undefined {
    return this.trackField<TrackMotion>("motion");
  }
  get name(): string | undefined {
    return getEventValue<string>(this.events, TrackID.Name);
  }
  get position_sync(): TrackSync | undefined {
    return this.trackField<TrackSync>("position_sync");
  }
  get press(): TrackPress | undefined {
    return this.trackField<TrackPress>("press");
  }
  get tolerant(): boolean | undefined {
    return this.trackField<boolean>("tolerant");
  }
  get trigger_sync(): TrackSync | undefined {
    return this.trackField<TrackSync>("trigger_sync");
  }
  get queued(): boolean | undefined {
    return this.trackField<boolean>("queued");
  }
}

interface ArrangementKW extends Record<string, unknown> {
  channels: ChannelRack;
  patterns: Patterns;
  version: FLVersion;
}

export class Arrangement extends EventModel {
  constructor(events: EventTree, kw: ArrangementKW) {
    super(events, kw);
  }
  get iid(): number | undefined {
    return getEventValue<number>(this.events, ArrangementID.New);
  }
  get name(): string | undefined {
    return getEventValue<string>(this.events, ArrangementID.Name);
  }
  *timemarkers(): IterableIterator<TimeMarker> {
    for (const ed of this.events.group(...TimeMarkerIDSet)) yield new TimeMarker(ed);
  }
  *tracks(): IterableIterator<Track> {
    let plEvt: PlaylistEvent | undefined;
    const v = this._kw["version"] as FLVersion;
    const maxIdx = v.ge(new FLVersion(12, 9, 1)) ? 499 : 198;
    const channels = this._kw["channels"] as ChannelRack;
    const patterns = this._kw["patterns"] as Patterns;
    const channelMap = new Map<number, Channel>();
    for (const ch of channels) if (ch.iid != null) channelMap.set(ch.iid, ch);
    const patternMap = new Map<number, Pattern>();
    for (const p of patterns) if (p.iid != null) patternMap.set(p.iid, p);

    if (this.events.has(ArrangementID.Playlist)) {
      plEvt = this.events.first(ArrangementID.Playlist) as PlaylistEvent;
    }

    let trackIdx = 0;
    for (const ed of this.events.divide(TrackID.Data, ...TrackIDSet)) {
      if (!plEvt) {
        yield new Track(ed, { items: [] });
        trackIdx += 1;
        continue;
      }
      const items: PLItemBase[] = [];
      let i = 0;
      for (const item of plEvt.value) {
        if (maxIdx - item.track_rvidx !== trackIdx) {
          i += 1;
          continue;
        }
        if (item.item_index <= item.pattern_base) {
          const ch = channelMap.get(item.item_index);
          items.push(
            new ChannelPLItem(item as unknown as Record<string, unknown>, i, plEvt, {
              channel: ch,
            }),
          );
        } else {
          const num = item.item_index - item.pattern_base;
          const pat = patternMap.get(num);
          items.push(
            new PatternPLItem(item as unknown as Record<string, unknown>, i, plEvt, {
              pattern: pat,
            }),
          );
        }
        i += 1;
      }
      yield new Track(ed, { items });
      trackIdx += 1;
    }
  }
}

export class TimeSignature extends EventModel {
  get num(): number | undefined {
    return getEventValue<number>(this.events, ArrangementsID.TimeSigNum);
  }
  get beat(): number | undefined {
    return getEventValue<number>(this.events, ArrangementsID.TimeSigBeat);
  }
}

export class Arrangements extends EventModel implements ModelCollection<Arrangement> {
  constructor(events: EventTree, kw: ArrangementKW) {
    super(events, kw);
  }
  at(i: number | string): Arrangement | undefined {
    let idx = 0;
    for (const arr of this) {
      if (typeof i === "number" && idx === i) return arr;
      if (typeof i === "string" && arr.name === i) return arr;
      idx += 1;
    }
    return undefined;
  }
  *[Symbol.iterator](): IterableIterator<Arrangement> {
    let arrnewOccurred = false;
    const select = (e: AnyEvent): boolean | null => {
      if (e.id === ArrangementID.New) {
        if (arrnewOccurred) return false;
        arrnewOccurred = true;
      }
      if (
        ArrangementIDSet.has(e.id) ||
        TimeMarkerIDSet.has(e.id) ||
        TrackIDSet.has(e.id)
      ) {
        return true;
      }
      if (e.id === ArrangementsID.Current) return false;
      return null;
    };
    for (const ed of this.events.subtrees(select, this.size)) {
      yield new Arrangement(ed, this._kw as ArrangementKW);
    }
  }
  get size(): number {
    if (!this.events.has(ArrangementID.New)) {
      throw new NoModelsFound();
    }
    return this.events.count(ArrangementID.New);
  }
  get current(): Arrangement | undefined {
    if (!this.events.has(ArrangementsID.Current)) return undefined;
    const idx = this.events.first(ArrangementsID.Current).value as number;
    const all = [...this];
    if (idx >= 0 && idx < all.length) return all[idx];
    throw new ModelNotFound(idx);
  }
  get loop_pos(): [number, number] | undefined {
    if (this.events.has(ArrangementsID.PLSelection)) {
      const ev = this.events.first(ArrangementsID.PLSelection) as PLSelectionEvent;
      return [ev.value.start ?? 0, ev.value.end ?? 0];
    }
    if (this.events.has(ArrangementsID._LoopPos)) {
      return this.events.first(ArrangementsID._LoopPos).value as [number, number];
    }
    return undefined;
  }
  set loop_pos(value: [number, number]) {
    if (this.events.has(ArrangementsID.PLSelection)) {
      const ev = this.events.first(ArrangementsID.PLSelection) as PLSelectionEvent;
      ev.value.start = value[0];
      ev.value.end = value[1];
      return;
    }
    if (this.events.has(ArrangementsID._LoopPos)) {
      (this.events.first(ArrangementsID._LoopPos) as { value: [number, number] }).value = value;
      return;
    }
    throw new PropertyCannotBeSet(
      ArrangementsID.PLSelection,
      ArrangementsID._LoopPos,
    );
  }
  get max_tracks(): 500 | 199 {
    const v = this._kw["version"] as FLVersion;
    return v.ge(new FLVersion(12, 9, 1)) ? 500 : 199;
  }
  get time_signature(): TimeSignature {
    return new TimeSignature(
      this.events.subtree(
        (e) =>
          e.id === ArrangementsID.TimeSigNum ||
          e.id === ArrangementsID.TimeSigBeat,
      ),
    );
  }
}
