import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import { HeaderCorrupted } from "../src/exceptions.js";

const CORRUPTED = resolve(__dirname, "assets", "corrupted");

const cases: Array<[string, RegExp]> = [
  ["invalid-header-magic.flp", /FLhd/],
  ["invalid-header-size.flp", /6/],
  ["invalid-format.flp", /Unsupported project file format/],
  ["invalid-ppq.flp", /Invalid PPQ/],
  ["invalid-data-magic.flp", /FLdt/],
  ["invalid-event-size.flp", /Data chunk size corrupted/],
];

describe("corrupted FLPs raise HeaderCorrupted", () => {
  for (const [filename, msgPattern] of cases) {
    it(filename, () => {
      const buf = new Uint8Array(readFileSync(resolve(CORRUPTED, filename)));
      expect(() => parse(buf)).toThrow(HeaderCorrupted);
      try {
        parse(buf);
      } catch (e) {
        expect((e as Error).message).toMatch(msgPattern);
      }
    });
  }
});
