# jsflp

[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)
[![npm](https://img.shields.io/npm/v/@xiaoxianthis/jsflp)](https://www.npmjs.com/package/@xiaoxianthis/jsflp)

[English](./README.md)

**高保真的 FL Studio 工程文件（`.flp`）解析器与序列化器，适用于 Node.js 和浏览器。**

`jsflp` 是优秀的 Python 库 [**PyFLP**](https://github.com/demberto/PyFLP)（作者 demberto）的 1:1 TypeScript 移植版。其公开 API、属性名（`snake_case`）、行为、异常和往返保证与原版完全一致，同时以**零运行时依赖**的 TypeScript 实现，支持 Node.js 18+ 及所有现代浏览器。

---

## 特性

- **高保真** — `parse` 后 `save` 可逐字节还原原始 `.flp` 文件。内置的 `null_check` 测试加载 `FL 20.8.4.flp` 并断言 `Buffer.equals(input, save(parse(input)))`。
- **零运行时依赖** — 纯 TypeScript，浏览器友好，支持 Tree-shaking，同时提供 ESM 和 CJS 构建及 `.d.ts` 类型声明。
- **PyFLP 兼容 API** — `parse(bytes)`、`save(project)`，以及 `Project`、`Pattern`、`Note`、`Channel`、`Sampler`、`Mixer`、`Insert`、`Slot`、`Arrangement`、`Track`、`VSTPlugin`、原生插件类等模型。
- **强类型** — 每个事件、结构体字段和枚举均有类型定义。

## 安装

```bash
npm install @xiaoxianthis/jsflp
```

## 用法（Node.js）

```ts
import { parseFile, saveFile } from "@xiaoxianthis/jsflp/node";

const project = await parseFile("/path/to/song.flp");

console.log(project.title);            // → "PyFLP Test FLP"
console.log(project.tempo);            // → 69.42
console.log(project.version.toString()); // → "20.8.4.2576"
console.log(project.ppq);              // → 96

// 遍历通道
for (const ch of project.channels) {
  console.log(ch.iid, ch.display_name, ch.color);
}

// 遍历样式
for (const p of project.patterns) {
  console.log(p.iid, p.name, [...p.notes()].length, "notes");
}

// 遍历混音器插槽
for (const insert of project.mixer) {
  console.log(insert.iid, insert.name, insert.volume);
}

// 保存到磁盘
project.title = "Edited";
await saveFile(project, "/path/to/output.flp");
```

## 用法（浏览器 / 框架无关）

```ts
import { parse, save } from "@xiaoxianthis/jsflp";

const buf = new Uint8Array(await file.arrayBuffer());
const project = parse(buf);

const out: Uint8Array = save(project);
const blob = new Blob([out], { type: "application/octet-stream" });
```

## API 概览

公开 API 与 [PyFLP](https://pyflp.readthedocs.io/) 完全一致。所有公开类、枚举和函数使用与 PyFLP 相同的名称，属性保持 `snake_case`（而非 JS 惯用的 `camelCase`）：

| 领域 | 顶层类 |
|---|---|
| 工程 | `Project`、`parse`、`save`、`parseFile`、`saveFile` |
| 通道 | `ChannelRack`、`Channel`、`Sampler`、`Instrument`、`Layer`、`Automation`、`AutomationPoint`、`DisplayGroup`，以及子模型 `Arp`、`Delay`、`FX`、`Envelope`、`SamplerLFO`、`Polyphony`、`Tracking`、`Keyboard`、`Playback`、`TimeStretching`、`Content`、`Filter`、`Reverb`、`LevelAdjusts`、`Time` |
| 样式 | `Patterns`、`Pattern`、`Note`、`Controller` |
| 混音器 | `Mixer`、`Insert`、`Slot`、`InsertEQ`、`InsertEQBand`、`InsertDock` |
| 编排 | `Arrangements`、`Arrangement`、`Track`、`ChannelPLItem`、`PatternPLItem`、`TimeSignature` |
| 时间标记 | `TimeMarker`、`TimeMarkerType` |
| 插件 | `VSTPlugin`、`BooBass`、`FruitKick`、`FruityBalance`、`FruityBloodOverdrive`、`FruityCenter`、`FruityFastDist`、`FruityNotebook2`、`FruitySend`、`FruitySoftClipper`、`FruityStereoEnhancer`、`Plucked`、`Soundgoodizer`、`WrapperPage` |
| 类型 | `FLVersion`、`RGBA`、`MusicalTime` |
| 异常 | `FLPError`、`HeaderCorrupted`、`DataCorrupted`、`EventIDOutOfRange`、`InvalidEventChunkSize`、`PropertyCannotBeSet`、`NoModelsFound`、`ModelNotFound`、`VersionNotDetected`、`ChannelNotFound` |

## 忠于 PyFLP

精心匹配了 PyFLP 的语义：

- 许可证持有人的混淆/解码算法
- 样式/编排时间标记的消歧逻辑
- `Optional` 字段语义（解析失败时回退，构建时跳过）
- `_extra` 贪心字节保留（任何未知的尾部字节在往返中保持不变）
- 按 FL 版本确定的最大插槽/通道表
- `_VolWord`/`_VolByte`/`Levels` 级联处理通道音量/声像
- 音符名称 ↔ MIDI 键值转换（仅使用升号命名）
- `64 位`整数在二进制格式中以 `bigint` 暴露（少见，多为内部长度前缀）

## 构建与贡献

```bash
git clone <repo>
cd jsflp
npm install
npm test          # 运行所有 139 个单元测试（含 null_check 往返测试）
npm run build     # 生成 dist/（ESM + CJS + d.ts）
npm run typecheck
```

## 许可证

GPL-3.0。原始 PyFLP 项目同样采用 GPL-3.0 许可证。

## 致谢

- [demberto](https://github.com/demberto) — **[PyFLP](https://github.com/demberto/PyFLP)** 的作者，本项目是其忠实移植版。
- @codecat / [libflp](https://github.com/codecat/libflp) — 许可证持有人混淆算法的来源（经由 PyFLP 传递）。
