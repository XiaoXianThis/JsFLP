/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Node.js convenience helpers. Imports `node:fs/promises` lazily so this
 * file can be included from a browser bundler without pulling in fs.
 */

import { parse, save } from "./index.js";
import type { Project } from "./project.js";

/**
 * Parse a `.flp` file from disk.
 *
 * @param path Filesystem path to the FLP.
 * @returns The parsed `Project`.
 */
export async function parseFile(path: string): Promise<Project> {
  const fs = await import("node:fs/promises");
  const data = await fs.readFile(path);
  return parse(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
}

/**
 * Serialise a `Project` and write it to disk.
 *
 * @param project Parsed project to write.
 * @param path Destination file path.
 */
export async function saveFile(project: Project, path: string): Promise<void> {
  const fs = await import("node:fs/promises");
  const out = save(project);
  await fs.writeFile(path, out);
}
