/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Direct port of `pyflp/project.py`.
 */

import {
  AsciiEvent,
  BoolEvent,
  DATA,
  DWORD,
  EventTree,
  I16Event,
  I32Event,
  StructEventBase,
  TEXT,
  U32Event,
  U8Event,
  WORD,
  registerEvent,
  type AnyEvent,
} from "./events.js";
import { f64le, struct, type Schema } from "./binary/struct.js";
import { EventModel } from "./models.js";
import { getEventValue, setEventValue } from "./descriptors.js";
import {
  ArrangementID,
  ArrangementIDSet,
  Arrangements,
  ArrangementsID,
  ArrangementsIDSet,
  TrackID,
  TrackIDSet,
} from "./arrangement.js";
import {
  ChannelID,
  ChannelIDSet,
  ChannelRack,
  DisplayGroupID,
  DisplayGroupIDSet,
  RackID,
  RackIDSet,
} from "./channel.js";
import {
  InsertID,
  InsertIDSet,
  Mixer,
  MixerID,
  MixerIDSet,
  SlotID,
  SlotIDSet,
} from "./mixer.js";
import {
  PatternID,
  PatternIDSet,
  Patterns,
  PatternsID,
  PatternsIDSet,
} from "./pattern.js";
import { PluginID, PluginIDSet } from "./plugin.js";
import { TimeMarkerID, TimeMarkerIDSet } from "./timemarker.js";
import { FLVersion } from "./types.js";
import { PropertyCannotBeSet } from "./exceptions.js";

// ===========================================================================
// Constants
// ===========================================================================

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Delphi epoch (30 December 1899) used by FL Studio's date storage. */
const DELPHI_EPOCH_MS = Date.UTC(1899, 11, 30);

export const MIN_TEMPO = 10.0;
export const VALID_PPQS = [24, 48, 72, 96, 120, 144, 168, 192, 384, 768, 960] as const;

// ===========================================================================
// Enums
// ===========================================================================

export const PanLaw = {
  Circular: 0,
  Triangular: 2,
} as const;
export type PanLaw = typeof PanLaw[keyof typeof PanLaw];

export const FileFormat = {
  None_: -1,
  Project: 0,
  Score: 0x10,
  Automation: 24,
  ChannelState: 0x20,
  PluginState: 0x30,
  GeneratorState: 0x31,
  FXState: 0x32,
  InsertState: 0x40,
  _ProbablyPatcher: 0x50,
} as const;
export type FileFormat = typeof FileFormat[keyof typeof FileFormat];

// ===========================================================================
// TimestampEvent
// ===========================================================================

export interface TimestampValue {
  created_on: number;
  time_spent: number;
}
export class TimestampEvent extends StructEventBase<TimestampValue> {
  static override readonly STRUCT: Schema<TimestampValue> = struct({
    created_on: f64le,
    time_spent: f64le,
  });
}

// ===========================================================================
// ProjectID enum
// ===========================================================================

export const ProjectID = {
  LoopActive: 9,
  ShowInfo: 10,
  _Volume: 12,
  PanLaw: 23,
  Licensed: 28,
  _TempoCoarse: WORD + 2,
  Pitch: WORD + 16,
  _TempoFine: WORD + 29,
  CurGroupId: DWORD + 18,
  Tempo: DWORD + 28,
  FLBuild: DWORD + 31,
  Title: TEXT + 2,
  Comments: TEXT + 3,
  Url: TEXT + 5,
  _RTFComments: TEXT + 6,
  FLVersion: TEXT + 7,
  Licensee: TEXT + 8,
  DataPath: TEXT + 10,
  Genre: TEXT + 14,
  Artists: TEXT + 15,
  Timestamp: DATA + 29,
} as const;
export const ProjectIDSet: ReadonlySet<number> = new Set(Object.values(ProjectID));

