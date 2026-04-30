# Changelog

## 0.1.0 — Initial release

- High-fidelity TypeScript port of [PyFLP](https://github.com/demberto/PyFLP).
- `parse(bytes)` and `save(project): Uint8Array` — pure, no I/O.
- `parseFile(path)` / `saveFile(project, path)` for Node.js.
- Zero runtime dependencies; works in Node.js 18+ and modern browsers.
- ESM + CJS builds with bundled type declarations.
- 139 unit tests, including byte-for-byte round-trip on `FL 20.8.4.flp`.
- Full PyFLP API surface: Project, Channel/Sampler/Instrument/Layer/Automation,
  Patterns/Note/Controller, Mixer/Insert/Slot, Arrangement/Track,
  TimeMarker, VSTPlugin and all native plugin classes.
