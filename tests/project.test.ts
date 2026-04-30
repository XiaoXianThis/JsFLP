import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import { FileFormat, PanLaw, VALID_PPQS } from "../src/project.js";
import { FLVersion } from "../src/types.js";

const ASSETS = resolve(__dirname, "assets");

function loadProject() {
  return parse(new Uint8Array(readFileSync(resolve(ASSETS, "FL 20.8.4.flp"))));
}

describe("project: top-level metadata", () => {
  const project = loadProject();

  it("metadata fields", () => {
    expect(project.artists).toBe("demberto");
    expect(project.channel_count).toBe(19);
    const expectedComments = [
      "This is a testing FLP used by PyFLP - An FL Studio project file parser.",
      "",
      "Notes for contributors:",
      "1. Make a separate item for every testable property (and its inverse if its a bool).",
      "2. Give item names related to the property they will be tested for.",
      "",
      "Terms:",
      '"item(s)": Refers to a channel, insert, slot, track, pattern, timemarker, etc.',
      "",
    ].join("\r");
    expect(project.comments).toBe(expectedComments);

    expect(project.created_on).toEqual(new Date(Date.UTC(2022, 8, 16, 20, 47, 12, 746)));
    expect(project.data_path).toBe("");
    expect(project.format).toBe(FileFormat.Project);
    expect(project.genre).toBe("Testing...");
    expect(project.licensed).toBe(true);
    expect(project.licensee).toBe("VIKTORKHLEBNIKOV38394416");
    expect(project.looped).toBe(true);
    expect(project.main_pitch).toBe(0);
    expect(project.main_volume).toBeUndefined();
    expect(project.pan_law).toBe(PanLaw.Circular);
    expect(project.ppq).toBe(96);
    expect(project.show_info).toBe(true);
    expect(project.tempo).toBeCloseTo(69.42, 3);
    expect(project.title).toBe("PyFLP Test FLP");
    expect(project.url).toBe("https://github.com/demberto/PyFLP");
    expect(project.version.equals(new FLVersion(20, 8, 4, 2576))).toBe(true);
  });

  it("setter validation", () => {
    expect(() => {
      project.channel_count = -1;
    }).toThrow(/cannot be less than zero/);
    expect(() => {
      project.ppq = 0;
    }).toThrow();
    expect(() => {
      project.tempo = 999.0;
    }).toThrow();
    expect(() => {
      project.version = "2.2";
    }).toThrow(/major\.minor\.build\.patch/);
  });

  it("VALID_PPQS contents", () => {
    expect(VALID_PPQS.includes(96)).toBe(true);
    expect(VALID_PPQS.includes(0 as never)).toBe(false);
  });
});
