/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/plugin.py`. Defines all plugin event classes,
 * the `_PluginBase` model hierarchy, native plugin classes, the VST
 * wrapper, and the dynamic-type lookup helper used by the top-level parser.
 */

import {
  ColorEvent,
  DATA,
  DWORD,
  EventBase,
  StructEventBase,
  TEXT,
  U32Event,
  UnknownDataEvent,
  registerEvent,
  type AnyEvent,
  type EventCtor,
} from "./events.js";
import {
  bytes,
  flag,
  greedyBytes,
  greedyRange,
  greedyString,
  i32le,
  ifCond,
  optional,
  prefixed,
  param,
  parentParam,
  paddedString,
  struct,
  switchOn,
  u8,
  u16le,
  u32le,
  u64le,
  varInt,
  type Ctx,
  type Schema,
} from "./binary/struct.js";
import { fourByteBool, enumString } from "./adapters.js";
import { EventModel } from "./models.js";
import { getEvent, getEventValue, getStructField, setStructField } from "./descriptors.js";
import type { RGBA } from "./types.js";

// ===========================================================================
// PluginID enum
// ===========================================================================

export const PluginID = {
  Color: DWORD,
  Icon: DWORD + 27,
  InternalName: TEXT + 9,
  Name: TEXT + 11,
  Wrapper: DATA + 4,
  Data: DATA + 5,
} as const;

export const PluginIDSet: ReadonlySet<number> = new Set(Object.values(PluginID));

// Register typed events for the parser
registerEvent(PluginID.Color, ColorEvent);
registerEvent(PluginID.Icon, U32Event);
// PluginID.InternalName / Name / Data resolved dynamically by parser
// PluginID.Wrapper registered after WrapperEvent definition

// ===========================================================================
// Wrapper flag/page enums
// ===========================================================================

export const WrapperFlags = {
  Visible: 1 << 0,
  Disabled: 1 << 1,
  Detached: 1 << 2,
  Generator: 1 << 4,
  SmartDisable: 1 << 5,
  ThreadedProcessing: 1 << 6,
  DemoMode: 1 << 7,
  HideSettings: 1 << 8,
  Minimized: 1 << 9,
  DirectX: 1 << 16,
  EditorSize: 2 << 16,
} as const;

export const WrapperPage = {
  Editor: 0,
  Settings: 1,
  Sample: 3,
  Envelope: 4,
  Miscellaneous: 5,
} as const;
export type WrapperPage = typeof WrapperPage[keyof typeof WrapperPage];

// ===========================================================================
// WrapperEvent
// ===========================================================================

export interface WrapperValue {
  _u1?: Uint8Array;
  flags?: number;
  _u2?: Uint8Array;
  page?: number;
  _u3?: Uint8Array;
  width?: number;
  height?: number;
  _extra: Uint8Array;
}

export class WrapperEvent extends StructEventBase<WrapperValue> {
  static override readonly STRUCT: Schema<WrapperValue> = struct({
    _u1: optional(bytes(16)),
    flags: optional(u16le),
    _u2: optional(bytes(2)),
    page: optional(u8),
    _u3: optional(bytes(23)),
    width: optional(u32le),
    height: optional(u32le),
    _extra: greedyBytes,
  });
}

registerEvent(PluginID.Wrapper, WrapperEvent);

// ===========================================================================
// Native plugin events
// ===========================================================================

export interface BooBassValue {
  _u1?: Uint8Array;
  bass: number;
  mid: number;
  high: number;
}
export class BooBassEvent extends StructEventBase<BooBassValue> {
  static override readonly STRUCT: Schema<BooBassValue> = struct({
    _u1: ifCond((c) => parentParam(c, "len") === 16, bytes(4)),
    bass: u32le,
    mid: u32le,
    high: u32le,
  });
}

export interface FruitKickValue {
  _u1: Uint8Array;
  max_freq: number;
  min_freq: number;
  freq_decay: number;
  amp_decay: number;
  click: number;
  distortion: number;
  _u2: Uint8Array;
}
export class FruitKickEvent extends StructEventBase<FruitKickValue> {
  static override readonly STRUCT: Schema<FruitKickValue> = struct({
    _u1: bytes(4),
    max_freq: i32le,
    min_freq: i32le,
    freq_decay: u32le,
    amp_decay: u32le,
    click: u32le,
    distortion: u32le,
    _u2: bytes(4),
  });
}

export interface FruityBalanceValue {
  pan: number;
  volume: number;
}
export class FruityBalanceEvent extends StructEventBase<FruityBalanceValue> {
  static override readonly STRUCT: Schema<FruityBalanceValue> = struct({
    pan: u32le,
    volume: u32le,
  });
}

export interface FruityBloodOverdriveValue {
  plugin_marker?: Uint8Array;
  pre_band: number;
  color: number;
  pre_amp: number;
  x100: boolean;
  post_filter: number;
  post_gain: number;
  _u1: Uint8Array;
  _u2: Uint8Array;
}
export class FruityBloodOverdriveEvent extends StructEventBase<FruityBloodOverdriveValue> {
  static override readonly STRUCT: Schema<FruityBloodOverdriveValue> = struct({
    plugin_marker: ifCond((c) => parentParam(c, "len") === 36, bytes(4)),
    pre_band: u32le,
    color: u32le,
    pre_amp: u32le,
    x100: fourByteBool,
    post_filter: u32le,
    post_gain: u32le,
    _u1: bytes(4),
    _u2: bytes(4),
  });
}

export interface FruityCenterValue {
  _u1?: Uint8Array;
  enabled: boolean;
}
export class FruityCenterEvent extends StructEventBase<FruityCenterValue> {
  static override readonly STRUCT: Schema<FruityCenterValue> = struct({
    _u1: ifCond((c) => parentParam(c, "len") === 8, bytes(4)),
    enabled: fourByteBool,
  });
}

export interface FruityFastDistValue {
  pre: number;
  threshold: number;
  kind: string; // "A" | "B"
  mix: number;
  post: number;
}
export class FruityFastDistEvent extends StructEventBase<FruityFastDistValue> {
  static override readonly STRUCT: Schema<FruityFastDistValue> = struct({
    pre: u32le,
    threshold: u32le,
    kind: enumString(u32le, { A: 0, B: 1 }),
    mix: u32le,
    post: u32le,
  });
}

export interface FruityNotebook2Page {
  index: number;
  length?: number;
  value?: string;
}
export interface FruityNotebook2Value {
  _u1: Uint8Array;
  active_page: number;
  pages: FruityNotebook2Page[];
  editable: boolean;
}
export class FruityNotebook2Event extends StructEventBase<FruityNotebook2Value> {
  static override readonly STRUCT: Schema<FruityNotebook2Value> = struct({
    _u1: bytes(4),
    active_page: u32le,
    pages: greedyRange<FruityNotebook2Page>({
      parse: (r, ctx) => {
        const idx = r.readI32();
        const item: FruityNotebook2Page = { index: idx };
        if (idx === -1) return item;
        const len = varInt.parse(r, ctx);
        const utf16Bytes = r.readBytes(len * 2);
        const dec = new TextDecoder("utf-16le").decode(utf16Bytes);
        item.length = len;
        item.value = dec;
        return item;
      },
      build: (w, item, ctx) => {
        w.writeI32(item.index);
        if (item.index === -1) return;
        const len = item.length ?? (item.value ?? "").length;
        varInt.build(w, len, ctx);
        const enc = new Uint8Array(len * 2);
        const s = item.value ?? "";
        for (let i = 0; i < len; i++) {
          const cp = s.charCodeAt(i);
          enc[i * 2] = cp & 0xff;
          enc[i * 2 + 1] = (cp >>> 8) & 0xff;
        }
        w.writeBytes(enc);
      },
    }),
    editable: flag,
  });
}

export interface FruitySendValue {
  pan: number;
  dry: number;
  volume: number;
  send_to: number;
}
export class FruitySendEvent extends StructEventBase<FruitySendValue> {
  static override readonly STRUCT: Schema<FruitySendValue> = struct({
    pan: i32le,
    dry: u32le,
    volume: u32le,
    send_to: i32le,
  });
}

export interface FruitySoftClipperValue {
  threshold: number;
  post: number;
}
export class FruitySoftClipperEvent extends StructEventBase<FruitySoftClipperValue> {
  static override readonly STRUCT: Schema<FruitySoftClipperValue> = struct({
    threshold: u32le,
    post: u32le,
  });
}

export interface FruityStereoEnhancerValue {
  pan: number;
  volume: number;
  stereo_separation: number;
  phase_offset: number;
  effect_position: string; // "pre" | "post"
  phase_inversion: string; // "none" | "left" | "right"
}
export class FruityStereoEnhancerEvent extends StructEventBase<FruityStereoEnhancerValue> {
  static override readonly STRUCT: Schema<FruityStereoEnhancerValue> = struct({
    pan: i32le,
    volume: u32le,
    stereo_separation: u32le,
    phase_offset: u32le,
    effect_position: enumString(u32le, { pre: 0, post: 1 }),
    phase_inversion: enumString(u32le, { none: 0, left: 1, right: 2 }),
  });
}

export interface PluckedValue {
  decay: number;
  color: number;
  normalize: boolean;
  gate: boolean;
  widen: boolean;
}
export class PluckedEvent extends StructEventBase<PluckedValue> {
  static override readonly STRUCT: Schema<PluckedValue> = struct({
    decay: u32le,
    color: u32le,
    normalize: fourByteBool,
    gate: fourByteBool,
    widen: fourByteBool,
  });
}

export interface SoundgoodizerValue {
  _u1?: Uint8Array;
  mode: string; // "A" | "B" | "C" | "D"
  amount: number;
}
export class SoundgoodizerEvent extends StructEventBase<SoundgoodizerValue> {
  static override readonly STRUCT: Schema<SoundgoodizerValue> = struct({
    _u1: ifCond((c) => parentParam(c, "len") === 12, bytes(4)),
    mode: enumString(u32le, { A: 0, B: 1, C: 2, D: 3 }),
    amount: u32le,
  });
}

/** Placeholder event type for unimplemented native PluginID.Data events. */
export const NativePluginEvent = UnknownDataEvent;

// ===========================================================================
// VSTPluginEvent
// ===========================================================================

export const VSTPluginEventID = {
  MIDI: 1,
  Flags: 2,
  IO: 30,
  Inputs: 31,
  Outputs: 32,
  PluginInfo: 50,
  FourCC: 51,
  GUID: 52,
  State: 53,
  Name: 54,
  PluginPath: 55,
  Vendor: 56,
  _57: 57,
} as const;

export const VSTFlags = {
  SendPBRange: 1 << 0,
  FixedSizeBuffers: 1 << 1,
  NotifyRender: 1 << 2,
  ProcessInactive: 1 << 3,
  DontSendRelVelo: 1 << 5,
  DontNotifyChanges: 1 << 6,
  SendLoopPos: 1 << 11,
  AllowThreaded: 1 << 12,
  KeepFocus: 1 << 15,
  DontKeepCPUState: 1 << 16,
  SendModX: 1 << 17,
  LoadBridged: 1 << 18,
  ExternalWindow: 1 << 21,
  UpdateWhenHidden: 1 << 23,
  DontResetOnTransport: 1 << 25,
  DPIAwareBridged: 1 << 26,
  AcceptFileDrop: 1 << 28,
  AllowSmartDisable: 1 << 29,
  ScaleEditor: 1 << 30,
  // 1 << 31 wraps to negative in 32-bit signed; use unsigned arithmetic
  DontUseTimeOffset: 0x80000000,
} as const;

export const VSTFlags2 = {
  ProcessMaxSize: 1 << 0,
  UseMaxFromHost: 1 << 1,
} as const;

export interface VSTMidiSubvalue {
  input?: number;
  output?: number;
  pb_range?: number;
  _extra: Uint8Array;
}
const _VSTMidiStruct: Schema<VSTMidiSubvalue> = struct({
  input: optional(i32le),
  output: optional(i32le),
  pb_range: optional(u32le),
  _extra: greedyBytes,
});

export interface VSTFlagsSubvalue {
  _u1?: Uint8Array;
  flags?: number;
  flags2?: number;
  _u2?: Uint8Array;
  fast_idle?: boolean;
  _extra: Uint8Array;
}
const _VSTFlagsStruct: Schema<VSTFlagsSubvalue> = struct({
  _u1: optional(bytes(9)),
  flags: optional(u32le),
  flags2: optional(u32le),
  _u2: optional(bytes(5)),
  fast_idle: optional(flag),
  _extra: greedyBytes,
});

export type VSTSubData =
  | VSTMidiSubvalue
  | VSTFlagsSubvalue
  | string
  | Uint8Array;

export interface VSTSubEvent {
  id: number;
  data: VSTSubData;
}

const _vstSubSwitch: Schema<VSTSubData> = switchOn<number, VSTSubData>(
  (ctx) => ctx.fields?.id as number,
  new Map<number, Schema<VSTSubData>>([
    [VSTPluginEventID.MIDI, _VSTMidiStruct as unknown as Schema<VSTSubData>],
    [VSTPluginEventID.Flags, _VSTFlagsStruct as unknown as Schema<VSTSubData>],
    [VSTPluginEventID.FourCC, greedyString("utf-8") as unknown as Schema<VSTSubData>],
    [VSTPluginEventID.Name, greedyString("utf-8") as unknown as Schema<VSTSubData>],
    [VSTPluginEventID.Vendor, greedyString("utf-8") as unknown as Schema<VSTSubData>],
    [VSTPluginEventID.PluginPath, greedyString("utf-8") as unknown as Schema<VSTSubData>],
  ]),
  greedyBytes as unknown as Schema<VSTSubData>,
);

const _vstSubStruct: Schema<VSTSubEvent> = struct({
  id: u32le,
  data: prefixed(u64le, _vstSubSwitch),
});

export interface VSTPluginValue {
  type: number;
  events: VSTSubEvent[];
}

export class VSTPluginEvent extends StructEventBase<VSTPluginValue> {
  static override readonly STRUCT: Schema<VSTPluginValue> = struct({
    type: u32le,
    events: greedyRange(_vstSubStruct),
  });
}

// PluginID.Vendor: there's a subevent id 56 = "Vendor" in switch above but
// the constant export needs to exist. Do this:
export const VENDOR_ID = 56;

// ===========================================================================
// _PluginBase: model parent for both VST and native plugins
// ===========================================================================

/**
 * Base class for plugin models. Wraps Wrapper/Data events and exposes
 * common visibility / window-state properties.
 */
export class _PluginBase extends EventModel {
  // ---- Wrapper struct flags ---------------------------------------------

  private wrapper(): WrapperEvent | undefined {
    if (!this.events.has(PluginID.Wrapper)) return undefined;
    return this.events.first(PluginID.Wrapper) as WrapperEvent;
  }

  private getWrapperFlag(flagBit: number, inverted = false): boolean | undefined {
    const w = this.wrapper();
    const f = w?.value.flags;
    if (f == null) return undefined;
    const v = (f & flagBit) !== 0;
    return inverted ? !v : v;
  }
  private setWrapperFlag(flagBit: number, value: boolean, inverted = false): void {
    const w = this.wrapper();
    if (!w) return;
    const cur = w.value.flags ?? 0;
    const eff = inverted ? !value : value;
    w.value.flags = eff ? cur | flagBit : cur & ~flagBit;
  }

  get compact(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.HideSettings);
  }
  set compact(v: boolean) {
    this.setWrapperFlag(WrapperFlags.HideSettings, v);
  }
  get demo_mode(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.DemoMode);
  }
  get detached(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.Detached);
  }
  get disabled(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.Disabled);
  }
  get directx(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.DirectX);
  }
  get generator(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.Generator);
  }
  get height(): number | undefined {
    return this.wrapper()?.value.height;
  }
  set height(v: number) {
    const w = this.wrapper();
    if (w) w.value.height = v;
  }
  get minimized(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.Minimized);
  }
  get multithreaded(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.ThreadedProcessing);
  }
  get page(): WrapperPage | undefined {
    return this.wrapper()?.value.page as WrapperPage | undefined;
  }
  set page(v: WrapperPage) {
    const w = this.wrapper();
    if (w) w.value.page = v;
  }
  get smart_disable(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.SmartDisable);
  }
  get visible(): boolean | undefined {
    return this.getWrapperFlag(WrapperFlags.Visible);
  }
  get width(): number | undefined {
    return this.wrapper()?.value.width;
  }
  set width(v: number) {
    const w = this.wrapper();
    if (w) w.value.width = v;
  }
}

// ===========================================================================
// Native plugin model classes
// ===========================================================================

/** Helper: read a struct field on the PluginID.Data event. */
function pluginField<T = unknown>(model: EventModel, prop: string): T | undefined {
  return getStructField<T>(model.events, [PluginID.Data], prop);
}
function setPluginField(model: EventModel, prop: string, value: unknown): void {
  setStructField(model.events, [PluginID.Data], prop, value);
}

export class BooBass extends _PluginBase {
  static readonly INTERNAL_NAME = "BooBass";
  get bass(): number | undefined {
    return pluginField<number>(this, "bass");
  }
  set bass(v: number) {
    setPluginField(this, "bass", v);
  }
  get mid(): number | undefined {
    return pluginField<number>(this, "mid");
  }
  set mid(v: number) {
    setPluginField(this, "mid", v);
  }
  get high(): number | undefined {
    return pluginField<number>(this, "high");
  }
  set high(v: number) {
    setPluginField(this, "high", v);
  }
}

export class FruitKick extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruit Kick";
  get amp_decay(): number | undefined {
    return pluginField<number>(this, "amp_decay");
  }
  get click(): number | undefined {
    return pluginField<number>(this, "click");
  }
  get distortion(): number | undefined {
    return pluginField<number>(this, "distortion");
  }
  get freq_decay(): number | undefined {
    return pluginField<number>(this, "freq_decay");
  }
  get max_freq(): number | undefined {
    return pluginField<number>(this, "max_freq");
  }
  get min_freq(): number | undefined {
    return pluginField<number>(this, "min_freq");
  }
}

export class FruityBalance extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Balance";
  get pan(): number | undefined {
    return pluginField<number>(this, "pan");
  }
  set pan(v: number) {
    setPluginField(this, "pan", v);
  }
  get volume(): number | undefined {
    return pluginField<number>(this, "volume");
  }
  set volume(v: number) {
    setPluginField(this, "volume", v);
  }
}

export class FruityBloodOverdrive extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Blood Overdrive";
  get pre_band(): number | undefined {
    return pluginField<number>(this, "pre_band");
  }
  get color(): number | undefined {
    return pluginField<number>(this, "color");
  }
  get pre_amp(): number | undefined {
    return pluginField<number>(this, "pre_amp");
  }
  get x100(): boolean | undefined {
    return pluginField<boolean>(this, "x100");
  }
  get post_filter(): number | undefined {
    return pluginField<number>(this, "post_filter");
  }
  get post_gain(): number | undefined {
    return pluginField<number>(this, "post_gain");
  }
}

export class FruityCenter extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Center";
  get enabled(): boolean | undefined {
    return pluginField<boolean>(this, "enabled");
  }
}

export class FruityFastDist extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Fast Dist";
  get kind(): string | undefined {
    return pluginField<string>(this, "kind");
  }
  get mix(): number | undefined {
    return pluginField<number>(this, "mix");
  }
  get post(): number | undefined {
    return pluginField<number>(this, "post");
  }
  get pre(): number | undefined {
    return pluginField<number>(this, "pre");
  }
  get threshold(): number | undefined {
    return pluginField<number>(this, "threshold");
  }
}

export class FruityNotebook2 extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity NoteBook 2";
  get active_page(): number | undefined {
    return pluginField<number>(this, "active_page");
  }
  get editable(): boolean | undefined {
    return pluginField<boolean>(this, "editable");
  }
  get pages(): Record<number, string> | undefined {
    const ev = getEvent(this.events, PluginID.Data) as FruityNotebook2Event | undefined;
    if (!ev) return undefined;
    const out: Record<number, string> = {};
    for (const p of ev.value.pages) {
      if (p.index !== -1 && p.value !== undefined) {
        out[p.index] = p.value;
      }
    }
    return out;
  }
}

export class FruitySend extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Send";
  get dry(): number | undefined {
    return pluginField<number>(this, "dry");
  }
  get pan(): number | undefined {
    return pluginField<number>(this, "pan");
  }
  get send_to(): number | undefined {
    return pluginField<number>(this, "send_to");
  }
  get volume(): number | undefined {
    return pluginField<number>(this, "volume");
  }
}

export class FruitySoftClipper extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Soft Clipper";
  get post(): number | undefined {
    return pluginField<number>(this, "post");
  }
  get threshold(): number | undefined {
    return pluginField<number>(this, "threshold");
  }
}

export class FruityStereoEnhancer extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Stereo Enhancer";
  get effect_position(): string | undefined {
    return pluginField<string>(this, "effect_position");
  }
  get pan(): number | undefined {
    return pluginField<number>(this, "pan");
  }
  get phase_inversion(): string | undefined {
    return pluginField<string>(this, "phase_inversion");
  }
  get phase_offset(): number | undefined {
    return pluginField<number>(this, "phase_offset");
  }
  get stereo_separation(): number | undefined {
    return pluginField<number>(this, "stereo_separation");
  }
  get volume(): number | undefined {
    return pluginField<number>(this, "volume");
  }
}

export class Plucked extends _PluginBase {
  static readonly INTERNAL_NAME = "Plucked!";
  get color(): number | undefined {
    return pluginField<number>(this, "color");
  }
  get decay(): number | undefined {
    return pluginField<number>(this, "decay");
  }
  get gate(): boolean | undefined {
    return pluginField<boolean>(this, "gate");
  }
  get normalize(): boolean | undefined {
    return pluginField<boolean>(this, "normalize");
  }
  get widen(): boolean | undefined {
    return pluginField<boolean>(this, "widen");
  }
}

export class Soundgoodizer extends _PluginBase {
  static readonly INTERNAL_NAME = "Soundgoodizer";
  get amount(): number | undefined {
    return pluginField<number>(this, "amount");
  }
  get mode(): string | undefined {
    return pluginField<string>(this, "mode");
  }
}

// ===========================================================================
// VST plugin model
// ===========================================================================

function vstSubData<T = unknown>(model: EventModel, subId: number): T | undefined {
  if (!model.events.has(PluginID.Data)) return undefined;
  const ev = model.events.first(PluginID.Data) as VSTPluginEvent;
  for (const sub of ev.value.events) {
    if (sub.id === subId) return sub.data as T;
  }
  return undefined;
}

function vstFieldFromSub<T = unknown>(
  model: EventModel,
  subId: number,
  prop: string,
): T | undefined {
  const v = vstSubData(model, subId) as Record<string, unknown> | undefined;
  if (v == null) return undefined;
  return v[prop] as T | undefined;
}

function vstFlag(
  model: EventModel,
  flagBit: number,
  prop: "flags" | "flags2" = "flags",
  inverted = false,
): boolean | undefined {
  const flagsValue = vstFieldFromSub<number>(model, VSTPluginEventID.Flags, prop);
  if (flagsValue == null) return undefined;
  const v = (flagsValue & flagBit) !== 0;
  return inverted ? !v : v;
}

class VSTAutomationOptions extends EventModel {
  get notify_changes(): boolean | undefined {
    return vstFlag(this, VSTFlags.DontNotifyChanges, "flags", true);
  }
}

class VSTCompatibilityOptions extends EventModel {
  get buffers_maxsize(): boolean | undefined {
    return vstFlag(this, VSTFlags2.UseMaxFromHost, "flags2");
  }
  get fast_idle(): boolean | undefined {
    return vstFieldFromSub<boolean>(this, VSTPluginEventID.Flags, "fast_idle");
  }
  get fixed_buffers(): boolean | undefined {
    return vstFlag(this, VSTFlags.FixedSizeBuffers);
  }
  get process_maximum(): boolean | undefined {
    return vstFlag(this, VSTFlags2.ProcessMaxSize, "flags2");
  }
  get reset_on_transport(): boolean | undefined {
    return vstFlag(this, VSTFlags.DontResetOnTransport, "flags", true);
  }
  get send_loop(): boolean | undefined {
    return vstFlag(this, VSTFlags.SendLoopPos);
  }
  get use_time_offset(): boolean | undefined {
    return vstFlag(this, VSTFlags.DontUseTimeOffset, "flags", true);
  }
}

class VSTMIDIOptions extends EventModel {
  get input(): number | undefined {
    return vstFieldFromSub<number>(this, VSTPluginEventID.MIDI, "input");
  }
  get output(): number | undefined {
    return vstFieldFromSub<number>(this, VSTPluginEventID.MIDI, "output");
  }
  get pb_range(): number | undefined {
    return vstFieldFromSub<number>(this, VSTPluginEventID.MIDI, "pb_range");
  }
  get send_modx(): boolean | undefined {
    return vstFlag(this, VSTFlags.SendModX);
  }
  get send_pb(): boolean | undefined {
    return vstFlag(this, VSTFlags.SendPBRange);
  }
  get send_release(): boolean | undefined {
    return vstFlag(this, VSTFlags.DontSendRelVelo, "flags", true);
  }
}

class VSTProcessingOptions extends EventModel {
  get allow_sd(): boolean | undefined {
    return vstFlag(this, VSTFlags.AllowSmartDisable);
  }
  get bridged(): boolean | undefined {
    return vstFlag(this, VSTFlags.LoadBridged);
  }
  get external(): boolean | undefined {
    return vstFlag(this, VSTFlags.ExternalWindow);
  }
  get keep_state(): boolean | undefined {
    return vstFlag(this, VSTFlags.DontKeepCPUState, "flags", true);
  }
  get multithreaded(): boolean | undefined {
    return vstFlag(this, VSTFlags.AllowThreaded);
  }
  get notify_render(): boolean | undefined {
    return vstFlag(this, VSTFlags.NotifyRender);
  }
  get process_inactive(): boolean | undefined {
    return vstFlag(this, VSTFlags.ProcessInactive);
  }
}

class VSTUIOptions extends EventModel {
  get accept_drop(): boolean | undefined {
    return vstFlag(this, VSTFlags.AcceptFileDrop);
  }
  get always_update(): boolean | undefined {
    return vstFlag(this, VSTFlags.UpdateWhenHidden);
  }
  get dpi_aware(): boolean | undefined {
    return vstFlag(this, VSTFlags.DPIAwareBridged);
  }
  get scale_editor(): boolean | undefined {
    return vstFlag(this, VSTFlags.ScaleEditor);
  }
}

export class VSTPlugin extends _PluginBase {
  static readonly INTERNAL_NAME = "Fruity Wrapper";

  readonly automation: VSTAutomationOptions;
  readonly compatibility: VSTCompatibilityOptions;
  readonly midi: VSTMIDIOptions;
  readonly processing: VSTProcessingOptions;
  readonly ui: VSTUIOptions;

  constructor(events: ConstructorParameters<typeof EventModel>[0], kw?: Record<string, unknown>) {
    super(events, kw);
    this.automation = new VSTAutomationOptions(events);
    this.compatibility = new VSTCompatibilityOptions(events);
    this.midi = new VSTMIDIOptions(events);
    this.processing = new VSTProcessingOptions(events);
    this.ui = new VSTUIOptions(events);
  }

  get fourcc(): string | undefined {
    return vstSubData<string>(this, VSTPluginEventID.FourCC);
  }
  get guid(): Uint8Array | undefined {
    return vstSubData<Uint8Array>(this, VSTPluginEventID.GUID);
  }
  get name(): string | undefined {
    return vstSubData<string>(this, VSTPluginEventID.Name);
  }
  get plugin_path(): string | undefined {
    return vstSubData<string>(this, VSTPluginEventID.PluginPath);
  }
  get state(): Uint8Array | undefined {
    return vstSubData<Uint8Array>(this, VSTPluginEventID.State);
  }
  get vendor(): string | undefined {
    return vstSubData<string>(this, VSTPluginEventID.Vendor);
  }
}

// ===========================================================================
// PluginIOInfo (rarely used; included for parity)
// ===========================================================================

export class PluginIOInfo extends EventModel {
  get mixer_offset(): number | undefined {
    return getStructField<number>(this.events, [], "mixer_offset");
  }
  get flags(): number | undefined {
    return getStructField<number>(this.events, [], "flags");
  }
}

// ===========================================================================
// Dynamic event-type lookup for PluginID.Data based on the plugin's
// `INTERNAL_NAME`. Used by the top-level parse() function.
// ===========================================================================

const PLUGIN_NAME_TO_EVENT: Map<string, EventCtor> = new Map([
  [BooBass.INTERNAL_NAME, BooBassEvent as unknown as EventCtor],
  [FruitKick.INTERNAL_NAME, FruitKickEvent as unknown as EventCtor],
  [FruityBalance.INTERNAL_NAME, FruityBalanceEvent as unknown as EventCtor],
  [FruityBloodOverdrive.INTERNAL_NAME, FruityBloodOverdriveEvent as unknown as EventCtor],
  [FruityCenter.INTERNAL_NAME, FruityCenterEvent as unknown as EventCtor],
  [FruityFastDist.INTERNAL_NAME, FruityFastDistEvent as unknown as EventCtor],
  [FruityNotebook2.INTERNAL_NAME, FruityNotebook2Event as unknown as EventCtor],
  [FruitySend.INTERNAL_NAME, FruitySendEvent as unknown as EventCtor],
  [FruitySoftClipper.INTERNAL_NAME, FruitySoftClipperEvent as unknown as EventCtor],
  [FruityStereoEnhancer.INTERNAL_NAME, FruityStereoEnhancerEvent as unknown as EventCtor],
  [Plucked.INTERNAL_NAME, PluckedEvent as unknown as EventCtor],
  [Soundgoodizer.INTERNAL_NAME, SoundgoodizerEvent as unknown as EventCtor],
  [VSTPlugin.INTERNAL_NAME, VSTPluginEvent as unknown as EventCtor],
]);

export function getEventByInternalName(name: string): EventCtor {
  return PLUGIN_NAME_TO_EVENT.get(name) ?? (NativePluginEvent as unknown as EventCtor);
}

// ===========================================================================
// PluginProp-style helper used by Channel.plugin / Slot.plugin
// ===========================================================================

export type AnyPlugin = _PluginBase;

/** Public re-export for parity with PyFLP. */
export const PluginBase = _PluginBase;

/**
 * Return a plugin model wrapping the Wrapper/Data events of `model`, or
 * `undefined` if no `PluginID.Data` is present. The actual class is chosen
 * by checking the data event's class against each candidate type.
 */
export function getPluginFromEvents(
  model: EventModel,
  candidates: Array<typeof _PluginBase & { INTERNAL_NAME?: string }>,
): AnyPlugin | undefined {
  if (!model.events.has(PluginID.Data)) return undefined;
  const dataEvent = model.events.first(PluginID.Data);

  // The subtree to wrap.
  const subtree = model.events.subtree(
    (e) => e.id === PluginID.Wrapper || e.id === PluginID.Data,
  );

  if (dataEvent instanceof UnknownDataEvent) {
    return new _PluginBase(subtree);
  }

  // Find a candidate whose event-class matches.
  for (const ctor of candidates) {
    const pluginInstance = new ctor(subtree);
    // Heuristic: a plugin matches if its INTERNAL_NAME maps via getEventByInternalName
    // to the data event's constructor (this is what PyFLP does via __orig_bases__).
    const internalName = (ctor as unknown as { INTERNAL_NAME?: string }).INTERNAL_NAME;
    if (internalName && PLUGIN_NAME_TO_EVENT.get(internalName) === (dataEvent.constructor as EventCtor)) {
      return pluginInstance;
    }
  }
  return new _PluginBase(subtree);
}
