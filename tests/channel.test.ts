import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import {
  Automation,
  Channel,
  Instrument,
  Layer,
  Sampler,
  DeclickMode,
  FilterType,
  LFOShape,
  ReverbType,
  StretchMode,
} from "../src/channel.js";
import { RGBA } from "../src/types.js";

const ASSETS = resolve(__dirname, "assets");

function load<T extends Channel>(preset: string): T {
  const buf = new Uint8Array(readFileSync(resolve(ASSETS, "channels", preset)));
  const project = parse(buf);
  // Reconstruct using ChannelRack-style logic. Easier path: just use first channel.
  const channels = [...project.channels];
  return channels[0] as T;
}

const project = parse(new Uint8Array(readFileSync(resolve(ASSETS, "FL 20.8.4.flp"))));
const rack = project.channels;

describe("channel rack", () => {
  it("size, swing, height, groups", () => {
    expect(rack.size).toBe(project.channel_count);
    expect(rack.fit_to_steps).toBeUndefined();
    expect(rack.height).toBe(646);
    const groupNames = [...rack.groups()].map((g) => g.name);
    expect(groupNames).toEqual(["Audio", "Generators", "Unsorted"]);
    expect(rack.swing).toBeFalsy();
  });
});

describe("channel basic properties", () => {
  it("automation lfo amount", () => {
    const ch = load<Automation>("automation-lfo.fst");
    expect(ch.lfo.amount).toBe(64);
  });
  it("automation point positions", () => {
    const ch = load<Automation>("automation-points.fst");
    const positions = [...ch].map((p) => Math.trunc(p.position ?? 0));
    expect(positions).toEqual([0, 8, 8, 16, 24, 32]);
  });
  it("color", () => {
    const ch = load("colored.fst");
    const expected = RGBA.fromBytes(new Uint8Array([20, 20, 255, 0]));
    expect(ch.color?.equals(expected)).toBe(true);
  });
  it("disabled", () => {
    expect(load("disabled.fst").enabled).toBe(false);
  });
  it("icon", () => {
    expect(load("iconified.fst").icon).toBe(116);
  });
  it("pan: 100% left & right", () => {
    expect(load("100%-left.fst").pan).toBe(0);
    expect(load("100%-right.fst").pan).toBe(12800);
  });
  it("volume: full / zero", () => {
    expect(load("full-volume.fst").volume).toBe(12800);
    expect(load("zero-volume.fst").volume).toBeFalsy();
  });
});

describe("instrument sub-models", () => {
  it("delay", () => {
    const inst = load<Instrument>("delay.fst");
    const d = inst.delay;
    expect(d.feedback).toBe(12800);
    expect(d.echoes).toBe(10);
    expect(d.fat_mode).toBe(true);
    expect(d.mod_x).toBe(0);
    expect(d.mod_y).toBe(256);
    expect(d.pan).toBe(-6400);
    expect(d.ping_pong).toBe(true);
    expect(d.time).toBe(144);
  });
  it("keyboard", () => {
    const k = load<Instrument>("keyboard.fst").keyboard;
    expect(k.add_root).toBe(true);
    expect(k.fine_tune).toBe(100);
    expect(k.key_region).toEqual([48, 72]);
    expect(k.main_pitch).toBe(true);
    expect(k.root_note).toBe(60);
  });
  it("polyphony", () => {
    const p = load<Instrument>("polyphony.fst").polyphony;
    expect(p.mono).toBe(true);
    expect(p.porta).toBe(true);
    expect(p.max).toBe(4);
    expect(p.slide).toBe(820);
  });
  it("routing", () => {
    expect(load<Instrument>("routed.fst").insert).toBe(125);
  });
  it("time", () => {
    const t = load<Instrument>("time.fst").time;
    expect(t.full_porta).toBe(true);
    expect(t.gate).toBe(450);
    expect(t.shift).toBe(1024);
    expect(t.swing).toBe(64);
  });
  it("tracking", () => {
    const tr = load<Instrument>("tracking.fst").tracking;
    expect(tr).toBeDefined();
    expect(Object.keys(tr!).length).toBe(2);
    expect(tr!.keyboard.middle_value).toBe(84);
    expect(tr!.keyboard.mod_x).toBe(-256);
    expect(tr!.keyboard.mod_y).toBe(256);
    expect(tr!.keyboard.pan).toBe(256);
  });
});

describe("layer", () => {
  it("crossfade", () => {
    expect(load<Layer>("layer-crossfade.fst").crossfade).toBe(true);
  });
  it("random", () => {
    expect(load<Layer>("layer-random.fst").random).toBe(true);
  });
});

