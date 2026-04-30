import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import {
  ChannelPLItem,
  PatternPLItem,
  TrackMotion,
  TrackPress,
  TrackSync,
} from "../src/arrangement.js";
import { RGBA } from "../src/types.js";

const ASSETS = resolve(__dirname, "assets");

const project = parse(new Uint8Array(readFileSync(resolve(ASSETS, "FL 20.8.4.flp"))));
const arrangements = project.arrangements;
const arrangement0 = arrangements.at(0)!;
const arrangement1 = arrangements.at(1)!;
const tracks = [...arrangement0.tracks()].slice(0, 22);

describe("arrangements", () => {
  it("size, current, loop_pos, max_tracks, time_signature", () => {
    expect(arrangements.size).toBe(2);
    expect(arrangements.current?.equals(arrangement0)).toBe(true);
    expect(arrangements.loop_pos).toEqual([3840, 5376]);
    expect(arrangements.max_tracks).toBe(500);
    expect(arrangements.time_signature.num).toBe(4);
    expect(arrangements.time_signature.beat).toBe(4);
  });
});

describe("track properties", () => {
  it("color", () => {
    for (const track of tracks) {
      const expected =
        track.name === "Red"
          ? new RGBA(1, 0, 0, 0)
          : RGBA.fromBytes(new Uint8Array([72, 81, 86, 0]));
      expect(track.color?.equals(expected)).toBe(true);
    }
  });

  it("content_locked", () => {
    for (const track of tracks) {
      const expected = track.name === "Locked to content";
      expect(track.content_locked).toBe(expected);
    }
  });

  it("enabled", () => {
    for (const track of tracks) {
      const expected = track.name !== "Disabled";
      expect(track.enabled).toBe(expected);
    }
  });

  it("grouped", () => {
    for (const track of tracks) {
      const expected = track.name === "Grouped";
      expect(track.grouped).toBe(expected);
    }
  });

  it("height", () => {
    for (const track of tracks) {
      let expected: string;
      if (track.name === "Min Size") expected = "0%";
      else if (track.name === "Max Size") expected = "1000%";
      else expected = "100%";
      expect(track.height).toBe(expected);
    }
  });

  it("icon", () => {
    for (const track of tracks) {
      if (track.name === "Iconified") expect(track.icon).toBe(70);
      else expect(track.icon).toBeFalsy();
    }
  });

  it("locked", () => {
    for (const track of tracks) {
      expect(track.locked).toBe(track.name === "Locked");
    }
  });

  it("motion", () => {
    for (const track of tracks) {
      const expected = track.name === "Random Motion" ? TrackMotion.Random : TrackMotion.Stay;
      expect(track.motion).toBe(expected);
    }
  });

  it("name", () => {
    expect(tracks.map((t) => t.name)).toEqual([
      undefined,
      "Enabled",
      "Disabled",
      "Locked",
      "Red",
      "Iconified",
      "Grouped",
      "Audio track",
      "Instrument track",
      "MIDI",
      "Cut pattern",
      "Automation",
      "Locked to content",
      "Locked to size",
      "Min Size",
      "Max Size",
      "Latched",
      "Random Motion",
      "Trigger Sync OFF",
      "Position Sync AUTO",
      "Queued",
      "Intolerant",
    ]);
  });

  it("position_sync", () => {
    for (const track of tracks) {
      const expected = track.name === "Position Sync AUTO" ? TrackSync.Auto : TrackSync.Off;
      expect(track.position_sync).toBe(expected);
    }
  });

  it("press", () => {
    for (const track of tracks) {
      const expected = track.name === "Latched" ? TrackPress.Latch : TrackPress.Retrigger;
      expect(track.press).toBe(expected);
    }
  });

  it("tolerant", () => {
    for (const track of tracks) {
      expect(track.tolerant).toBe(track.name !== "Intolerant");
    }
  });

  it("queued", () => {
    for (const track of tracks) {
      expect(track.queued).toBe(track.name === "Queued");
    }
  });

  it("items by track type", () => {
    for (const track of tracks) {
      let numItems = 0;
      const items = [...track];
      if (track.name === "Audio track") {
        numItems = 16;
        for (const it of items) expect(it).toBeInstanceOf(ChannelPLItem);
        const iids = new Set(items.map((it) => (it as ChannelPLItem).channel?.iid));
        expect(iids).toEqual(new Set([11]));
      } else if (track.name === "MIDI") {
        numItems = 4;
        for (const it of items) expect(it).toBeInstanceOf(PatternPLItem);
        const iids = new Set(items.map((it) => (it as PatternPLItem).pattern?.iid));
        expect(iids).toEqual(new Set([3]));
        expect(items.map((it) => it.position)).toEqual([0, 384, 768, 1152]);
      } else if (track.name === "Cut pattern" || track.name === "Automation") {
        numItems = 1;
      }
      expect(items.length).toBe(numItems);
      expect(items.map((it) => it.group)).toEqual(new Array(numItems).fill(0));
    }
  });
});

describe("arrangement details", () => {
  it("first arrangement", () => {
    expect(arrangement0.name).toBe("Just tracks");
    expect([...arrangement0.timemarkers()].length).toBe(0);
    expect([...arrangement0.tracks()].length).toBe(500);
  });
  it("second arrangement", () => {
    expect(arrangement1.name).toBe("Just timemarkers");
    expect([...arrangement1.timemarkers()].length).toBe(11);
    expect([...arrangement1.tracks()].length).toBe(500);
  });
});
