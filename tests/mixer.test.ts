import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import {
  Insert,
  InsertDock,
  Mixer,
  MixerID,
  MixerParamsEvent,
} from "../src/mixer.js";
import { RGBA } from "../src/types.js";

const ASSETS = resolve(__dirname, "assets");

function getInsert(preset: string): Insert {
  const buf = new Uint8Array(readFileSync(resolve(ASSETS, "inserts", preset)));
  const project = parse(buf);
  const mixer = project.mixer;
  const params = mixer.events.first(MixerID.Params) as MixerParamsEvent;
  const items = [...params.items_.values()][0]!;
  return new Insert(mixer.events, { iid: 0, max_slots: 10, params: items });
}

const project = parse(new Uint8Array(readFileSync(resolve(ASSETS, "FL 20.8.4.flp"))));
const mixer = project.mixer;
const inserts: Insert[] = [];
for (const ins of mixer) {
  inserts.push(ins);
  if (inserts.length >= 25) break;
}

describe("mixer", () => {
  it("apdc / size / max_inserts / max_slots", () => {
    expect(mixer.apdc).toBe(true);
    expect(mixer.size).toBe(127);
    expect(mixer.max_inserts).toBe(127);
    expect(mixer.max_slots).toBe(10);
  });
});

describe("insert single-preset properties", () => {
  it("bypassed", () => {
    expect(getInsert("effects-bypassed.fst").bypassed).toBe(true);
  });
  it("channels swapped", () => {
    expect(getInsert("channels-swapped.fst").channels_swapped).toBe(true);
  });
  it("color", () => {
    const c = getInsert("colored.fst").color!;
    const expected = RGBA.fromBytes(new Uint8Array([255, 20, 20, 0]));
    expect(c.equals(expected)).toBe(true);
  });
  it("enabled (disabled fixture)", () => {
    expect(getInsert("disabled.fst").enabled).toBe(false);
  });
  it("locked", () => {
    expect(getInsert("locked.fst").locked).toBe(true);
  });
  it("pan", () => {
    expect(getInsert("100%-left.fst").pan).toBe(-6400);
    expect(getInsert("100%-right.fst").pan).toBe(6400);
  });
  it("polarity reversed", () => {
    expect(getInsert("polarity-reversed.fst").polarity_reversed).toBe(true);
  });
  it("stereo separation", () => {
    expect(getInsert("100%-merged.fst").stereo_separation).toBe(64);
    expect(getInsert("100%-separated.fst").stereo_separation).toBe(-64);
  });
  it("eq", () => {
    const eq = getInsert("post-eq.fst").eq;
    expect(eq.low.freq).toBe(0);
    expect(eq.low.gain).toBe(1800);
    expect(eq.low.reso).toBe(0);
    expect(eq.mid.freq).toBe(33145);
    expect(eq.mid.gain).toBe(0);
    expect(eq.mid.reso).toBe(17500);
    expect(eq.high.freq).toBe(65536);
    expect(eq.high.gain).toBe(-1800);
    expect(eq.high.reso).toBe(65536);
  });
});

describe("insert dock (full project)", () => {
  it("docks classified by name/iid", () => {
    const sends = new Set([101, 102, 103, 104]);
    for (const insert of inserts) {
      if (insert.name === "Docked left" || insert.name === "Master") {
        expect(insert.dock).toBe(InsertDock.Left);
      } else if (insert.name === "Docked right" || sends.has(insert.iid)) {
        expect(insert.dock).toBe(InsertDock.Right);
      } else {
        expect(insert.dock).toBe(InsertDock.Middle);
      }
    }
  });
});

describe("insert routes (full project)", () => {
  it("inserts[5] has no routes", () => {
    expect([...inserts[5]!.routes()].length).toBe(0);
  });
});
