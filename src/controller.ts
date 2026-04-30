/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/controller.py`.
 */

import { DATA, registerEvent, StructEventBase } from "./events.js";
import { EventModel } from "./models.js";
import {
  greedyBytes,
  optional,
  bytes,
  i16le,
  u16le,
  struct,
  u8,
  type Schema,
} from "./binary/struct.js";

interface MIDIControllerValue {
  _u1: Uint8Array;
}

export class MIDIControllerEvent extends StructEventBase<MIDIControllerValue> {
  static override readonly STRUCT: Schema<MIDIControllerValue> = struct({
    _u1: greedyBytes,
  });
}

interface RemoteControllerValue {
  _u1?: Uint8Array;
  _u2?: number;
  _u3?: number;
  parameter_data?: number;
  destination_data?: number;
  _u4?: Uint8Array;
  _u5?: Uint8Array;
}

export class RemoteControllerEvent extends StructEventBase<RemoteControllerValue> {
  static override readonly STRUCT: Schema<RemoteControllerValue> = struct({
    _u1: optional(bytes(2)),
    _u2: optional(u8),
    _u3: optional(u8),
    parameter_data: optional(u16le),
    destination_data: optional(i16le),
    _u4: optional(bytes(8)),
    _u5: optional(bytes(4)),
  });
}

/** Numeric event IDs used by remote and MIDI controllers. */
export const ControllerID = {
  MIDI: DATA + 18,
  Remote: DATA + 19,
} as const;

export const ControllerIDSet: ReadonlySet<number> = new Set(Object.values(ControllerID));

registerEvent(ControllerID.MIDI, MIDIControllerEvent);
registerEvent(ControllerID.Remote, RemoteControllerEvent);

/**
 * Plugin parameter remote controller (MIDI/internal). Mirrors
 * `pyflp.controller.RemoteController`.
 */
export class RemoteController extends EventModel {
  /** Plugin-parameter ID this controller drives (low 15 bits of `parameter_data`). */
  get parameter(): number | undefined {
    if (!this.events.has(ControllerID.Remote)) return undefined;
    const ev = this.events.first(ControllerID.Remote) as RemoteControllerEvent;
    const v = ev.value.parameter_data;
    if (v == null) return undefined;
    return v & 0x7fff;
  }

  /** True if the parameter targets a VST plugin (high bit of `parameter_data`). */
  get controls_vst(): boolean | undefined {
    if (!this.events.has(ControllerID.Remote)) return undefined;
    const ev = this.events.first(ControllerID.Remote) as RemoteControllerEvent;
    const v = ev.value.parameter_data;
    if (v == null) return undefined;
    return (v & 0x8000) !== 0;
  }
}
