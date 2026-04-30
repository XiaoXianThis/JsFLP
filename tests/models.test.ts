import { describe, it, expect } from "vitest";
import { FLVersion } from "../src/types.js";

describe("FLVersion", () => {
  it("toString omits build when null", () => {
    expect(new FLVersion(20, 8, 4).toString()).toBe("20.8.4");
    expect(new FLVersion(20, 8, 4, 2576).toString()).toBe("20.8.4.2576");
  });
  it("comparison helpers", () => {
    expect(new FLVersion(20).gt(new FLVersion(19, 9, 9))).toBe(true);
    expect(new FLVersion(20).lt(new FLVersion(20, 0, 1))).toBe(true);
    expect(new FLVersion(20, 8).equals(new FLVersion(20, 8))).toBe(true);
  });
});
