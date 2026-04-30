/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/mixer.py`.
 */

import {
  ColorEvent,
  DATA,
  DWORD,
  EventTree,
  I16Event,
  I32Event,
  ListEventBase,
  StructEventBase,
  TEXT,
  U16Event,
  U8Event,
  WORD,
  registerEvent,
  type AnyEvent,
} from "./events.js";
import {
  bytes,
  flag,
  greedyRange,
  i32le,
  optional,
  struct,
  u16le,
  u32le,
  u8,
  type Schema,
} from "./binary/struct.js";
import { EventModel, type ModelCollection } from "./models.js";
import { getEventValue, getFlag, getStructField } from "./descriptors.js";
import {
  FruityBalance,
  FruityBloodOverdrive,
  FruityCenter,
  FruityFastDist,
  FruityNotebook2,
  FruitySend,
  FruitySoftClipper,
  FruityStereoEnhancer,
  PluginID,
  PluginIDSet,
  Soundgoodizer,
  VSTPlugin,
  getPluginFromEvents,
  type AnyPlugin,
} from "./plugin.js";
import { ModelNotFound, NoModelsFound, PropertyCannotBeSet } from "./exceptions.js";
import { FLVersion, type RGBA } from "./types.js";

// ===========================================================================
// Flags / param IDs
// ===========================================================================

const InsertFlags = {
  None: 0,
  PolarityReversed: 1 << 0,
  SwapLeftRight: 1 << 1,
  EnableEffects: 1 << 2,
  Enabled: 1 << 3,
  DisableThreadedProcessing: 1 << 4,
  U5: 1 << 5,
  DockMiddle: 1 << 6,
  DockRight: 1 << 7,
  U8: 1 << 8,
  U9: 1 << 9,
  SeparatorShown: 1 << 10,
  Locked: 1 << 11,
  Solo: 1 << 12,
  U13: 1 << 13,
  U14: 1 << 14,
  AudioTrack: 1 << 15,
} as const;

export const MixerParamsID = {
  SlotEnabled: 0,
  SlotMix: 1,
  RouteVolStart: 64,
  Volume: 192,
  Pan: 193,
  StereoSeparation: 194,
  LowGain: 208,
  MidGain: 209,
  HighGain: 210,
  LowFreq: 216,
  MidFreq: 217,
  HighFreq: 218,
  LowQ: 224,
  MidQ: 225,
  HighQ: 226,
} as const;
export type MixerParamsID = typeof MixerParamsID[keyof typeof MixerParamsID];

// ===========================================================================
// Struct events
// ===========================================================================

export interface InsertFlagsValue {
  _u1?: Uint8Array;
  flags?: number;
  _u2?: Uint8Array;
}
export class InsertFlagsEvent extends StructEventBase<InsertFlagsValue> {
  static override readonly STRUCT: Schema<InsertFlagsValue> = struct({
    _u1: optional(bytes(4)),
    flags: optional(u32le),
    _u2: optional(bytes(4)),
  });
}

export class InsertRoutingEvent extends ListEventBase<boolean> {
  static override readonly STRUCT: Schema<boolean[]> = greedyRange(flag);
}

export interface MixerParamItem {
  _u4: Uint8Array;
  id: number;
  _u1: number;
  channel_data: number;
  msg: number;
}

/**
 * `MixerParamsEvent` — a flat list of param items. After parsing, items
 * are also indexed into `items_` by insert/slot index for efficient access.
 */
export class MixerParamsEvent extends ListEventBase<MixerParamItem> {
  static override readonly STRUCT: Schema<MixerParamItem[]> = greedyRange(
    struct({
      _u4: bytes(4),
      id: u8,
      _u1: u8,
      channel_data: u16le,
      msg: i32le,
    }),
  );

  /** Per-insert grouping: insert idx -> { slots[slotIdx][paramId], own[paramId] }. */
  declare items_: Map<number, InsertItems>;

  protected override parseValue(data: Uint8Array): MixerParamItem[] {
    const items = super.parseValue(data);
    this.items_ = new Map();
    for (const item of items) {
      const insertIdx = (item.channel_data >> 6) & 0x7f;
      const slotIdx = item.channel_data & 0x3f;
      let bucket = this.items_.get(insertIdx);
      if (!bucket) {
        bucket = { slots: new Map(), own: new Map() };
        this.items_.set(insertIdx, bucket);
      }
      if (item.id === MixerParamsID.SlotEnabled || item.id === MixerParamsID.SlotMix) {
        let slot = bucket.slots.get(slotIdx);
        if (!slot) {
          slot = new Map();
          bucket.slots.set(slotIdx, slot);
        }
        slot.set(item.id, item);
      } else {
        bucket.own.set(item.id, item);
      }
    }
    return items;
  }
}

export interface InsertItems {
  /** Per-slot map of param-id to item. */
  slots: Map<number, Map<number, MixerParamItem>>;
  /** Insert-level params: param-id to item. */
  own: Map<number, MixerParamItem>;
}

// ===========================================================================
// Mixer ID enums
// ===========================================================================

export const InsertID = {
  Icon: WORD + 31,
  Output: DWORD + 19,
  Color: DWORD + 21,
  Input: DWORD + 26,
  Name: TEXT + 12,
  Routing: DATA + 27,
  Flags: DATA + 28,
} as const;
export const InsertIDSet: ReadonlySet<number> = new Set(Object.values(InsertID));

export const MixerID = {
  APDC: 29,
  Params: DATA + 17,
} as const;
export const MixerIDSet: ReadonlySet<number> = new Set(Object.values(MixerID));

export const SlotID = {
  Index: WORD + 34,
} as const;
export const SlotIDSet: ReadonlySet<number> = new Set(Object.values(SlotID));

registerEvent(InsertID.Icon, I16Event);
registerEvent(InsertID.Output, I32Event);
registerEvent(InsertID.Color, ColorEvent);
registerEvent(InsertID.Input, I32Event);
registerEvent(InsertID.Routing, InsertRoutingEvent);
registerEvent(InsertID.Flags, InsertFlagsEvent);
registerEvent(MixerID.APDC, U8Event);
registerEvent(MixerID.Params, MixerParamsEvent);
registerEvent(SlotID.Index, U16Event);

// ===========================================================================
// InsertEQ / Slot / Insert / Mixer
// ===========================================================================

export const InsertDock = {
  Left: 1,
  Middle: 2,
  Right: 3,
} as const;
export type InsertDock = typeof InsertDock[keyof typeof InsertDock];

export class InsertEQBand {
  constructor(
    public gainItem?: MixerParamItem,
    public freqItem?: MixerParamItem,
    public resoItem?: MixerParamItem,
  ) {}
  get gain(): number | undefined {
    return this.gainItem?.msg;
  }
  set gain(v: number) {
    if (this.gainItem) this.gainItem.msg = v;
  }
  get freq(): number | undefined {
    return this.freqItem?.msg;
  }
  set freq(v: number) {
    if (this.freqItem) this.freqItem.msg = v;
  }
  get reso(): number | undefined {
    return this.resoItem?.msg;
  }
  set reso(v: number) {
    if (this.resoItem) this.resoItem.msg = v;
  }
}

export class InsertEQ {
  constructor(private params: InsertItems) {}
  private band(freqId: number, gainId: number, resoId: number): InsertEQBand {
    return new InsertEQBand(
      this.params.own.get(gainId),
      this.params.own.get(freqId),
      this.params.own.get(resoId),
    );
  }
  get low(): InsertEQBand {
    return this.band(MixerParamsID.LowFreq, MixerParamsID.LowGain, MixerParamsID.LowQ);
  }
  get mid(): InsertEQBand {
    return this.band(MixerParamsID.MidFreq, MixerParamsID.MidGain, MixerParamsID.MidQ);
  }
  get high(): InsertEQBand {
    return this.band(MixerParamsID.HighFreq, MixerParamsID.HighGain, MixerParamsID.HighQ);
  }
}

interface SlotKW extends Record<string, unknown> {
  params?: Map<number, MixerParamItem>;
}

/**
 * A single effect slot inside an insert. Mirrors `pyflp.mixer.Slot`.
 */
export class Slot extends EventModel {
  constructor(events: EventTree, kw?: SlotKW) {
    super(events, kw);
  }
  private paramItem(paramId: number): MixerParamItem | undefined {
    return (this._kw["params"] as Map<number, MixerParamItem> | undefined)?.get(paramId);
  }
  get color(): RGBA | undefined {
    return getEventValue<RGBA>(this.events, PluginID.Color);
  }
  get iid(): number | undefined {
    return getEventValue<number>(this.events, SlotID.Index);
  }
  get internal_name(): string | undefined {
    return getEventValue<string>(this.events, PluginID.InternalName);
  }
  get enabled(): boolean | undefined {
    const item = this.paramItem(MixerParamsID.SlotEnabled);
    return item ? Boolean(item.msg) : undefined;
  }
  set enabled(v: boolean) {
    const item = this.paramItem(MixerParamsID.SlotEnabled);
    if (!item) throw new PropertyCannotBeSet(MixerParamsID.SlotEnabled);
    item.msg = v ? 1 : 0;
  }
  get icon(): number | undefined {
    return getEventValue<number>(this.events, PluginID.Icon);
  }
  get index(): number | undefined {
    return getEventValue<number>(this.events, SlotID.Index);
  }
  get mix(): number | undefined {
    return this.paramItem(MixerParamsID.SlotMix)?.msg;
  }
  set mix(v: number) {
    const item = this.paramItem(MixerParamsID.SlotMix);
    if (!item) throw new PropertyCannotBeSet(MixerParamsID.SlotMix);
    item.msg = v;
  }
  get name(): string | undefined {
    return getEventValue<string>(this.events, PluginID.Name);
  }
  get plugin(): AnyPlugin | undefined {
    return getPluginFromEvents(this, [
      VSTPlugin,
      FruityBalance,
      FruityBloodOverdrive,
      FruityCenter,
      FruityFastDist,
      FruityNotebook2,
      FruitySend,
      FruitySoftClipper,
      FruityStereoEnhancer,
      Soundgoodizer,
    ]);
  }
}

interface InsertKW extends Record<string, unknown> {
  iid: number;
  max_slots: number;
  params?: InsertItems;
}

export class Insert extends EventModel implements ModelCollection<Slot> {
  constructor(events: EventTree, kw: InsertKW) {
    super(events, kw);
  }
  at(i: number | string): Slot | undefined {
    let idx = 0;
    for (const slot of this) {
      if (typeof i === "number" && idx === i) return slot;
      if (typeof i === "string" && slot.name === i) return slot;
      idx += 1;
    }
    return undefined;
  }
  get iid(): number {
    return this._kw["iid"] as number;
  }
  *[Symbol.iterator](): IterableIterator<Slot> {
    const params = this._kw["params"] as InsertItems | undefined;
    const allowed = new Set<number>([...SlotIDSet, ...PluginIDSet]);
    let idx = 0;
    for (const ed of this.events.divide(SlotID.Index, ...allowed)) {
      yield new Slot(ed, { params: params?.slots.get(idx) });
      idx += 1;
    }
  }
  get size(): number {
    try {
      return this.events.count(SlotID.Index);
    } catch {
      return Array.from(this).length;
    }
  }
  get bypassed(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.EnableEffects, "flags", true);
  }
  get channels_swapped(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.SwapLeftRight, "flags");
  }
  get color(): RGBA | undefined {
    return getEventValue<RGBA>(this.events, InsertID.Color);
  }
  get dock(): InsertDock | undefined {
    if (!this.events.has(InsertID.Flags)) return undefined;
    const ev = this.events.first(InsertID.Flags) as InsertFlagsEvent;
    const flags = ev.value.flags ?? 0;
    if (flags & InsertFlags.DockMiddle) return InsertDock.Middle;
    if (flags & InsertFlags.DockRight) return InsertDock.Right;
    return InsertDock.Left;
  }
  get enabled(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.Enabled, "flags");
  }
  get eq(): InsertEQ {
    const params = this._kw["params"] as InsertItems | undefined;
    return new InsertEQ(params ?? { slots: new Map(), own: new Map() });
  }
  get icon(): number | undefined {
    return getEventValue<number>(this.events, InsertID.Icon);
  }
  get input(): number | undefined {
    return getEventValue<number>(this.events, InsertID.Input);
  }
  get is_solo(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.Solo, "flags");
  }
  get locked(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.Locked, "flags");
  }
  get name(): string | undefined {
    return getEventValue<string>(this.events, InsertID.Name);
  }
  get output(): number | undefined {
    return getEventValue<number>(this.events, InsertID.Output);
  }
  get pan(): number | undefined {
    const params = this._kw["params"] as InsertItems | undefined;
    return params?.own.get(MixerParamsID.Pan)?.msg;
  }
  get polarity_reversed(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.PolarityReversed, "flags");
  }
  *routes(): IterableIterator<number> {
    if (!this.events.has(InsertID.Routing)) return;
    const routingEv = this.events.first(InsertID.Routing) as InsertRoutingEvent;
    const params = this._kw["params"] as InsertItems | undefined;
    if (!params) return;
    const iter = routingEv.value[Symbol.iterator]();
    for (const [id, item] of params.own) {
      if (id < MixerParamsID.RouteVolStart) continue;
      const next = iter.next();
      if (next.done) continue;
      if (next.value) yield item.msg;
    }
  }
  get separator_shown(): boolean | undefined {
    return getFlag(this.events, [InsertID.Flags], InsertFlags.SeparatorShown, "flags");
  }
  get stereo_separation(): number | undefined {
    const params = this._kw["params"] as InsertItems | undefined;
    return params?.own.get(MixerParamsID.StereoSeparation)?.msg;
  }
  get volume(): number | undefined {
    const params = this._kw["params"] as InsertItems | undefined;
    return params?.own.get(MixerParamsID.Volume)?.msg;
  }
}

interface MixerKW extends Record<string, unknown> {
  version: FLVersion;
}

const MAX_INSERTS_BY_VERSION: Array<[FLVersion, number]> = [
  [new FLVersion(1, 6, 5), 5],
  [new FLVersion(2, 0, 1), 8],
  [new FLVersion(3, 0, 0), 18],
  [new FLVersion(3, 3, 0), 20],
  [new FLVersion(4, 0, 0), 64],
  [new FLVersion(9, 0, 0), 105],
  [new FLVersion(12, 9, 0), 127],
];
const MAX_SLOTS_BY_VERSION: Array<[FLVersion, number]> = [
  [new FLVersion(1, 6, 5), 4],
  [new FLVersion(3, 3, 0), 8],
];

export class Mixer extends EventModel implements ModelCollection<Insert> {
  constructor(events: EventTree, kw: MixerKW) {
    super(events, kw);
  }

  at(i: number | string): Insert | undefined {
    let idx = 0;
    for (const insert of this) {
      if (typeof i === "number" && idx === i + 1) return insert;
      if (typeof i === "string" && insert.name === i) return insert;
      idx += 1;
    }
    return undefined;
  }

  *[Symbol.iterator](): IterableIterator<Insert> {
    const select = (e: AnyEvent): boolean | null => {
      if (e.id === InsertID.Output) return false;
      if (InsertIDSet.has(e.id) || PluginIDSet.has(e.id) || SlotIDSet.has(e.id)) return true;
      return null;
    };

    let params: Map<number, InsertItems> | undefined;
    if (this.events.has(MixerID.Params)) {
      const ev = this.events.first(MixerID.Params) as MixerParamsEvent;
      params = ev.items_;
    }

    let i = 0;
    for (const ed of this.events.subtrees(select, this.max_inserts)) {
      const insertParams = params?.get(i);
      yield new Insert(ed, {
        iid: i - 1,
        max_slots: this.max_slots,
        params: insertParams,
      });
      i += 1;
    }
  }

  get size(): number {
    if (!this.events.has(InsertID.Flags)) {
      throw new NoModelsFound();
    }
    return this.events.count(InsertID.Flags);
  }

  get apdc(): boolean | undefined {
    const v = getEventValue<number>(this.events, MixerID.APDC);
    return v == null ? undefined : Boolean(v);
  }

  get max_inserts(): number {
    const v = this._kw["version"] as FLVersion;
    for (const [k, val] of MAX_INSERTS_BY_VERSION) {
      if (v.le(k)) return val;
    }
    return 127;
  }

  get max_slots(): number {
    const v = this._kw["version"] as FLVersion;
    for (const [k, val] of MAX_SLOTS_BY_VERSION) {
      if (v.le(k)) return val;
    }
    return 10;
  }
}
