import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import { Pattern, PatternIDSet } from "../src/pattern.js";
import { RGBA } from "../src/types.js";

const ASSETS = resolve(__dirname, "assets");

function getNotes(score: string) {
  const buf = new Uint8Array(readFileSync(resolve(ASSETS, "patterns", score)));
  const project = parse(buf);
  // patterns subtree: only PatternID events
  const sub = project.events.subtree((e) => PatternIDSet.has(e.id));
  return [...new Pattern(sub).notes()];
}

const project = parse(new Uint8Array(readFileSync(resolve(ASSETS, "FL 20.8.4.flp"))));
const patterns = project.patterns;

describe("patterns", () => {
  it("size, current, play_cut_notes", () => {
    expect(patterns.size).toBe(5);
    expect(patterns.current?.equals(patterns.at(4)!)).toBe(true);
    expect(patterns.play_cut_notes).toBe(true);
  });
  it("color of pattern[2]", () => {
    const color = patterns.at(2)!.color;
    expect(color?.equals(new RGBA(0, 1, 0, 0))).toBe(true);
  });
  it("pattern names", () => {
    const names = new Set<string>();
    for (const p of patterns) if (p.name) names.add(p.name);
    expect(names).toEqual(
      new Set(["Default", "Colored", "MIDI", "Timemarkers", "Selected"]),
    );
  });
  it("Timemarkers pattern has 5 timemarkers", () => {
    const p = patterns.at("Timemarkers")!;
    const tms = [...p.timemarkers()];
    expect(tms.length).toBe(5);
  });
});

describe("notes", () => {
  it("empty pattern", () => {
    expect(getNotes("empty.fsc").length).toBe(0);
  });
  it("note color (midi_channel)", () => {
    expect(getNotes("color-9.fsc")[0]!.midi_channel).toBe(8);
  });
  it("fine pitch", () => {
    expect(getNotes("fine-pitch-min-max.fsc").map((n) => n.fine_pitch)).toEqual([0, 240]);
  });
  it("group", () => {
    expect(getNotes("common-group.fsc").map((n) => n.group)).toEqual([1, 1]);
  });
  it("length", () => {
    expect(getNotes("c5-1bar.fsc")[0]!.length).toBe(384);
  });
  it("mod x", () => {
    expect(getNotes("modx-min-max.fsc").map((n) => n.mod_x)).toEqual([255, 0]);
  });
  it("mod y", () => {
    expect(getNotes("mody-min-max.fsc").map((n) => n.mod_y)).toEqual([0, 255]);
  });
  it("key (C major scale)", () => {
    const expected = ["C5", "D5", "E5", "F5", "G5", "A5", "B5", "C6"];
    expect(getNotes("c-major-scale.fsc").map((n) => n.key)).toEqual(expected);
  });
  it("pan", () => {
    expect(getNotes("pan-min-max.fsc").map((n) => n.pan)).toEqual([128, 0]);
  });
  it("position", () => {
    const positions = getNotes("c-major-scale.fsc").map((n) => n.position);
    expect(positions).toEqual([0, 384, 768, 1152, 1536, 1920, 2304, 2688]);
  });
  it("rack channel", () => {
    const channels = new Set(getNotes("multi-channel.flp").map((n) => n.rack_channel));
    expect(channels).toEqual(new Set([0, 1]));
  });
  it("release", () => {
    expect(getNotes("release-min-max.fsc").map((n) => n.release)).toEqual([0, 128]);
  });
  it("slide", () => {
    expect(getNotes("slide-note.fsc")[0]!.slide).toBe(true);
  });
  it("velocity", () => {
    expect(getNotes("velocity-min-max.fsc").map((n) => n.velocity)).toEqual([0, 128]);
  });
});