registerEvent(ProjectID.LoopActive, BoolEvent);
registerEvent(ProjectID.ShowInfo, BoolEvent);
registerEvent(ProjectID._Volume, U8Event);
registerEvent(ProjectID.PanLaw, U8Event);
registerEvent(ProjectID.Licensed, BoolEvent);
registerEvent(ProjectID.Pitch, I16Event);
registerEvent(ProjectID.CurGroupId, I32Event);
registerEvent(ProjectID.Tempo, U32Event);
registerEvent(ProjectID.FLBuild, U32Event);
registerEvent(ProjectID.FLVersion, AsciiEvent);
registerEvent(ProjectID.Timestamp, TimestampEvent);

// ===========================================================================
// Project model
// ===========================================================================

interface ProjectKW extends Record<string, unknown> {
  channel_count: number;
  ppq: number;
  format: FileFormat;
}

export class Project extends EventModel {
  constructor(events: EventTree, kw: ProjectKW) {
    super(events, kw);
  }

  // ----- Arrangements ---------------------------------------------------

  get arrangements(): Arrangements {
    let arrnewOccurred = false;
    const select = (e: AnyEvent): true | null => {
      if (e.id === ArrangementID.New) arrnewOccurred = true;
      if (TimeMarkerIDSet.has(e.id) && arrnewOccurred) return true;
      if (
        ArrangementIDSet.has(e.id) ||
        ArrangementsIDSet.has(e.id) ||
        TrackIDSet.has(e.id)
      ) {
        return true;
      }
      return null;
    };
    return new Arrangements(this.events.subtree(select), {
      channels: this.channels,
      patterns: this.patterns,
      version: this.version,
    });
  }

  get artists(): string | undefined {
    return getEventValue<string>(this.events, ProjectID.Artists);
  }
  set artists(v: string) {
    setEventValue(this.events, v, ProjectID.Artists);
  }

  // ----- Channels -------------------------------------------------------

  get channel_count(): number {
    return this._kw["channel_count"] as number;
  }
  set channel_count(value: number) {
    if (value < 0) throw new RangeError("Channel count cannot be less than zero");
    this._kw["channel_count"] = value;
  }

  get channels(): ChannelRack {
    const select = (e: AnyEvent): boolean | null => {
      if (e.id === InsertID.Flags) return false;
      if (
        ChannelIDSet.has(e.id) ||
        DisplayGroupIDSet.has(e.id) ||
        PluginIDSet.has(e.id) ||
        RackIDSet.has(e.id)
      ) {
        return true;
      }
      return null;
    };
    return new ChannelRack(this.events.subtree(select), {
      channel_count: this.channel_count,
    });
  }

  // ----- Comments / metadata -------------------------------------------

  get comments(): string | undefined {
    return getEventValue<string>(this.events, ProjectID.Comments, ProjectID._RTFComments);
  }
  set comments(value: string) {
    setEventValue(this.events, value, ProjectID.Comments, ProjectID._RTFComments);
  }

  get created_on(): Date | undefined {
    if (!this.events.has(ProjectID.Timestamp)) return undefined;
    const ev = this.events.first(ProjectID.Timestamp) as TimestampEvent;
    return new Date(DELPHI_EPOCH_MS + ev.value.created_on * MS_PER_DAY);
  }

  get format(): FileFormat {
    return this._kw["format"] as FileFormat;
  }
  set format(value: FileFormat) {
    this._kw["format"] = value;
  }

  get data_path(): string | undefined {
    return getEventValue<string>(this.events, ProjectID.DataPath);
  }
  set data_path(value: string) {
    if (!this.events.has(ProjectID.DataPath)) {
      throw new PropertyCannotBeSet(ProjectID.DataPath);
    }
    const path = value === "." ? "" : value;
    setEventValue(this.events, path, ProjectID.DataPath);
  }

  get genre(): string | undefined {
    return getEventValue<string>(this.events, ProjectID.Genre);
  }
  set genre(v: string) {
    setEventValue(this.events, v, ProjectID.Genre);
  }

  get licensed(): boolean | undefined {
    return getEventValue<boolean>(this.events, ProjectID.Licensed);
  }
  set licensed(v: boolean) {
    setEventValue(this.events, v, ProjectID.Licensed);
  }