describe("sampler", () => {
  it("content", () => {
    const c = load<Sampler>("sampler-content.fst").content;
    expect(c.keep_on_disk).toBe(true);
    expect(c.resample).toBe(true);
    expect(c.load_regions).toBe(false);
    expect(c.load_slices).toBe(false);
    expect(c.declick_mode).toBe(DeclickMode.Generic);
  });
  it("cut_group", () => {
    expect(load<Sampler>("cut-groups.fst").cut_group).toEqual([1, 2]);
  });
  it("envelopes", () => {
    const envs = load<Sampler>("envelope.fst").envelopes!;
    expect(Object.keys(envs).length).toBe(5);

    const v = envs.Volume;
    expect(v.enabled).toBe(true);
    expect(v.predelay).toBe(100);
    expect(v.attack).toBe(100);
    expect(v.hold).toBe(100);
    expect(v.decay).toBe(100);
    expect(v.sustain).toBe(0);
    expect(v.release).toBe(100);
    expect(v.synced).toBe(true);
    expect(v.attack_tension).toBe(0);
    expect(v.decay_tension).toBe(0);
    expect(v.release_tension).toBe(0);

    const x = envs["Mod X"];
    expect(x.enabled).toBe(true);
    expect(x.predelay).toBe(65536);
    expect(x.attack).toBe(65536);
    expect(x.hold).toBe(65536);
    expect(x.decay).toBe(65536);
    expect(x.sustain).toBe(128);
    expect(x.release).toBe(65536);
    expect(x.amount).toBe(128);
    expect(x.synced).toBe(false);
    expect(x.attack_tension).toBe(128);
    expect(x.decay_tension).toBe(128);
    expect(x.release_tension).toBe(128);
  });
  it("filter", () => {
    const f = load<Sampler>("sampler-filter.fst").filter;
    expect(f.mod_x).toBe(0);
    expect(f.mod_y).toBe(256);
    expect(f.type).toBe(FilterType.SVFLPx2);
  });
  it("fx", () => {
    const fx = load<Sampler>("sampler-fx.fst").fx;
    expect(fx.boost).toBe(128);
    expect(fx.clip).toBe(true);
    expect(fx.cutoff).toBe(16);
    expect(fx.crossfade).toBe(0);
    expect(fx.fade_in).toBe(1024);
    expect(fx.fade_out).toBe(0);
    expect(fx.fade_stereo).toBe(true);
    expect(fx.fix_trim).toBe(true);
    expect(fx.freq_tilt).toBe(0);
    expect(fx.length).toBe(1.0);
    expect(fx.normalize).toBe(false);
    expect(fx.pogo).toBe(256);
    expect(fx.inverted).toBe(true);
    expect(fx.remove_dc).toBe(false);
    expect(fx.resonance).toBe(640);
    expect(fx.reverb.type).toBe(ReverbType.A);
    expect(fx.reverb.mix).toBe(128);
    expect(fx.reverse).toBe(false);
    expect(fx.ringmod).toEqual([64, 192]);
    expect(fx.start).toBe(0.0);
    expect(fx.stereo_delay).toBe(4096);
    expect(fx.swap_stereo).toBe(true);
    expect(fx.trim).toBe(256);
  });
  it("lfo", () => {
    const lfos = load<Sampler>("lfo.fst").lfos!;
    const v = lfos.Volume;
    expect(v.amount).toBe(128);
    expect(v.attack).toBe(65536);
    expect(v.predelay).toBe(100);
    expect(v.shape).toBe(LFOShape.Pulse);
    expect(v.speed).toBe(65536);
    expect(v.retrig).toBe(true);
    expect(v.synced).toBe(false);
    const x = lfos["Mod X"];
    expect(x.amount).toBe(-128);
    expect(x.attack).toBe(100);
    expect(x.predelay).toBe(65536);
    expect(x.shape).toBe(LFOShape.Sine);
    expect(x.speed).toBe(200);
    expect(x.retrig).toBe(false);
    expect(x.synced).toBe(true);
  });
  it("path", () => {
    expect(load<Sampler>("sampler-path.fst").sample_path).toBe(
      "%FLStudioFactoryData%\\Data\\Patches\\Packs\\Drums\\Kicks\\22in Kick.wav",
    );
  });
  it("pitch shift", () => {
    expect(load<Sampler>("+4800-cents.fst").pitch_shift).toBe(4800);
    expect(load<Sampler>("-4800-cents.fst").pitch_shift).toBe(-4800);
  });
  it("playback", () => {
    const p = load<Sampler>("sampler-playback.fst").playback;
    expect(p.use_loop_points).toBe(true);
    expect(p.ping_pong_loop).toBe(true);
    expect(p.start_offset).toBe(1072693248);
  });
  it("stretching", () => {
    const s = load<Sampler>("sampler-stretching.fst").stretching;
    expect(s.mode).toBe(StretchMode.E3Generic);
    expect(s.multiplier).toBeCloseTo(0.25);
    expect(s.pitch).toBe(1200);
    const t = s.time;
    expect(t).toBeDefined();
    expect(t!.bars).toBe(4);
    expect(t!.beats).toBe(0);
    expect(t!.ticks).toBe(0);
  });
});
