/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/pattern.py`.
 */

import {
  BoolEvent,
  ColorEvent,
  DATA,
  DWORD,
  EventTree,
  I32Event,
  IndexedEvent,
  ListEventBase,
  TEXT,
  U16Event,
  U32Event,
  WORD,
  registerEvent,
} from "./events.js";
import {
  f32le,
  greedyRange,
  i8,
  struct,
  u16le,
  u32le,
  u8,
  type Schema,
} from "./binary/struct.js";
import { EventModel, ItemModel, type ModelCollection } from "./models.js";
import { getEventValue } from "./descriptors.js";
import { TimeMarker, TimeMarkerID, TimeMarkerIDSet } from "./timemarker.js";
import type { RGBA } from "./types.js";
import { ModelNotFound, NoModelsFound } from "./exceptions.js";

// ===========================================================================
// Struct events
// ===========================================================================

export interface ControllerItemValue {
  position: number;
  _u1: number;
  _u2: number;
  channel: number;
  _flags: number;
  value: number;
}
export class ControllerEvent extends ListEventBase<ControllerItemValue> {
  static override readonly STRUCT: Schema<ControllerItemValue[]> = greedyRange(
    struct({
      position: u32le,
      _u1: u8,
      _u2: u8,
      channel: u8,
      _flags: u8,
      value: f32le,
    }),
  );
}

const _NoteFlags = { Slide: 1 << 3 } as const;

export interface NoteItemValue {
  position: number;
  flags: number;
  rack_channel: number;
  length: number;
  key: number;
  group: number;
  fine_pitch: number;
  _u1: number;
  release: number;
  midi_channel: number;
  pan: number;
  velocity: number;
  mod_x: number;
  mod_y: number;
}
export class NotesEvent extends ListEventBase<NoteItemValue> {
  static override readonly STRUCT: Schema<NoteItemValue[]> = greedyRange(
    struct({
      position: u32le,
      flags: u16le,
      rack_channel: u16le,
      length: u32le,
      key: u16le,
      group: u16le,
      fine_pitch: u8,
      _u1: u8,
      release: u8,
      midi_channel: u8,
      pan: u8,
      velocity: u8,
      mod_x: u8,
      mod_y: u8,
    }),
  );
}

// ===========================================================================
// Pattern ID enums
// ===========================================================================

export const PatternsID = {
  PlayTruncatedNotes: 30,
  CurrentlySelected: WORD + 3,
} as const;
export const PatternsIDSet: ReadonlySet<number> = new Set(Object.values(PatternsID));

export const PatternID = {
  Looped: 26,
  New: WORD + 1,
  Color: DWORD + 22,
  Name: TEXT + 1,
  ChannelIID: DWORD + 32,
  _161: DWORD + 33,
  _162: DWORD + 34,
  Length: DWORD + 36,
  Controllers: DATA + 15,
  Notes: DATA + 16,
} as const;
export const PatternIDSet: ReadonlySet<number> = new Set(Object.values(PatternID));

registerEvent(PatternsID.PlayTruncatedNotes, BoolEvent);
registerEvent(PatternsID.CurrentlySelected, U16Event);
registerEvent(PatternID.Looped, BoolEvent);
registerEvent(PatternID.New, U16Event);
registerEvent(PatternID.Color, ColorEvent);
registerEvent(PatternID.ChannelIID, U32Event);
registerEvent(PatternID._161, I32Event);
registerEvent(PatternID._162, U32Event);
registerEvent(PatternID.Length, U32Event);
registerEvent(PatternID.Controllers, ControllerEvent);
registerEvent(PatternID.Notes, NotesEvent);

// ===========================================================================
// Note / Controller item models
// ===========================================================================

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;

export class Note extends ItemModel<NotesEvent> {
  get fine_pitch(): number | undefined {
    return this.getField<number>("fine_pitch");
  }
  set fine_pitch(v: number) {
    this.setField("fine_pitch", v);
  }
  get group(): number | undefined {
    return this.getField<number>("group");
  }
  set group(v: number) {
    this.setField("group", v);
  }
  get key(): string {
    const k = this.getField<number>("key") ?? 0;
    return NOTE_NAMES[k % 12]! + String(Math.floor(k / 12));
  }
  set key(value: number | string) {
    if (typeof value === "number") {
      if (value < 0 || value > 131) throw new RangeError("Expected a value between 0-131");
      this.setField("key", value);
      return;
    }
    for (let i = 0; i < NOTE_NAMES.length; i++) {
      const n = NOTE_NAMES[i]!;
      if (value.startsWith(n)) {
        const oct = Number(value.slice(n.length));
        if (Number.isFinite(oct)) {
          this.setField("key", oct * 12 + i);
          return;
        }
      }
    }
    throw new RangeError(`Invalid key name: ${value}`);
  }
  get length(): number | undefined {
    return this.getField<number>("length");
  }
  set length(v: number) {
    this.setField("length", v);
  }
  get midi_channel(): number | undefined {
    return this.getField<number>("midi_channel");
  }
  get mod_x(): number | undefined {
    return this.getField<number>("mod_x");
  }
  get mod_y(): number | undefined {
    return this.getField<number>("mod_y");
  }
  get pan(): number | undefined {
    return this.getField<number>("pan");
  }
  get position(): number | undefined {
    return this.getField<number>("position");
  }
  set position(v: number) {
    this.setField("position", v);
  }
  get rack_channel(): number | undefined {
    return this.getField<number>("rack_channel");
  }
  get release(): number | undefined {
    return this.getField<number>("release");
  }
  get slide(): boolean {
    const f = this.getField<number>("flags") ?? 0;
    return (f & _NoteFlags.Slide) !== 0;
  }
  set slide(v: boolean) {
    const f = (this.getField<number>("flags") ?? 0);
    this.setField("flags", v ? f | _NoteFlags.Slide : f & ~_NoteFlags.Slide);
  }
  get velocity(): number | undefined {
    return this.getField<number>("velocity");
  }
  set velocity(v: number) {
    this.setField("velocity", v);
  }
}

export class Controller extends ItemModel<ControllerEvent> {
  get channel(): number | undefined {
    return this.getField<number>("channel");
  }
  get position(): number | undefined {
    return this.getField<number>("position");
  }
  get value(): number | undefined {
    return this.getField<number>("value");
  }
}

// ===========================================================================
// Pattern + Patterns
// ===========================================================================

export class Pattern extends EventModel {
  get color(): RGBA | undefined {
    return getEventValue<RGBA>(this.events, PatternID.Color);
  }
  *controllers(): IterableIterator<Controller> {
    if (!this.events.has(PatternID.Controllers)) return;
    const ev = this.events.first(PatternID.Controllers) as ControllerEvent;
    let i = 0;
    for (const item of ev.value) {
      yield new Controller(item as unknown as Record<string, unknown>, i, ev);
      i += 1;
    }
  }
  get iid(): number | undefined {
    return getEventValue<number>(this.events, PatternID.New);
  }
  set iid(value: number) {
    for (const ev of this.events.get(PatternID.New)) {
      (ev as { value: number }).value = value;
    }
  }
  get length(): number | undefined {
    return getEventValue<number>(this.events, PatternID.Length);
  }
  get looped(): boolean {
    return getEventValue<boolean>(this.events, PatternID.Looped) ?? false;
  }
  get name(): string | undefined {
    return getEventValue<string>(this.events, PatternID.Name);
  }
  *notes(): IterableIterator<Note> {
    if (!this.events.has(PatternID.Notes)) return;
    const ev = this.events.first(PatternID.Notes) as NotesEvent;
    let i = 0;
    for (const item of ev.value) {
      yield new Note(item as unknown as Record<string, unknown>, i, ev);
      i += 1;
    }
  }
  *timemarkers(): IterableIterator<TimeMarker> {
    for (const et of this.events.group(...TimeMarkerIDSet)) yield new TimeMarker(et);
  }
}

export class Patterns extends EventModel implements ModelCollection<Pattern> {
  at(i: number | string): Pattern | undefined {
    let idx = 0;
    for (const p of this) {
      if (typeof i === "number" && idx === i) return p;
      if (typeof i === "string" && p.name === i) return p;
      idx += 1;
    }
    return undefined;
  }
  *[Symbol.iterator](): IterableIterator<Pattern> {
    let curId = 0;
    const tmp = new Map<number, IndexedEvent[]>();
    for (const ie of this.events.lst) {
      if (ie.e.id === PatternID.New) {
        curId = ie.e.value as number;
      }
      if (PatternIDSet.has(ie.e.id) || TimeMarkerIDSet.has(ie.e.id)) {
        if (!tmp.has(curId)) tmp.set(curId, []);
        tmp.get(curId)!.push(ie);
      }
    }
    for (const events of tmp.values()) {
      const et = new EventTree(this.events, events);
      yield new Pattern(et);
    }
  }
  get size(): number {
    if (!this.events.has(PatternID.New)) {
      throw new NoModelsFound();
    }
    const set = new Set<number>();
    for (const ev of this.events.get(PatternID.New)) set.add(ev.value as number);
    return set.size;
  }
  get play_cut_notes(): boolean | undefined {
    return getEventValue<boolean>(this.events, PatternsID.PlayTruncatedNotes);
  }
  get current(): Pattern | undefined {
    if (!this.events.has(PatternsID.CurrentlySelected)) return undefined;
    const idx = this.events.first(PatternsID.CurrentlySelected).value as number;
    for (const p of this) if (p.iid === idx) return p;
    return undefined;
  }
}