  /**
   * The license holder's username (jumbled). The decoding algorithm is
   * a 1:1 port of PyFLP's, which thanks @codecat/libflp.
   */
  get licensee(): string | undefined {
    if (!this.events.has(ProjectID.Licensee)) return undefined;
    const event = this.events.first(ProjectID.Licensee);
    const enc = event.value as string;
    const out: number[] = [];
    for (let idx = 0; idx < enc.length; idx++) {
      const ch = enc.charCodeAt(idx);
      const c1 = ch - 26 + idx;
      const c2 = ch + 49 + idx;
      for (const num of [c1, c2]) {
        if (isAlnum(num)) {
          out.push(num);
          break;
        }
      }
    }
    return String.fromCharCode(...out);
  }
  set licensee(value: string) {
    if (!this.events.has(ProjectID.Licensee)) {
      throw new PropertyCannotBeSet(ProjectID.Licensee);
    }
    const ev = this.events.first(ProjectID.Licensee);
    const out: number[] = [];
    for (let idx = 0; idx < value.length; idx++) {
      const ch = value.charCodeAt(idx);
      const c1 = ch + 26 - idx;
      const c2 = ch - 49 - idx;
      for (const cp of [c1, c2]) {
        if (cp > 0 && cp <= 127) {
          out.push(cp);
          break;
        }
      }
    }
    (ev as { value: string }).value = String.fromCharCode(...out);
  }

  get looped(): boolean | undefined {
    return getEventValue<boolean>(this.events, ProjectID.LoopActive);
  }
  set looped(v: boolean) {
    setEventValue(this.events, v, ProjectID.LoopActive);
  }

  get main_pitch(): number | undefined {
    return getEventValue<number>(this.events, ProjectID.Pitch);
  }
  set main_pitch(v: number) {
    setEventValue(this.events, v, ProjectID.Pitch);
  }

  get main_volume(): number | undefined {
    return getEventValue<number>(this.events, ProjectID._Volume);
  }
  set main_volume(v: number) {
    setEventValue(this.events, v, ProjectID._Volume);
  }

  // ----- Mixer ----------------------------------------------------------

  get mixer(): Mixer {
    let insertsBegan = false;
    const select = (e: AnyEvent): true | null => {
      if (
        MixerIDSet.has(e.id) ||
        InsertIDSet.has(e.id) ||
        SlotIDSet.has(e.id)
      ) {
        insertsBegan = true;
        return true;
      }
      if (insertsBegan && PluginIDSet.has(e.id)) return true;
      return null;
    };
    return new Mixer(this.events.subtree(select), { version: this.version });
  }

  // ----- Patterns -------------------------------------------------------

  get patterns(): Patterns {
    let arrnewOccurred = false;
    const select = (e: AnyEvent): true | null => {
      if (e.id === ArrangementID.New) arrnewOccurred = true;
      else if (TimeMarkerIDSet.has(e.id) && !arrnewOccurred) return true;
      else if (PatternIDSet.has(e.id) || PatternsIDSet.has(e.id)) return true;
      return null;
    };
    return new Patterns(this.events.subtree(select));
  }

  get pan_law(): PanLaw | undefined {
    return getEventValue<PanLaw>(this.events, ProjectID.PanLaw);
  }
  set pan_law(v: PanLaw) {
    setEventValue(this.events, v, ProjectID.PanLaw);
  }

  // ----- PPQ ------------------------------------------------------------

  get ppq(): number {
    return this._kw["ppq"] as number;
  }
  set ppq(value: number) {
    if (!VALID_PPQS.includes(value as typeof VALID_PPQS[number])) {
      throw new RangeError(`Expected one of ${JSON.stringify(VALID_PPQS)}; got ${value}`);
    }
    this._kw["ppq"] = value;
  }

  get show_info(): boolean | undefined {
    return getEventValue<boolean>(this.events, ProjectID.ShowInfo);
  }
  set show_info(v: boolean) {
    setEventValue(this.events, v, ProjectID.ShowInfo);
  }

  get title(): string | undefined {
    return getEventValue<string>(this.events, ProjectID.Title);
  }
  set title(v: string) {
    setEventValue(this.events, v, ProjectID.Title);
  }

  // ----- Tempo ----------------------------------------------------------

