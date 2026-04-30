/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/channel.py`. Defines all channel-related event
 * structs and the model hierarchy: Channel, Sampler, Instrument, Layer,
 * Automation, AutomationPoint, ChannelRack, DisplayGroup, and the related
 * sub-models (Arp, Delay, Filter, FX, Envelope, etc.).
 */

import {
  BoolEvent,
  DATA,
  DWORD,
  EventBase,
  F32Event,
  I32Event,
  I8Event,
  ListEventBase,
  StructEventBase,
  TEXT,
  U16Event,
  U16TupleEvent,
  U32Event,
  U8Event,
  WORD,
  registerEvent,
  type AnyEvent,
  type EventTree,
} from "./events.js";
import {
  bytes,
  computed,
  flag,
  greedyBytes,
  greedyRange,
  i32le,
  ifThenElse,
  optional,
  prefixedArray,
  struct,
  u32le,
  u16le,
  u8,
  i8,
  f32le,
  f64le,
  type Schema,
  type Ctx,
} from "./binary/struct.js";
import {
  enumString,
  list2TupleInt32ul,
  linearMusical,
  log2Adapter,
  logNormal,
} from "./adapters.js";
import { EventModel, ItemModel, type ModelCollection } from "./models.js";
import {
  getEvent,
  getEventValue,
  getStructField,
  setEventValue,
  setStructField,
  getFlag,
  setFlag,
} from "./descriptors.js";
import {
  BooBass,
  FruitKick,
  Plucked,
  PluginID,
  PluginIDSet,
  VSTPlugin,
  getPluginFromEvents,
  type AnyPlugin,
} from "./plugin.js";
import { ChannelNotFound, ModelNotFound, NoModelsFound, PropertyCannotBeSet } from "./exceptions.js";
import { MusicalTime, type RGBA } from "./types.js";

// ===========================================================================
// Enums (numeric constants for parity with Python IntEnum)
// ===========================================================================

export const ArpDirection = {
  Off: 0,
  Up: 1,
  Down: 2,
  UpDownBounce: 3,
  UpDownSticky: 4,
  Random: 5,
} as const;
export type ArpDirection = typeof ArpDirection[keyof typeof ArpDirection];

export const DeclickMode = {
  OutOnly: 0,
  TransientNoBleeding: 1,
  Transient: 2,
  Generic: 3,
  Smooth: 4,
  Crossfade: 5,
} as const;
export type DeclickMode = typeof DeclickMode[keyof typeof DeclickMode];

export const FilterType = {
  FastLP: 0,
  LP: 1,
  BP: 2,
  HP: 3,
  BS: 4,
  LPx2: 5,
  SVFLP: 6,
  SVFLPx2: 7,
} as const;
export type FilterType = typeof FilterType[keyof typeof FilterType];

export const LFOShape = {
  Sine: 0,
  Triangle: 1,
  Pulse: 2,
} as const;
export type LFOShape = typeof LFOShape[keyof typeof LFOShape];

export const ReverbType = {
  A: 0,
  B: 65536,
} as const;
export type ReverbType = typeof ReverbType[keyof typeof ReverbType];

export const StretchMode = {
  Stretch: -1,
  Resample: 0,
  E3Generic: 1,
  E3Mono: 2,
  SliceStretch: 3,
  SliceMap: 4,
  Auto: 5,
  E2Generic: 6,
  E2Transient: 7,
  E2Mono: 8,
  E2Speech: 9,
} as const;
export type StretchMode = typeof StretchMode[keyof typeof StretchMode];

export const ChannelType = {
  Sampler: 0,
  Native: 2,
  Layer: 3,
  Instrument: 4,
  Automation: 5,
} as const;
export type ChannelType = typeof ChannelType[keyof typeof ChannelType];

// flags
const EnvLFOFlags = {
  EnvelopeTempoSync: 1 << 0,
  Unknown: 1 << 2,
  LFOTempoSync: 1 << 1,
  LFOPhaseRetrig: 1 << 5,
} as const;

const DelayFlags = {
  PingPong: 1 << 1,
  FatMode: 1 << 2,
} as const;

const PolyphonyFlags = {
  None: 0,
  Mono: 1 << 0,
  Porta: 1 << 1,
} as const;

const FXFlags = {
  FadeStereo: 1 << 0,
  Reverse: 1 << 1,
  Clip: 1 << 2,
  SwapStereo: 1 << 8,
} as const;

const LayerFlags = {
  Random: 1 << 0,
  Crossfade: 1 << 1,
} as const;

const SamplerFlags = {
  Resample: 1 << 0,
  LoadRegions: 1 << 1,
  LoadSliceMarkers: 1 << 2,
  UsesLoopPoints: 1 << 3,
  KeepOnDisk: 1 << 8,
} as const;

// ===========================================================================
// Struct events
// ===========================================================================

export interface AutomationPointValue {
  _offset: number;
  /**
   * Cumulative position computed at access time (not stored in the binary
   * payload). Populated by `AutomationPoint.position`.
   */
  position?: number;
  value: number;
  tension: number;
  _u1: Uint8Array;
}

export interface AutomationEventValue {
  _u1: Uint8Array;
  "lfo.amount": number;
  _u2: Uint8Array;
  _u3: Uint8Array;
  _u4: Uint8Array;
  _u5: Uint8Array;
  points: AutomationPointValue[];
  _u6: Uint8Array;
}

const automationPoint: Schema<AutomationPointValue> = struct({
  _offset: f64le,
  value: f64le,
  tension: f32le,
  _u1: bytes(4),
});

export class AutomationEvent extends StructEventBase<AutomationEventValue> {
  static override readonly STRUCT: Schema<AutomationEventValue> = struct({
    _u1: bytes(4),
    "lfo.amount": i32le,
    _u2: bytes(1),
    _u3: bytes(2),
    _u4: bytes(2),
    _u5: bytes(4),
    points: prefixedArray(u32le, automationPoint),
    _u6: greedyBytes,
  });
}

export interface DelayEventValue {
  feedback?: number;
  pan?: number;
  pitch_shift?: number;
  echoes?: number;
  time?: number;
}
export class DelayEvent extends StructEventBase<DelayEventValue> {
  static override readonly STRUCT: Schema<DelayEventValue> = struct({
    feedback: optional(u32le),
    pan: optional(i32le),
    pitch_shift: optional(i32le),
    echoes: optional(u32le),
    time: optional(u32le),
  });
}

export interface EnvelopeLFOEventValue {
  flags?: number;
  "envelope.enabled"?: number;
  "envelope.predelay"?: number;
  "envelope.attack"?: number;
  "envelope.hold"?: number;
  "envelope.decay"?: number;
  "envelope.sustain"?: number;
  "envelope.release"?: number;
  "envelope.amount"?: number;
  "lfo.predelay"?: number;
  "lfo.attack"?: number;
  "lfo.amount"?: number;
  "lfo.speed"?: number;
  "lfo.shape"?: number;
  "envelope.attack_tension"?: number;
  "envelope.decay_tension"?: number;
  "envelope.release_tension"?: number;
}
export class EnvelopeLFOEvent extends StructEventBase<EnvelopeLFOEventValue> {
  static override readonly STRUCT: Schema<EnvelopeLFOEventValue> = struct({
    flags: optional(i32le),
    "envelope.enabled": optional(i32le),
    "envelope.predelay": optional(i32le),
    "envelope.attack": optional(i32le),
    "envelope.hold": optional(i32le),
    "envelope.decay": optional(i32le),
    "envelope.sustain": optional(i32le),
    "envelope.release": optional(i32le),
    "envelope.amount": optional(i32le),
    "lfo.predelay": optional(u32le),
    "lfo.attack": optional(u32le),
    "lfo.amount": optional(i32le),
    "lfo.speed": optional(u32le),
    "lfo.shape": optional(i32le),
    "envelope.attack_tension": optional(i32le),
    "envelope.decay_tension": optional(i32le),
    "envelope.release_tension": optional(i32le),
  });
}

export interface LevelAdjustsEventValue {
  pan?: number;
  volume?: number;
  _u1?: number;
  mod_x?: number;
  mod_y?: number;
}
export class LevelAdjustsEvent extends StructEventBase<LevelAdjustsEventValue> {
  static override readonly STRUCT: Schema<LevelAdjustsEventValue> = struct({
    pan: optional(i32le),
    volume: optional(u32le),
    _u1: optional(u32le),
    mod_x: optional(i32le),
    mod_y: optional(i32le),
  });
}

export interface LevelsEventValue {
  pan?: number;
  volume?: number;
  pitch_shift?: number;
  "filter.mod_x"?: number;
  "filter.mod_y"?: number;
  "filter.type"?: number;
}
export class LevelsEvent extends StructEventBase<LevelsEventValue> {
  static override readonly STRUCT: Schema<LevelsEventValue> = struct({
    pan: optional(i32le),
    volume: optional(u32le),
    pitch_shift: optional(i32le),
    "filter.mod_x": optional(u32le),
    "filter.mod_y": optional(u32le),
    "filter.type": optional(u32le),
  });
}

export interface ParametersEventValue {
  _u1?: Uint8Array;
  "fx.remove_dc"?: boolean;
  "delay.flags"?: number;
  "keyboard.main_pitch"?: boolean;
  _u2?: Uint8Array;
  "arp.direction"?: number;
  "arp.range"?: number;
  "arp.chord"?: number;
  "arp.time"?: number;
  "arp.gate"?: number;
  "arp.slide"?: boolean;
  _u3?: Uint8Array;
  "time.full_porta"?: boolean;
  "keyboard.add_root"?: boolean;
  "time.gate"?: number;
  _u4?: Uint8Array;
  "keyboard.key_region"?: [number, number];
  _u5?: Uint8Array;
  "fx.normalize"?: boolean;
  "fx.inverted"?: boolean;
  _u6?: Uint8Array;
  "content.declick_mode"?: number;
  "fx.crossfade"?: number;
  "fx.trim"?: number;
  "arp.repeat"?: number;
  "stretching.time"?: MusicalTime;
  "stretching.pitch"?: number;
  "stretching.multiplier"?: number;
  "stretching.mode"?: number;
  _u7?: Uint8Array;
  "fx.start"?: number;
  _u8?: Uint8Array;
  "fx.length"?: number;
  _u9?: Uint8Array;
  "playback.start_offset"?: number;
  _u10?: Uint8Array;
  "fx.fix_trim"?: boolean;
  _extra: Uint8Array;
}
export class ParametersEvent extends StructEventBase<ParametersEventValue> {
  static override readonly STRUCT: Schema<ParametersEventValue> = struct({
    _u1: optional(bytes(9)),
    "fx.remove_dc": optional(flag),
    "delay.flags": optional(u8),
    "keyboard.main_pitch": optional(flag),
    _u2: optional(bytes(28)),
    "arp.direction": optional(u32le),
    "arp.range": optional(u32le),
    "arp.chord": optional(u32le),
    "arp.time": optional(f32le),
    "arp.gate": optional(f32le),
    "arp.slide": optional(flag),
    _u3: optional(bytes(1)),
    "time.full_porta": optional(flag),
    "keyboard.add_root": optional(flag),
    "time.gate": optional(u16le),
    _u4: optional(bytes(2)),
    "keyboard.key_region": optional(list2TupleInt32ul()),
    _u5: optional(bytes(4)),
    "fx.normalize": optional(flag),
    "fx.inverted": optional(flag),
    _u6: optional(bytes(1)),
    "content.declick_mode": optional(u8),
    "fx.crossfade": optional(u32le),
    "fx.trim": optional(u32le),
    "arp.repeat": optional(u32le),
    "stretching.time": optional(linearMusical),
    "stretching.pitch": optional(i32le),
    "stretching.multiplier": optional(log2Adapter(10000)),
    "stretching.mode": optional(i32le),
    _u7: optional(bytes(21)),
    "fx.start": optional(logNormal([0, 61440])),
    _u8: optional(bytes(4)),
    "fx.length": optional(logNormal([0, 61440])),
    _u9: optional(bytes(3)),
    "playback.start_offset": optional(u32le),
    _u10: optional(bytes(5)),
    "fx.fix_trim": optional(flag),
    _extra: greedyBytes,
  });
}

export interface PolyphonyEventValue {
  max?: number;
  slide?: number;
  flags?: number;
}
export class PolyphonyEvent extends StructEventBase<PolyphonyEventValue> {
  static override readonly STRUCT: Schema<PolyphonyEventValue> = struct({
    max: optional(u32le),
    slide: optional(u32le),
    flags: optional(u8),
  });
}

export interface TrackingEventValue {
  middle_value?: number;
  pan?: number;
  mod_x?: number;
  mod_y?: number;
}
export class TrackingEvent extends StructEventBase<TrackingEventValue> {
  static override readonly STRUCT: Schema<TrackingEventValue> = struct({
    middle_value: optional(u32le),
    pan: optional(i32le),
    mod_x: optional(i32le),
    mod_y: optional(i32le),
  });
}

// ===========================================================================
// Channel ID enums
// ===========================================================================

export const ChannelID = {
  IsEnabled: 0,
  _VolByte: 2,
  _PanByte: 3,
  Zipped: 15,
  PingPongLoop: 20,
  Type: 21,
  RoutedTo: 22,
  IsLocked: 32,
  New: WORD,
  FreqTilt: WORD + 5,
  FXFlags: WORD + 6,
  Cutoff: WORD + 7,
  _VolWord: WORD + 8,
  _PanWord: WORD + 9,
  Preamp: WORD + 10,
  FadeOut: WORD + 11,
  FadeIn: WORD + 12,
  Resonance: WORD + 19,
  StereoDelay: WORD + 21,
  Pogo: WORD + 22,
  TimeShift: WORD + 25,
  Children: WORD + 30,
  Swing: WORD + 33,
  RingMod: DWORD + 3,
  CutGroup: DWORD + 4,
  RootNote: DWORD + 7,
  DelayModXY: DWORD + 10,
  Reverb: DWORD + 11,
  _StretchTime: DWORD + 12,
  FineTune: DWORD + 14,
  SamplerFlags: DWORD + 15,
  LayerFlags: DWORD + 16,
  GroupNum: DWORD + 17,
  AUSampleRate: DWORD + 25,
  _Name: TEXT,
  SamplePath: TEXT + 4,
  Delay: DATA + 1,
  Parameters: DATA + 7,
  EnvelopeLFO: DATA + 10,
  Levels: DATA + 11,
  Polyphony: DATA + 13,
  Tracking: DATA + 20,
  LevelAdjusts: DATA + 21,
  Automation: DATA + 26,
} as const;

export const ChannelIDSet: ReadonlySet<number> = new Set(Object.values(ChannelID));

export const DisplayGroupID = {
  Name: TEXT + 39,
} as const;
export const DisplayGroupIDSet: ReadonlySet<number> = new Set(Object.values(DisplayGroupID));

export const RackID = {
  Swing: 11,
  _FitToSteps: 13,
  WindowHeight: DWORD + 5,
} as const;
export const RackIDSet: ReadonlySet<number> = new Set(Object.values(RackID));

// Register events ----------------------------------------------------------
registerEvent(ChannelID.IsEnabled, BoolEvent);
registerEvent(ChannelID._VolByte, U8Event);
registerEvent(ChannelID._PanByte, U8Event);
registerEvent(ChannelID.Zipped, BoolEvent);
registerEvent(ChannelID.PingPongLoop, BoolEvent);
registerEvent(ChannelID.Type, U8Event);
registerEvent(ChannelID.RoutedTo, I8Event);
registerEvent(ChannelID.IsLocked, BoolEvent);
registerEvent(ChannelID.New, U16Event);
registerEvent(ChannelID.FreqTilt, U16Event);
registerEvent(ChannelID.FXFlags, U16Event);
registerEvent(ChannelID.Cutoff, U16Event);
registerEvent(ChannelID._VolWord, U16Event);
registerEvent(ChannelID._PanWord, U16Event);
registerEvent(ChannelID.Preamp, U16Event);
registerEvent(ChannelID.FadeOut, U16Event);
registerEvent(ChannelID.FadeIn, U16Event);
registerEvent(ChannelID.Resonance, U16Event);
registerEvent(ChannelID.StereoDelay, U16Event);
registerEvent(ChannelID.Pogo, U16Event);
registerEvent(ChannelID.TimeShift, U16Event);
registerEvent(ChannelID.Children, U16Event);
registerEvent(ChannelID.Swing, U16Event);
registerEvent(ChannelID.RingMod, U16TupleEvent);
registerEvent(ChannelID.CutGroup, U16TupleEvent);
registerEvent(ChannelID.RootNote, U32Event);
registerEvent(ChannelID.DelayModXY, U16TupleEvent);
registerEvent(ChannelID.Reverb, U32Event);
registerEvent(ChannelID._StretchTime, F32Event);
registerEvent(ChannelID.FineTune, I32Event);
registerEvent(ChannelID.SamplerFlags, U32Event);
registerEvent(ChannelID.LayerFlags, U32Event);
registerEvent(ChannelID.GroupNum, I32Event);
registerEvent(ChannelID.AUSampleRate, U32Event);
registerEvent(ChannelID.Delay, DelayEvent);
registerEvent(ChannelID.Parameters, ParametersEvent);
registerEvent(ChannelID.EnvelopeLFO, EnvelopeLFOEvent);
registerEvent(ChannelID.Levels, LevelsEvent);
registerEvent(ChannelID.Polyphony, PolyphonyEvent);
registerEvent(ChannelID.Tracking, TrackingEvent);
registerEvent(ChannelID.LevelAdjusts, LevelAdjustsEvent);
registerEvent(ChannelID.Automation, AutomationEvent);
registerEvent(RackID.Swing, U8Event);
registerEvent(RackID._FitToSteps, U8Event);
registerEvent(RackID.WindowHeight, U32Event);

// ===========================================================================
// Sub-models
// ===========================================================================

export class DisplayGroup extends EventModel {
  get name(): string | undefined {
    return getEventValue<string>(this.events, DisplayGroupID.Name);
  }
}

export class Arp extends EventModel {
  get chord(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "arp.chord");
  }
  get direction(): ArpDirection | undefined {
    return getStructField<ArpDirection>(this.events, [ChannelID.Parameters], "arp.direction");
  }
  get gate(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "arp.gate");
  }
  get range(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "arp.range");
  }
  get repeat(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "arp.repeat");
  }
  get slide(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "arp.slide");
  }
  get time(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "arp.time");
  }
}

export class Delay extends EventModel {
  get echoes(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Delay], "echoes");
  }
  get fat_mode(): boolean | undefined {
    return getFlag(this.events, [ChannelID.Parameters], DelayFlags.FatMode, "delay.flags");
  }
  get feedback(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Delay], "feedback");
  }
  get mod_x(): number | undefined {
    if (!this.events.has(ChannelID.DelayModXY)) return undefined;
    return (this.events.first(ChannelID.DelayModXY).value as [number, number])[0];
  }
  set mod_x(v: number) {
    const ev = this.events.first(ChannelID.DelayModXY);
    const cur = ev.value as [number, number];
    (ev as { value: [number, number] }).value = [v, cur[1]];
  }
  get mod_y(): number | undefined {
    if (!this.events.has(ChannelID.DelayModXY)) return undefined;
    return (this.events.first(ChannelID.DelayModXY).value as [number, number])[1];
  }
  set mod_y(v: number) {
    const ev = this.events.first(ChannelID.DelayModXY);
    const cur = ev.value as [number, number];
    (ev as { value: [number, number] }).value = [cur[0], v];
  }
  get pan(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Delay], "pan");
  }
  get ping_pong(): boolean | undefined {
    return getFlag(this.events, [ChannelID.Parameters], DelayFlags.PingPong, "delay.flags");
  }
  get pitch_shift(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Delay], "pitch_shift");
  }
  get time(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Delay], "time");
  }
}

export class Filter extends EventModel {
  get mod_x(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Levels], "filter.mod_x");
  }
  get mod_y(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Levels], "filter.mod_y");
  }
  get type(): FilterType | undefined {
    return getStructField<FilterType>(this.events, [ChannelID.Levels], "filter.type");
  }
}

export class LevelAdjusts extends EventModel {
  get mod_x(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.LevelAdjusts], "mod_x");
  }
  get mod_y(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.LevelAdjusts], "mod_y");
  }
  get pan(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.LevelAdjusts], "pan");
  }
  get volume(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.LevelAdjusts], "volume");
  }
}

export class Time extends EventModel {
  get swing(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.Swing);
  }
  get gate(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "time.gate");
  }
  get shift(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.TimeShift);
  }
  get full_porta(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "time.full_porta");
  }
}

export class Reverb extends EventModel {
  get type(): ReverbType | undefined {
    if (!this.events.has(ChannelID.Reverb)) return undefined;
    const v = this.events.first(ChannelID.Reverb).value as number;
    return v >= ReverbType.B ? ReverbType.B : ReverbType.A;
  }
  get mix(): number | undefined {
    if (!this.events.has(ChannelID.Reverb)) return undefined;
    const v = this.events.first(ChannelID.Reverb).value as number;
    return v - (this.type ?? 0);
  }
}

export class FX extends EventModel {
  get boost(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.Preamp);
  }
  get clip(): boolean | undefined {
    return getFlag(this.events, [ChannelID.FXFlags], FXFlags.Clip, null);
  }
  get crossfade(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "fx.crossfade");
  }
  get cutoff(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.Cutoff);
  }
  get fade_in(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.FadeIn);
  }
  get fade_out(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.FadeOut);
  }
  get fade_stereo(): boolean | undefined {
    return getFlag(this.events, [ChannelID.FXFlags], FXFlags.FadeStereo, null);
  }
  get fix_trim(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "fx.fix_trim");
  }
  get freq_tilt(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.FreqTilt);
  }
  get inverted(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "fx.inverted");
  }
  get length(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "fx.length");
  }
  get normalize(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "fx.normalize");
  }
  get pogo(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.Pogo);
  }
  get remove_dc(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "fx.remove_dc");
  }
  get resonance(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.Resonance);
  }
  get reverb(): Reverb {
    return new Reverb(this.events.subtree((e) => e.id === ChannelID.Reverb));
  }
  get reverse(): boolean | undefined {
    return getFlag(this.events, [ChannelID.FXFlags], FXFlags.Reverse, null);
  }
  get ringmod(): [number, number] | undefined {
    return getEventValue<[number, number]>(this.events, ChannelID.RingMod);
  }
  get start(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "fx.start");
  }
  get stereo_delay(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.StereoDelay);
  }
  get swap_stereo(): boolean | undefined {
    return getFlag(this.events, [ChannelID.FXFlags], FXFlags.SwapStereo, null);
  }
  get trim(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "fx.trim");
  }
}

export class Envelope extends EventModel {
  private fld<T>(name: string): T | undefined {
    if (!this.events.has(ChannelID.EnvelopeLFO)) return undefined;
    const ev = this.events.first(ChannelID.EnvelopeLFO) as EnvelopeLFOEvent;
    return ev.value[name as keyof EnvelopeLFOEventValue] as T | undefined;
  }
  get enabled(): boolean | undefined {
    const v = this.fld<number>("envelope.enabled");
    return v == null ? undefined : Boolean(v);
  }
  get predelay(): number | undefined { return this.fld<number>("envelope.predelay"); }
  get amount(): number | undefined { return this.fld<number>("envelope.amount"); }
  get attack(): number | undefined { return this.fld<number>("envelope.attack"); }
  get hold(): number | undefined { return this.fld<number>("envelope.hold"); }
  get decay(): number | undefined { return this.fld<number>("envelope.decay"); }
  get sustain(): number | undefined { return this.fld<number>("envelope.sustain"); }
  get release(): number | undefined { return this.fld<number>("envelope.release"); }
  get synced(): boolean | undefined {
    const f = this.fld<number>("flags");
    return f == null ? undefined : (f & EnvLFOFlags.EnvelopeTempoSync) !== 0;
  }
  get attack_tension(): number | undefined { return this.fld<number>("envelope.attack_tension"); }
  get decay_tension(): number | undefined { return this.fld<number>("envelope.decay_tension"); }
  get release_tension(): number | undefined { return this.fld<number>("envelope.release_tension"); }
}

export class SamplerLFO extends EventModel {
  private fld<T>(name: string): T | undefined {
    if (!this.events.has(ChannelID.EnvelopeLFO)) return undefined;
    const ev = this.events.first(ChannelID.EnvelopeLFO) as EnvelopeLFOEvent;
    return ev.value[name as keyof EnvelopeLFOEventValue] as T | undefined;
  }
  get amount(): number | undefined { return this.fld<number>("lfo.amount"); }
  get attack(): number | undefined { return this.fld<number>("lfo.attack"); }
  get predelay(): number | undefined { return this.fld<number>("lfo.predelay"); }
  get speed(): number | undefined { return this.fld<number>("lfo.speed"); }
  get synced(): boolean | undefined {
    const f = this.fld<number>("flags");
    return f == null ? undefined : (f & EnvLFOFlags.LFOTempoSync) !== 0;
  }
  get retrig(): boolean | undefined {
    const f = this.fld<number>("flags");
    return f == null ? undefined : (f & EnvLFOFlags.LFOPhaseRetrig) !== 0;
  }
  get shape(): LFOShape | undefined { return this.fld<LFOShape>("lfo.shape"); }
}

export class Polyphony extends EventModel {
  get mono(): boolean | undefined {
    return getFlag(this.events, [ChannelID.Polyphony], PolyphonyFlags.Mono, "flags");
  }
  get porta(): boolean | undefined {
    return getFlag(this.events, [ChannelID.Polyphony], PolyphonyFlags.Porta, "flags");
  }
  get max(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Polyphony], "max");
  }
  get slide(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Polyphony], "slide");
  }
}

export class Tracking extends EventModel {
  get middle_value(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Tracking], "middle_value");
  }
  get mod_x(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Tracking], "mod_x");
  }
  get mod_y(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Tracking], "mod_y");
  }
  get pan(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Tracking], "pan");
  }
}

export class Keyboard extends EventModel {
  get fine_tune(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.FineTune);
  }
  get root_note(): number {
    return getEventValue<number>(this.events, ChannelID.RootNote) ?? 60;
  }
  get main_pitch(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "keyboard.main_pitch");
  }
  get add_root(): boolean | undefined {
    return getStructField<boolean>(this.events, [ChannelID.Parameters], "keyboard.add_root");
  }
  get key_region(): [number, number] | undefined {
    return getStructField<[number, number]>(this.events, [ChannelID.Parameters], "keyboard.key_region");
  }
}

export class Playback extends EventModel {
  get ping_pong_loop(): boolean | undefined {
    return getEventValue<boolean>(this.events, ChannelID.PingPongLoop);
  }
  get start_offset(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "playback.start_offset");
  }
  get use_loop_points(): boolean | undefined {
    return getFlag(this.events, [ChannelID.SamplerFlags], SamplerFlags.UsesLoopPoints, null);
  }
}

export class TimeStretching extends EventModel {
  get mode(): StretchMode | undefined {
    return getStructField<StretchMode>(this.events, [ChannelID.Parameters], "stretching.mode");
  }
  get multiplier(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "stretching.multiplier");
  }
  get pitch(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Parameters], "stretching.pitch");
  }
  get time(): MusicalTime | undefined {
    return getStructField<MusicalTime>(this.events, [ChannelID.Parameters], "stretching.time");
  }
}

export class Content extends EventModel {
  get declick_mode(): DeclickMode | undefined {
    return getStructField<DeclickMode>(this.events, [ChannelID.Parameters], "content.declick_mode");
  }
  get keep_on_disk(): boolean | undefined {
    return getFlag(this.events, [ChannelID.SamplerFlags], SamplerFlags.KeepOnDisk, null);
  }
  get load_regions(): boolean | undefined {
    return getFlag(this.events, [ChannelID.SamplerFlags], SamplerFlags.LoadRegions, null);
  }
  get load_slices(): boolean | undefined {
    return getFlag(this.events, [ChannelID.SamplerFlags], SamplerFlags.LoadSliceMarkers, null);
  }
  get resample(): boolean | undefined {
    return getFlag(this.events, [ChannelID.SamplerFlags], SamplerFlags.Resample, null);
  }
}

export class AutomationLFO extends EventModel {
  get amount(): number | undefined {
    return getStructField<number>(this.events, [ChannelID.Automation], "lfo.amount");
  }
}

export class AutomationPoint extends ItemModel<AutomationEvent> {
  /**
   * Cumulative position on the X-axis: the sum of `_offset` values of this
   * point and all earlier points in the same automation. Read-only.
   */
  get position(): number | undefined {
    const points = this._parent.value.points;
    let total = 0;
    for (let i = 0; i <= this._index; i++) {
      total += points[i]?._offset ?? 0;
    }
    return total;
  }
  get tension(): number | undefined {
    return this.getField<number>("tension");
  }
  set tension(value: number) {
    this.setField("tension", value);
  }
  get value(): number | undefined {
    return this.getField<number>("value");
  }
  set value(v: number) {
    this.setField("value", v);
  }
}

// ===========================================================================
// Channel & subclasses
// ===========================================================================

interface ChannelKW extends Record<string, unknown> {
  channels?: Record<number, Channel>;
  group?: DisplayGroup;
}

export class Channel extends EventModel {
  constructor(events: EventTree, kw?: ChannelKW) {
    super(events, kw);
  }

  get color(): RGBA | undefined {
    return getEventValue<RGBA>(this.events, PluginID.Color);
  }
  get internal_name(): string | undefined {
    return getEventValue<string>(this.events, PluginID.InternalName);
  }
  get enabled(): boolean | undefined {
    return getEventValue<boolean>(this.events, ChannelID.IsEnabled);
  }
  get group(): DisplayGroup | undefined {
    return this._kw["group"] as DisplayGroup | undefined;
  }
  get icon(): number | undefined {
    return getEventValue<number>(this.events, PluginID.Icon);
  }
  get iid(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.New);
  }
  get keyboard(): Keyboard {
    return new Keyboard(
      this.events.subtree(
        (e) =>
          e.id === ChannelID.FineTune ||
          e.id === ChannelID.RootNote ||
          e.id === ChannelID.Parameters,
      ),
    );
  }
  get locked(): boolean | undefined {
    return getEventValue<boolean>(this.events, ChannelID.IsLocked);
  }
  get name(): string | undefined {
    return (
      getEventValue<string>(this.events, PluginID.Name) ??
      getEventValue<string>(this.events, ChannelID._Name)
    );
  }
  get pan(): number | undefined {
    if (this.events.has(ChannelID.Levels)) {
      const ev = this.events.first(ChannelID.Levels) as LevelsEvent;
      return ev.value.pan;
    }
    for (const id of [ChannelID._PanWord, ChannelID._PanByte]) {
      if (this.events.has(id)) return this.events.first(id).value as number;
    }
    return undefined;
  }
  set pan(value: number) {
    if (this.events.has(ChannelID.Levels)) {
      const ev = this.events.first(ChannelID.Levels) as LevelsEvent;
      ev.value.pan = value;
      return;
    }
    for (const id of [ChannelID._PanWord, ChannelID._PanByte]) {
      if (this.events.has(id)) {
        (this.events.first(id) as { value: number }).value = value;
        return;
      }
    }
    throw new PropertyCannotBeSet();
  }
  get volume(): number | undefined {
    if (this.events.has(ChannelID.Levels)) {
      const ev = this.events.first(ChannelID.Levels) as LevelsEvent;
      return ev.value.volume;
    }
    for (const id of [ChannelID._VolWord, ChannelID._VolByte]) {
      if (this.events.has(id)) return this.events.first(id).value as number;
    }
    return undefined;
  }
  set volume(value: number) {
    if (this.events.has(ChannelID.Levels)) {
      const ev = this.events.first(ChannelID.Levels) as LevelsEvent;
      ev.value.volume = value;
      return;
    }
    for (const id of [ChannelID._VolWord, ChannelID._VolByte]) {
      if (this.events.has(id)) {
        (this.events.first(id) as { value: number }).value = value;
        return;
      }
    }
    throw new PropertyCannotBeSet();
  }
  get zipped(): boolean {
    return getEventValue<boolean>(this.events, ChannelID.Zipped) ?? false;
  }
  get display_name(): string | undefined {
    return this.name || this.internal_name;
  }
}

export class Automation extends Channel implements ModelCollection<AutomationPoint> {
  at(i: number): AutomationPoint | undefined {
    let idx = 0;
    for (const p of this) {
      if (idx === i) return p;
      idx += 1;
    }
    return undefined;
  }
  *[Symbol.iterator](): IterableIterator<AutomationPoint> {
    if (!this.events.has(ChannelID.Automation)) return;
    const ev = this.events.first(ChannelID.Automation) as AutomationEvent;
    let i = 0;
    for (const point of ev.value.points) {
      yield new AutomationPoint(point as unknown as Record<string, unknown>, i, ev);
      i += 1;
    }
  }
  get lfo(): AutomationLFO {
    return new AutomationLFO(this.events.subtree((e) => e.id === ChannelID.Automation));
  }
}

export class Layer extends Channel implements ModelCollection<Channel> {
  at(i: number | string): Channel | undefined {
    for (const ch of this) {
      if (typeof i === "number" && i === ch.iid) return ch;
    }
    return undefined;
  }
  *[Symbol.iterator](): IterableIterator<Channel> {
    if (!this.events.has(ChannelID.Children)) return;
    const channels = this._kw["channels"] as Record<number, Channel> | undefined;
    if (!channels) return;
    for (const ev of this.events.get(ChannelID.Children)) {
      const childIid = ev.value as number;
      const child = channels[childIid];
      if (child) yield child;
    }
  }
  get crossfade(): boolean | undefined {
    return getFlag(this.events, [ChannelID.LayerFlags], LayerFlags.Crossfade, null);
  }
  get random(): boolean | undefined {
    return getFlag(this.events, [ChannelID.LayerFlags], LayerFlags.Random, null);
  }
}

abstract class _SamplerInstrument extends Channel {
  get arp(): Arp {
    return new Arp(this.events.subtree((e) => e.id === ChannelID.Parameters));
  }
  get cut_group(): [number, number] | undefined {
    return getEventValue<[number, number]>(this.events, ChannelID.CutGroup);
  }
  get delay(): Delay {
    return new Delay(
      this.events.subtree(
        (e) =>
          e.id === ChannelID.Delay ||
          e.id === ChannelID.DelayModXY ||
          e.id === ChannelID.Parameters,
      ),
    );
  }
  get insert(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.RoutedTo);
  }
  get level_adjusts(): LevelAdjusts {
    return new LevelAdjusts(this.events.subtree((e) => e.id === ChannelID.LevelAdjusts));
  }
  get pitch_shift(): number | undefined {
    if (!this.events.has(ChannelID.Levels)) return undefined;
    return (this.events.first(ChannelID.Levels) as LevelsEvent).value.pitch_shift;
  }
  set pitch_shift(value: number) {
    if (!this.events.has(ChannelID.Levels)) {
      throw new PropertyCannotBeSet(ChannelID.Levels);
    }
    (this.events.first(ChannelID.Levels) as LevelsEvent).value.pitch_shift = value;
  }
  get polyphony(): Polyphony {
    return new Polyphony(this.events.subtree((e) => e.id === ChannelID.Polyphony));
  }
  get time(): Time {
    return new Time(
      this.events.subtree(
        (e) =>
          e.id === ChannelID.Swing ||
          e.id === ChannelID.TimeShift ||
          e.id === ChannelID.Parameters,
      ),
    );
  }
  /** A `{volume, keyboard}` map of `Tracking` instances if data exists. */
  get tracking(): Record<"volume" | "keyboard", Tracking> | undefined {
    if (!this.events.has(ChannelID.Tracking)) return undefined;
    const subs = [...this.events.separate(ChannelID.Tracking)].map((et) => new Tracking(et));
    if (subs.length < 2) return undefined;
    return { volume: subs[0]!, keyboard: subs[1]! };
  }
}

export class Instrument extends _SamplerInstrument {
  get plugin(): AnyPlugin | undefined {
    return getPluginFromEvents(this, [VSTPlugin, BooBass, FruitKick, Plucked]);
  }
}

const ENVELOPE_NAMES = ["Panning", "Volume", "Mod X", "Mod Y", "Pitch"] as const;
export type EnvelopeName = typeof ENVELOPE_NAMES[number];

export class Sampler extends _SamplerInstrument {
  get au_sample_rate(): number | undefined {
    return getEventValue<number>(this.events, ChannelID.AUSampleRate);
  }
  get content(): Content {
    return new Content(
      this.events.subtree(
        (e) => e.id === ChannelID.SamplerFlags || e.id === ChannelID.Parameters,
      ),
    );
  }
  get envelopes(): Record<EnvelopeName, Envelope> | undefined {
    if (!this.events.has(ChannelID.EnvelopeLFO)) return undefined;
    const subs = [...this.events.separate(ChannelID.EnvelopeLFO)].map((et) => new Envelope(et));
    if (subs.length < ENVELOPE_NAMES.length) return undefined;
    const out = {} as Record<EnvelopeName, Envelope>;
    ENVELOPE_NAMES.forEach((name, i) => (out[name] = subs[i]!));
    return out;
  }
  get filter(): Filter {
    return new Filter(this.events.subtree((e) => e.id === ChannelID.Levels));
  }
  get fx(): FX {
    const ids = new Set([
      ChannelID.Cutoff,
      ChannelID.FadeIn,
      ChannelID.FadeOut,
      ChannelID.FreqTilt,
      ChannelID.Parameters,
      ChannelID.Pogo,
      ChannelID.Preamp,
      ChannelID.Resonance,
      ChannelID.Reverb,
      ChannelID.RingMod,
      ChannelID.StereoDelay,
      ChannelID.FXFlags,
    ]);
    return new FX(this.events.subtree((e) => ids.has(e.id)));
  }
  get lfos(): Record<EnvelopeName, SamplerLFO> | undefined {
    if (!this.events.has(ChannelID.EnvelopeLFO)) return undefined;
    const subs = [...this.events.separate(ChannelID.EnvelopeLFO)].map((et) => new SamplerLFO(et));
    if (subs.length < ENVELOPE_NAMES.length) return undefined;
    const out = {} as Record<EnvelopeName, SamplerLFO>;
    ENVELOPE_NAMES.forEach((name, i) => (out[name] = subs[i]!));
    return out;
  }
  get playback(): Playback {
    return new Playback(
      this.events.subtree(
        (e) =>
          e.id === ChannelID.SamplerFlags ||
          e.id === ChannelID.PingPongLoop ||
          e.id === ChannelID.Parameters,
      ),
    );
  }
  get sample_path(): string | undefined {
    return getEventValue<string>(this.events, ChannelID.SamplePath);
  }
  get stretching(): TimeStretching {
    return new TimeStretching(this.events.subtree((e) => e.id === ChannelID.Parameters));
  }
}

// ===========================================================================
// ChannelRack
// ===========================================================================

interface ChannelRackKW extends Record<string, unknown> {
  channel_count?: number;
}

export class ChannelRack extends EventModel implements ModelCollection<Channel> {
  constructor(events: EventTree, kw?: ChannelRackKW) {
    super(events, kw);
  }
  at(i: number | string): Channel | undefined {
    for (const ch of this) {
      if (typeof i === "number" && i === ch.iid) return ch;
      if (typeof i === "string" && i === ch.display_name) return ch;
    }
    return undefined;
  }
  *[Symbol.iterator](): IterableIterator<Channel> {
    const groups = [...this.events.separate(DisplayGroupID.Name)].map((et) => new DisplayGroup(et));
    const chDict: Record<number, Channel> = {};
    const subtreesIter = this.events.divide(
      ChannelID.New,
      ...Object.values(ChannelID),
      ...Object.values(PluginID),
    );
    for (const et of subtreesIter) {
      let iid: number | undefined;
      let typ: number | undefined;
      let groupNum = 0;
      try {
        iid = et.first(ChannelID.New).value as number;
      } catch {
        // No iid -> skip but still yield (PyFLP yields the channel anyway).
      }
      try {
        typ = et.first(ChannelID.Type).value as number;
      } catch {
        /* ignore */
      }
      try {
        groupNum = et.first(ChannelID.GroupNum).value as number;
      } catch {
        /* ignore */
      }

      let Ctor: typeof Channel = Channel;
      if (typ === ChannelType.Automation) Ctor = Automation;
      else if (typ === ChannelType.Layer) Ctor = Layer;
      else if (typ === ChannelType.Sampler) Ctor = Sampler;
      else if (typ === ChannelType.Instrument || typ === ChannelType.Native) Ctor = Instrument;

      // Audio clips: stored as Instrument until a sample is loaded
      if (et.has(ChannelID.SamplePath) && et.has(PluginID.InternalName)) {
        const internalName = et.first(PluginID.InternalName).value as string;
        if (!internalName && Ctor === Instrument) Ctor = Sampler;
      }

      if (iid !== undefined) {
        const group = groups[groupNum];
        const ch = new Ctor(et, { channels: chDict, group });
        chDict[iid] = ch;
        yield ch;
      }
    }
  }
  get size(): number {
    if (!this.events.has(ChannelID.New)) {
      throw new NoModelsFound();
    }
    return this.events.count(ChannelID.New);
  }
  get fit_to_steps(): number | undefined {
    return getEventValue<number>(this.events, RackID._FitToSteps);
  }
  *groups(): IterableIterator<DisplayGroup> {
    for (const et of this.events.separate(DisplayGroupID.Name)) yield new DisplayGroup(et);
  }
  get height(): number | undefined {
    return getEventValue<number>(this.events, RackID.WindowHeight);
  }
  *automations(): IterableIterator<Automation> {
    for (const ch of this) if (ch instanceof Automation) yield ch;
  }
  *instruments(): IterableIterator<Instrument> {
    for (const ch of this) if (ch instanceof Instrument) yield ch;
  }
  *layers(): IterableIterator<Layer> {
    for (const ch of this) if (ch instanceof Layer) yield ch;
  }
  *samplers(): IterableIterator<Sampler> {
    for (const ch of this) if (ch instanceof Sampler) yield ch;
  }
  get swing(): number | undefined {
    return getEventValue<number>(this.events, RackID.Swing);
  }
}
