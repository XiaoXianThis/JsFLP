/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Top-level public API: `parse()` and `save()`.
 */

import { BinaryReader } from "./binary/reader.js";
import { BinaryWriter } from "./binary/writer.js";
import { readVarInt, writeVarInt } from "./binary/varint.js";
import {
  AsciiEvent,
  DATA,
  DWORD,
  EventTree,
  IndexedEvent,
  NEW_TEXT_IDS,
  TEXT,
  U16Event,
  U32Event,
  U8Event,
  UnicodeEvent,
  UnknownDataEvent,
  WORD,
  getEventCtor,
  type AnyEvent,
  type EventCtor,
} from "./events.js";
import { HeaderCorrupted, VersionNotDetected } from "./exceptions.js";
import {
  FileFormat,
  Project,
  ProjectID,
  VALID_PPQS,
} from "./project.js";
import { PluginID, getEventByInternalName } from "./plugin.js";

// Re-exports of the public API surface
export * from "./types.js";
export * from "./exceptions.js";
export {
  Project,
  ProjectID,
  FileFormat,
  PanLaw,
  TimestampEvent,
  VALID_PPQS,
  MIN_TEMPO,
} from "./project.js";
export {
  ChannelRack,
  Channel,
  Sampler,
  Instrument,
  Layer,
  Automation,
  AutomationPoint,
  AutomationLFO,
  Arp,
  Delay,
  Filter,
  FX,
  Envelope,
  SamplerLFO,
  Polyphony,
  Tracking,
  Keyboard,
  Playback,
  TimeStretching,
  Content,
  LevelAdjusts,
  Time,
  Reverb,
  DisplayGroup,
  ChannelID,
  DisplayGroupID,
  RackID,
  ArpDirection,
  DeclickMode,
  FilterType,
  LFOShape,
  ReverbType,
  StretchMode,
  ChannelType,
} from "./channel.js";
export {
  Pattern,
  Patterns,
  Note,
  Controller,
  PatternID,
  PatternsID,
  ControllerEvent,
  NotesEvent,
} from "./pattern.js";
export {
  Mixer,
  Insert,
  InsertEQ,
  InsertEQBand,
  Slot,
  InsertDock,
  InsertID,
  MixerID,
  MixerParamsID,
  MixerParamsEvent,
  SlotID,
} from "./mixer.js";
export {
  Arrangement,
  Arrangements,
  Track,
  TrackMotion,
  TrackPress,
  TrackSync,
  ChannelPLItem,
  PatternPLItem,
  PLItemBase,
  ArrangementID,
  ArrangementsID,
  TrackID,
  TimeSignature,
} from "./arrangement.js";
export { TimeMarker, TimeMarkerID, TimeMarkerType } from "./timemarker.js";
export { RemoteController, MIDIControllerEvent, RemoteControllerEvent, ControllerID } from "./controller.js";
export {
  PluginID,
  WrapperPage,
  VSTPlugin,
  BooBass,
  FruitKick,
  FruityBalance,
  FruityBloodOverdrive,
  FruityCenter,
  FruityFastDist,
  FruityNotebook2,
  FruitySend,
  FruitySoftClipper,
  FruityStereoEnhancer,
  Plucked,
  Soundgoodizer,
  WrapperEvent,
} from "./plugin.js";

// ===========================================================================
// Header layout
//   Bytes 0..3   "FLhd" magic
//   Bytes 4..7   uint32   header chunk size (always 6)
//   Bytes 8..9   int16    file format
//   Bytes 10..11 uint16   channel count
//   Bytes 12..13 uint16   PPQ
//   Bytes 14..17 "FLdt"
//   Bytes 18..21 uint32   data chunk size
//   Bytes 22..   events
// ===========================================================================

const FLP_HEADER_SIZE = 14;

/**
 * Parse a `.flp` file from a byte array. Returns a populated `Project`.
 *
 * @param input The full FLP file bytes (`Uint8Array` or `ArrayBuffer`).
 * @throws {HeaderCorrupted} On invalid magic / size / format / PPQ.
 * @throws {VersionNotDetected} On missing FLVersion event.
 */