  get tempo(): number | undefined {
    if (this.events.has(ProjectID.Tempo)) {
      return (this.events.first(ProjectID.Tempo).value as number) / 1000;
    }
    let tempo: number | undefined;
    if (this.events.has(ProjectID._TempoCoarse)) {
      tempo = this.events.first(ProjectID._TempoCoarse).value as number;
    }
    if (this.events.has(ProjectID._TempoFine)) {
      tempo = (tempo ?? 0) + (this.events.first(ProjectID._TempoFine).value as number) / 1000;
    }
    return tempo;
  }
  set tempo(value: number) {
    if (this.tempo == null) {
      throw new PropertyCannotBeSet(
        ProjectID.Tempo,
        ProjectID._TempoCoarse,
        ProjectID._TempoFine,
      );
    }
    const v = this.version;
    const inWindow = v.ge(new FLVersion(1, 4, 2)) && v.lt(new FLVersion(11));
    const maxTempo = inWindow ? 999.0 : 522.0;

    if (!Number.isInteger(value) && v.lt(new FLVersion(3, 4, 0))) {
      throw new TypeError("Expected an integer; got a float");
    }

    if (value > maxTempo || value < MIN_TEMPO) {
      throw new RangeError(
        `Invalid tempo ${value}; expected ${MIN_TEMPO}-${maxTempo}`,
      );
    }

    if (this.events.has(ProjectID.Tempo)) {
      (this.events.first(ProjectID.Tempo) as { value: number }).value = Math.trunc(value * 1000);
    }
    if (this.events.has(ProjectID._TempoFine)) {
      const fine = Math.trunc((value - Math.floor(value)) * 1000);
      (this.events.first(ProjectID._TempoFine) as { value: number }).value = fine;
    }
    if (this.events.has(ProjectID._TempoCoarse)) {
      (this.events.first(ProjectID._TempoCoarse) as { value: number }).value = Math.floor(value);
    }
  }

  /** Time spent on the project as a Date duration in seconds. */
  get time_spent(): number | undefined {
    if (!this.events.has(ProjectID.Timestamp)) return undefined;
    const ev = this.events.first(ProjectID.Timestamp) as TimestampEvent;
    return ev.value.time_spent * MS_PER_DAY / 1000;
  }

  get url(): string | undefined {
    return getEventValue<string>(this.events, ProjectID.Url);
  }
  set url(v: string) {
    setEventValue(this.events, v, ProjectID.Url);
  }

  // ----- Version --------------------------------------------------------

  get version(): FLVersion {
    if (!this.events.has(ProjectID.FLVersion)) {
      throw new PropertyCannotBeSet(ProjectID.FLVersion);
    }
    const event = this.events.first(ProjectID.FLVersion);
    const parts = (event.value as string).split(".").map((p) => parseInt(p, 10));
    return new FLVersion(parts[0]!, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? null);
  }
  set version(value: FLVersion | string | number[]) {
    if (!this.events.has(ProjectID.FLVersion)) {
      throw new PropertyCannotBeSet(ProjectID.FLVersion);
    }
    let parts: number[];
    if (value instanceof FLVersion) {
      parts = [value.major, value.minor, value.patch];
      if (value.build !== null) parts.push(value.build);
    } else if (typeof value === "string") {
      parts = value.split(".").map((p) => parseInt(p, 10));
    } else {
      parts = [...value];
    }
    if (parts.length < 3 || parts.length > 4) {
      throw new RangeError("Expected format: major.minor.build.patch?");
    }
    const versionStr = parts.join(".");
    (this.events.first(ProjectID.FLVersion) as { value: string }).value = versionStr;
    if (parts.length === 4 && this.events.has(ProjectID.FLBuild)) {
      (this.events.first(ProjectID.FLBuild) as { value: number }).value = parts[3]!;
    }
  }
}

// ===========================================================================
// Helpers
// ===========================================================================

function isAlnum(cp: number): boolean {
  return (
    (cp >= 0x30 && cp <= 0x39) || // 0-9
    (cp >= 0x41 && cp <= 0x5a) || // A-Z
    (cp >= 0x61 && cp <= 0x7a) // a-z
  );
}
