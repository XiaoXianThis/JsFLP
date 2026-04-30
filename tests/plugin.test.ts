import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../src/index.js";
import { EventModel } from "../src/models.js";
import {
  BooBass,
  FruitKick,
  FruityBalance,
  FruityBloodOverdrive,
  FruityCenter,
  FruityFastDist,
  FruitySend,
  FruitySoftClipper,
  FruityStereoEnhancer,
  Plucked,
  PluginID,
  Soundgoodizer,
  VSTPlugin,
  WrapperPage,
} from "../src/plugin.js";

const ASSETS = resolve(__dirname, "assets");

function getPlugin<T extends EventModel>(
  preset: string,
  Ctor: new (...args: ConstructorParameters<typeof EventModel>) => T,
): T {
  const buf = new Uint8Array(readFileSync(resolve(ASSETS, "plugins", preset)));
  const project = parse(buf);
  const sub = project.events.subtree((e) => e.id === PluginID.Data || e.id === PluginID.Wrapper);
  return new Ctor(sub);
}

describe("native plugins", () => {
  it("BooBass", () => {
    const p = getPlugin("boobass.fst", BooBass);
    expect(p.bass).toBe(32767);
    expect(p.mid).toBe(32767);
    expect(p.high).toBe(32767);
  });
  it("FruitKick", () => {
    const p = getPlugin("fruit-kick.fst", FruitKick);
    expect(p.max_freq).toBe(-876);
    expect(p.min_freq).toBe(75);
    expect(p.freq_decay).toBe(163);
    expect(p.amp_decay).toBe(208);
    expect(p.click).toBe(39);
    expect(p.distortion).toBe(62);
  });
  it("FruityBalance", () => {
    const p = getPlugin("fruity-balance.fst", FruityBalance);
    expect(p.volume).toBe(256);
    expect(p.pan).toBe(0);
  });
  it("FruityBloodOverdrive", () => {
    const p = getPlugin("fruity-blood-overdrive.fst", FruityBloodOverdrive);
    expect(p.pre_band).toBe(0);
    expect(p.color).toBe(5000);
    expect(p.pre_amp).toBe(0);
    expect(p.x100).toBe(false);
    expect(p.post_filter).toBe(0);
  });
  it("FruityCenter", () => {
    expect(getPlugin("fruity-center.fst", FruityCenter).enabled).toBe(false);
  });
  it("FruityFastDist", () => {
    const p = getPlugin("fruity-fast-dist.fst", FruityFastDist);
    expect(p.pre).toBe(128);
    expect(p.threshold).toBe(10);
    expect(p.kind).toBe("A");
    expect(p.mix).toBe(128);
    expect(p.post).toBe(128);
  });
  it("FruitySend", () => {
    const p = getPlugin("fruity-send.fst", FruitySend);
    expect(p.dry).toBe(256);
    expect(p.send_to).toBe(-1);
    expect(p.pan).toBe(0);
    expect(p.volume).toBe(256);
  });
  it("FruitySoftClipper", () => {
    const p = getPlugin("fruity-soft-clipper.fst", FruitySoftClipper);
    expect(p.threshold).toBe(100);
    expect(p.post).toBe(128);
  });
  it("FruityStereoEnhancer", () => {
    const p = getPlugin("fruity-stereo-enhancer.fst", FruityStereoEnhancer);
    expect(p.stereo_separation).toBe(0);
    expect(p.effect_position).toBe("post");
    expect(p.phase_offset).toBe(0);
    expect(p.phase_inversion).toBe("none");
    expect(p.pan).toBe(0);
    expect(p.volume).toBe(256);
  });
  it("Plucked", () => {
    const p = getPlugin("plucked.fst", Plucked);
    expect(p.decay).toBe(176);
    expect(p.color).toBe(56);
    expect(p.normalize).toBe(true);
    expect(p.gate).toBe(true);
    expect(p.widen).toBe(false);
  });
  it("Soundgoodizer", () => {
    const p = getPlugin("soundgoodizer.fst", Soundgoodizer);
    expect(p.amount).toBe(600);
    expect(p.mode).toBe("A");
  });
});

describe("VST plugins", () => {
  it("DJMFilter VST", () => {
    const p = getPlugin("xfer-djmfilter.fst", VSTPlugin);
    expect(p.name).toBe("DJMFilter");
    expect(p.vendor).toBe("Xfer Records");
    expect(p.plugin_path).toBe(
      "C:\\Program Files\\Common Files\\VST2\\Xfer Records\\DJMFilter_x64.dll",
    );
  });

  it("FruityWrapper full property check", () => {
    const w = getPlugin("fruity-wrapper.fst", VSTPlugin);
    // Wrapper props
    expect(w.compact).toBe(false);
    expect(w.demo_mode).toBe(false);
    expect(w.detached).toBe(false);
    expect(w.directx).toBe(false);
    expect(w.disabled).toBe(false);
    expect(w.generator).toBe(true);
    expect(w.height).toBe(410);
    expect(w.minimized).toBe(false);
    expect(w.multithreaded).toBe(true);
    expect(w.page).toBe(WrapperPage.Settings);
    expect(w.smart_disable).toBe(false);
    expect(w.visible).toBe(true);
    expect(w.width).toBe(561);

    // VST sub-options
    expect(w.automation.notify_changes).toBe(true);
    expect(w.compatibility.buffers_maxsize).toBe(true);
    expect(w.compatibility.fast_idle).toBe(true);
    expect(w.compatibility.fixed_buffers).toBe(false);
    expect(w.compatibility.process_maximum).toBe(true);
    expect(w.compatibility.reset_on_transport).toBe(true);
    expect(w.compatibility.send_loop).toBe(true);
    expect(w.compatibility.use_time_offset).toBe(false);
    expect(w.midi.input).toBe(6);
    expect(w.midi.output).toBe(9);
    expect(w.midi.pb_range).toBe(36);
    expect(w.midi.send_modx).toBe(false);
    expect(w.midi.send_pb).toBe(false);
    expect(w.midi.send_release).toBe(true);
    expect(w.processing.allow_sd).toBe(true);
    expect(w.processing.bridged).toBe(false);
    expect(w.processing.keep_state).toBe(true);
    expect(w.processing.multithreaded).toBe(true);
    expect(w.processing.notify_render).toBe(true);
    expect(w.ui.accept_drop).toBe(true);
    expect(w.ui.always_update).toBe(false);
    expect(w.ui.dpi_aware).toBe(true);
    expect(w.ui.scale_editor).toBe(false);
  });
});