export function parse(input: Uint8Array | ArrayBuffer): Project {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  const r = new BinaryReader(buf);

  // ----- Header -------------------------------------------------------
  if (buf.byteLength < 22) {
    throw new HeaderCorrupted("Couldn't read the header entirely");
  }
  const magic = String.fromCharCode(...buf.subarray(0, 4));
  if (magic !== "FLhd") {
    throw new HeaderCorrupted("Unexpected header chunk magic; expected 'FLhd'");
  }
  r.seek(4);
  const hdrSize = r.readU32();
  if (hdrSize !== 6) {
    throw new HeaderCorrupted("Unexpected header chunk size; expected 6");
  }
  const fmt = r.readI16();
  const channelCount = r.readU16();
  const ppq = r.readU16();
  const validFormats = Object.values(FileFormat) as number[];
  if (!validFormats.includes(fmt)) {
    throw new HeaderCorrupted("Unsupported project file format");
  }
  if (!(VALID_PPQS as readonly number[]).includes(ppq)) {
    throw new HeaderCorrupted("Invalid PPQ");
  }
  const dataMagic = String.fromCharCode(...buf.subarray(14, 18));
  if (dataMagic !== "FLdt") {
    throw new HeaderCorrupted("Unexpected data chunk magic; expected 'FLdt'");
  }
  r.seek(18);
  const eventsSize = r.readU32();
  if (buf.byteLength !== eventsSize + 22) {
    throw new HeaderCorrupted("Data chunk size corrupted");
  }

  // ----- Events -------------------------------------------------------
  const events: AnyEvent[] = [];
  let plugName: string | null = null;
  let strType: typeof AsciiEvent | typeof UnicodeEvent | null = null;

  r.seek(22);
  while (!r.eof()) {
    const id = r.readU8();
    let payload: Uint8Array;
    if (id < WORD) {
      payload = r.readBytes(1);
    } else if (id < DWORD) {
      payload = r.readBytes(2);
    } else if (id < TEXT) {
      payload = r.readBytes(4);
    } else {
      const size = readVarInt(r);
      payload = r.readBytes(size);
    }

    // FLVersion event sets the string type for subsequent events.
    if (id === ProjectID.FLVersion) {
      const ver = String.fromCharCode(...payload).replace(/\0+$/, "");
      const parts = ver.split(".").map((p) => parseInt(p, 10));
      if ((parts[0] ?? 0) > 11 || ((parts[0] ?? 0) === 11 && (parts[1] ?? 0) >= 5)) {
        strType = UnicodeEvent;
      } else {
        strType = AsciiEvent;
      }
    }

    let ctor: EventCtor | undefined = getEventCtor(id);

    if (!ctor) {
      // Fallback resolution by ID range.
      if (id < WORD) ctor = U8Event as unknown as EventCtor;
      else if (id < DWORD) ctor = U16Event as unknown as EventCtor;
      else if (id < TEXT) ctor = U32Event as unknown as EventCtor;
      else if (id < DATA || NEW_TEXT_IDS.includes(id)) {
        if (!strType) {
          throw new VersionNotDetected();
        }
        ctor = strType as unknown as EventCtor;
        if (id === PluginID.InternalName) {
          // Pre-construct to capture name for later PluginID.Data events
          const tmp = new ctor(id, payload);
          plugName = tmp.value as string;
        }
      } else if (id === PluginID.Data && plugName !== null) {
        ctor = getEventByInternalName(plugName);
      } else {
        ctor = UnknownDataEvent as unknown as EventCtor;
      }
    } else if (id === TEXT + 9 /* PluginID.InternalName */) {
      // Even if registered, capture its value
      const tmp = new ctor(id, payload);
      plugName = tmp.value as string;
    }

    events.push(new ctor(id, payload));
  }

  // ----- Build EventTree ---------------------------------------------
  const root = new EventTree();
  let i = 0;
  for (const e of events) {
    root.lst.add(new IndexedEvent(i, e));
    i += 1;
  }

  return new Project(root, {
    channel_count: channelCount,
    format: fmt as FileFormat,
    ppq,
  });
}

/**
 * Serialise a parsed `Project` back to bytes. The result is byte-for-byte
 * identical to the input file when possible.
 */
export function save(project: Project): Uint8Array {
  const out = new BinaryWriter();
  // Header
  const numChannels = (() => {
    try {
      return project.channels.size;
    } catch {
      return project.channel_count;
    }
  })();
  // Use channel_count as authoritative (PyFLP does so as well).
  out.writeBytes(new TextEncoder().encode("FLhd"));
  out.writeU32(6);
  out.writeI16(project.format);
  out.writeU16(numChannels);
  out.writeU16(project.ppq);
  out.writeBytes(new TextEncoder().encode("FLdt"));
  // Placeholder for data chunk size — patched below.
  const sizeOffset = out.length;
  out.writeU32(0);

  const eventsStart = out.length;
  for (const event of project.events) {
    out.writeBytes(event.toBytes());
  }
  const totalSize = out.length - eventsStart;

  // Patch size (little-endian U32 at sizeOffset)
  const buf = out.toBytes();
  new DataView(buf.buffer, buf.byteOffset, buf.byteLength).setUint32(sizeOffset, totalSize, true);
  return buf;
}
