import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse, save } from "../src/index.js";

const ASSETS = resolve(__dirname, "assets");

describe("null_check: parse → save round-trip is byte-identical", () => {
  it("FL 20.8.4.flp", () => {
    const inputPath = resolve(ASSETS, "FL 20.8.4.flp");
    const original = new Uint8Array(readFileSync(inputPath));
    const project = parse(original);
    const out = save(project);
    expect(out.length).toBe(original.length);
    // Compare byte-by-byte; show first difference if any.
    for (let i = 0; i < original.length; i++) {
      if (out[i] !== original[i]) {
        throw new Error(
          `Byte mismatch at offset ${i}: original=0x${original[i]!.toString(16)} got=0x${out[i]!.toString(16)}`,
        );
      }
    }
  });
});
