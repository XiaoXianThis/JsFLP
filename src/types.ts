/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 */

/**
 * Represents an FL Studio version: major.minor.patch[.build].
 */
export class FLVersion {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly build: number | null;

  constructor(major: number, minor = 0, patch = 0, build: number | null = null) {
    this.major = major;
    this.minor = minor;
    this.patch = patch;
    this.build = build;
  }

  toString(): string {
    const base = `${this.major}.${this.minor}.${this.patch}`;
    return this.build !== null ? `${base}.${this.build}` : base;
  }

  /**
   * Compare two versions. Returns negative if a < b, 0 if equal, positive if a > b.
   * The `build` component is ignored if either side has `null` for it.
   */
  static compare(a: FLVersion, b: FLVersion): number {
    if (a.major !== b.major) return a.major - b.major;
    if (a.minor !== b.minor) return a.minor - b.minor;
    if (a.patch !== b.patch) return a.patch - b.patch;
    const ab = a.build ?? 0;
    const bb = b.build ?? 0;
    return ab - bb;
  }

  equals(other: FLVersion): boolean {
    return (
      this.major === other.major &&
      this.minor === other.minor &&
      this.patch === other.patch &&
      this.build === other.build
    );
  }

  /** Convenience comparison helpers. */
  lt(other: FLVersion): boolean {
    return FLVersion.compare(this, other) < 0;
  }
  le(other: FLVersion): boolean {
    return FLVersion.compare(this, other) <= 0;
  }
  gt(other: FLVersion): boolean {
    return FLVersion.compare(this, other) > 0;
  }
  ge(other: FLVersion): boolean {
    return FLVersion.compare(this, other) >= 0;
  }
}

/**
 * A musical time location (bars, beats, ticks).
 *
 * Conventions used by FL Studio's internal representation:
 * - 1 bar == 16 beats == 768 (internal representation)
 * - 1 beat == 240 ticks == 48 (internal representation)
 * - 5 ticks == 1 (internal representation)
 */
export class MusicalTime {
  readonly bars: number;
  readonly beats: number;
  readonly ticks: number;

  constructor(bars: number, beats: number, ticks: number) {
    this.bars = bars;
    this.beats = beats;
    this.ticks = ticks;
  }

  equals(other: MusicalTime): boolean {
    return this.bars === other.bars && this.beats === other.beats && this.ticks === other.ticks;
  }
}

/**
 * RGBA color with each channel in the range [0.0, 1.0].
 */
export class RGBA {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
  readonly alpha: number;

  constructor(red: number, green: number, blue: number, alpha: number) {
    this.red = red;
    this.green = green;
    this.blue = blue;
    this.alpha = alpha;
  }

  /** Construct from a 4-byte buffer. */
  static fromBytes(buf: Uint8Array): RGBA {
    if (buf.length !== 4) {
      throw new Error(`Expected 4 bytes for RGBA; got ${buf.length}`);
    }
    return new RGBA(buf[0]! / 255, buf[1]! / 255, buf[2]! / 255, buf[3]! / 255);
  }

  toBytes(): Uint8Array {
    return new Uint8Array([
      Math.round(this.red * 255),
      Math.round(this.green * 255),
      Math.round(this.blue * 255),
      Math.round(this.alpha * 255),
    ]);
  }

  equals(other: RGBA): boolean {
    return (
      this.red === other.red &&
      this.green === other.green &&
      this.blue === other.blue &&
      this.alpha === other.alpha
    );
  }
}
