/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * Minimal declarative binary schema combinators, modelled after a subset
 * of the Python `construct` library used by PyFLP. Each schema is a
 * `Schema<T>` with `parse(reader, ctx) -> T` and `build(writer, value, ctx) -> void`.
 */

import { BinaryReader } from "./reader.js";
import { BinaryWriter } from "./writer.js";
import { readVarInt, writeVarInt } from "./varint.js";
import {
  decodeAscii,
  encodeAscii,
  decodeUtf16Le,
  encodeUtf16Le,
  decodeUtf8,
  encodeUtf8,
} from "./strings.js";

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------

/**
 * Parsing/building context, modelling construct's `this._`, `this._params`,
 * `this._index` access patterns. The current struct's parsed/built fields
 * (so-far) are accessible through `fields` (also used as `this[name]`).
 */
export interface Ctx {
  /** Parent context (analogous to construct's `this._`). */
  parent?: Ctx;
  /** Parameters passed to the top-level parser/builder (analogous to `this._params`). */
  params?: Record<string, unknown>;
  /** Current array element index (analogous to `this._index`). */
  index?: number;
  /** Sibling fields inside the current struct already parsed/built. */
  fields?: Record<string, unknown>;
}

export function emptyCtx(params?: Record<string, unknown>): Ctx {
  return { params: params ?? {} };
}

// ---------------------------------------------------------------------------
// Schema interface
// ---------------------------------------------------------------------------

export interface Schema<T> {
  parse(r: BinaryReader, ctx: Ctx): T;
  build(w: BinaryWriter, value: T, ctx: Ctx): void;
}

// ---------------------------------------------------------------------------
// Primitive schemas (little-endian, where applicable)
// ---------------------------------------------------------------------------

export const u8: Schema<number> = {
  parse: (r) => r.readU8(),
  build: (w, v) => w.writeU8(v),
};
export const i8: Schema<number> = {
  parse: (r) => r.readI8(),
  build: (w, v) => w.writeI8(v),
};
export const u16le: Schema<number> = {
  parse: (r) => r.readU16(),
  build: (w, v) => w.writeU16(v),
};
export const i16le: Schema<number> = {
  parse: (r) => r.readI16(),
  build: (w, v) => w.writeI16(v),
};
export const u32le: Schema<number> = {
  parse: (r) => r.readU32(),
  build: (w, v) => w.writeU32(v),
};
export const i32le: Schema<number> = {
  parse: (r) => r.readI32(),
  build: (w, v) => w.writeI32(v),
};
export const u64le: Schema<bigint> = {
  parse: (r) => r.readU64(),
  build: (w, v) => w.writeU64(v),
};
export const i64le: Schema<bigint> = {
  parse: (r) => r.readI64(),
  build: (w, v) => w.writeI64(v),
};
export const f32le: Schema<number> = {
  parse: (r) => r.readF32(),
  build: (w, v) => w.writeF32(v),
};
export const f64le: Schema<number> = {
  parse: (r) => r.readF64(),
  build: (w, v) => w.writeF64(v),
};
/** A 1-byte boolean (`construct.Flag`). */
export const flag: Schema<boolean> = {
  parse: (r) => r.readU8() !== 0,
  build: (w, v) => w.writeU8(v ? 1 : 0),
};

/** Fixed-size byte array. */
export function bytes(n: number): Schema<Uint8Array> {
  return {
    parse: (r) => r.readBytes(n),
    build: (w, v) => {
      if (v.length !== n) {
        throw new Error(`bytes(${n}): expected ${n} bytes, got ${v.length}`);
      }
      w.writeBytes(v);
    },
  };
}

/** Reads/writes the rest of the buffer (`construct.GreedyBytes`). */
export const greedyBytes: Schema<Uint8Array> = {
  parse: (r) => r.readGreedyBytes(),
  build: (w, v) => w.writeBytes(v),
};

/** Variable-length unsigned integer (`construct.VarInt`). */
export const varInt: Schema<number> = {
  parse: (r) => readVarInt(r),
  build: (w, v) => writeVarInt(w, v),
};

// ---------------------------------------------------------------------------
// String schemas
// ---------------------------------------------------------------------------

export type StringEncoding = "ascii" | "utf-16-le" | "utf-8";

function decodeForEncoding(enc: StringEncoding, raw: Uint8Array): string {
  if (enc === "ascii") return decodeAscii(raw);
  if (enc === "utf-16-le") return decodeUtf16Le(raw);
  return decodeUtf8(raw);
}
function encodeForEncoding(enc: StringEncoding, s: string): Uint8Array {
  if (enc === "ascii") return encodeAscii(s);
  if (enc === "utf-16-le") return encodeUtf16Le(s);
  return encodeUtf8(s);
}

/** A greedy string: read until end-of-buffer. */
export function greedyString(encoding: StringEncoding): Schema<string> {
  return {
    parse: (r) => decodeForEncoding(encoding, r.readGreedyBytes()),
    build: (w, v) => w.writeBytes(encodeForEncoding(encoding, v)),
  };
}

/**
 * A string of a context-derived length (in bytes) and a fixed encoding.
 * Length is computed at parse/build time via `lenFn(ctx)`.
 */
export function paddedString(
  lenFn: (ctx: Ctx) => number,
  encoding: StringEncoding,
): Schema<string> {
  return {
    parse: (r, ctx) => {
      const n = lenFn(ctx);
      const raw = r.readBytes(n);
      return decodeForEncoding(encoding, raw);
    },
    build: (w, v) => {
      w.writeBytes(encodeForEncoding(encoding, v));
    },
  };
}

// ---------------------------------------------------------------------------
// Combinators
// ---------------------------------------------------------------------------

/**
 * Wrap an inner schema. On parse: try, and on any error, rewind cursor and
 * return undefined (matches `construct.Optional` semantics).
 *
 * On build: if value is undefined, skip; otherwise call inner.build.
 */
export function optional<T>(inner: Schema<T>): Schema<T | undefined> {
  return {
    parse: (r, ctx) => {
      const start = r.tell();
      try {
        return inner.parse(r, ctx);
      } catch {
        r.seek(start);
        return undefined;
      }
    },
    build: (w, v, ctx) => {
      if (v !== undefined) inner.build(w, v, ctx);
    },
  };
}

/** Adapter (functor): map a `Schema<I>` into a `Schema<O>` via decode/encode. */
export function adapter<I, O>(
  inner: Schema<I>,
  decode: (i: I, ctx: Ctx) => O,
  encode: (o: O, ctx: Ctx) => I,
): Schema<O> {
  return {
    parse: (r, ctx) => decode(inner.parse(r, ctx), ctx),
    build: (w, v, ctx) => inner.build(w, encode(v, ctx), ctx),
  };
}

/**
 * A struct of named fields parsed in order. Returns an object with the same
 * keys as `fields`. Sub-context is set up so each field's parser can access
 * `ctx.parent` and the so-far-parsed fields via `ctx.fields`.
 */
export function struct<F extends Record<string, Schema<unknown>>>(
  fields: F,
): Schema<{ [K in keyof F]: F[K] extends Schema<infer V> ? V : never }> {
  type Out = { [K in keyof F]: F[K] extends Schema<infer V> ? V : never };
  return {
    parse: (r, ctx) => {
      const result: Record<string, unknown> = {};
      const child: Ctx = {
        parent: ctx,
        params: ctx.params,
        fields: result,
      };
      for (const key of Object.keys(fields)) {
        result[key] = fields[key]!.parse(r, child);
      }
      return result as Out;
    },
    build: (w, value, ctx) => {
      const child: Ctx = {
        parent: ctx,
        params: ctx.params,
        fields: value as unknown as Record<string, unknown>,
      };
      for (const key of Object.keys(fields)) {
        const v = (value as Record<string, unknown>)[key];
        if (v !== undefined) fields[key]!.build(w, v, child);
      }
    },
  };
}

/**
 * Repeat parsing of `element` until the reader is exhausted (or the next
 * element parse fails - in which case we rewind and stop). On build,
 * write all elements in order.
 */
export function greedyRange<T>(element: Schema<T>): Schema<T[]> {
  return {
    parse: (r, ctx) => {
      const out: T[] = [];
      while (!r.eof()) {
        const start = r.tell();
        try {
          const child: Ctx = { parent: ctx, params: ctx.params, index: out.length };
          out.push(element.parse(r, child));
        } catch {
          r.seek(start);
          break;
        }
      }
      return out;
    },
    build: (w, vs, ctx) => {
      vs.forEach((v, i) => {
        const child: Ctx = { parent: ctx, params: ctx.params, index: i };
        element.build(w, v, child);
      });
    },
  };
}

/** Read a length then `length` elements; build by writing length followed by elements. */
export function prefixedArray<T>(
  lenSchema: Schema<number>,
  element: Schema<T>,
): Schema<T[]> {
  return {
    parse: (r, ctx) => {
      const n = lenSchema.parse(r, ctx);
      const out: T[] = [];
      for (let i = 0; i < n; i++) {
        const child: Ctx = { parent: ctx, params: ctx.params, index: i };
        out.push(element.parse(r, child));
      }
      return out;
    },
    build: (w, vs, ctx) => {
      lenSchema.build(w, vs.length, ctx);
      vs.forEach((v, i) => {
        const child: Ctx = { parent: ctx, params: ctx.params, index: i };
        element.build(w, v, child);
      });
    },
  };
}

/**
 * Read a length-prefixed value: `lenSchema` gives the byte length of the
 * inner value's encoding. On build, build the inner value to a buffer first,
 * then write its length followed by its bytes.
 */
export function prefixed<T>(
  lenSchema: Schema<number> | Schema<bigint>,
  inner: Schema<T>,
): Schema<T> {
  return {
    parse: (r, ctx) => {
      const lenRaw = (lenSchema as Schema<number | bigint>).parse(r, ctx);
      const len = typeof lenRaw === "bigint" ? Number(lenRaw) : lenRaw;
      const sub = r.readBytes(len);
      const subR = new BinaryReader(sub);
      return inner.parse(subR, ctx);
    },
    build: (w, v, ctx) => {
      const innerW = new BinaryWriter();
      inner.build(innerW, v, ctx);
      const innerBytes = innerW.toBytes();
      // Determine if the length schema expects bigint by probing with a sample.
      const isBigInt = (() => {
        const probe = new BinaryWriter();
        try {
          (lenSchema as Schema<bigint>).build(probe, BigInt(innerBytes.length), ctx);
          return true;
        } catch {
          return false;
        }
      })();
      if (isBigInt) {
        (lenSchema as Schema<bigint>).build(w, BigInt(innerBytes.length), ctx);
      } else {
        (lenSchema as Schema<number>).build(w, innerBytes.length, ctx);
      }
      w.writeBytes(innerBytes);
    },
  };
}

/** Switch on a key derived from context; default schema if no match. */
export function switchOn<K, T>(
  getKey: (ctx: Ctx) => K,
  cases: Map<K, Schema<T>>,
  defaultSchema?: Schema<T>,
): Schema<T> {
  return {
    parse: (r, ctx) => {
      const key = getKey(ctx);
      const s = cases.get(key) ?? defaultSchema;
      if (!s) throw new Error(`switchOn: no case for key ${String(key)} and no default`);
      return s.parse(r, ctx);
    },
    build: (w, v, ctx) => {
      const key = getKey(ctx);
      const s = cases.get(key) ?? defaultSchema;
      if (!s) throw new Error(`switchOn: no case for key ${String(key)} and no default`);
      s.build(w, v, ctx);
    },
  };
}

/** Parse one schema if `cond(ctx)` is true, otherwise the other. */
export function ifThenElse<T>(
  cond: (ctx: Ctx) => boolean,
  thenSchema: Schema<T>,
  elseSchema: Schema<T>,
): Schema<T> {
  return {
    parse: (r, ctx) => (cond(ctx) ? thenSchema : elseSchema).parse(r, ctx),
    build: (w, v, ctx) => (cond(ctx) ? thenSchema : elseSchema).build(w, v, ctx),
  };
}

/** Conditional: parse only if `cond(ctx)` is true; otherwise return undefined. */
export function ifCond<T>(cond: (ctx: Ctx) => boolean, inner: Schema<T>): Schema<T | undefined> {
  return {
    parse: (r, ctx) => (cond(ctx) ? inner.parse(r, ctx) : undefined),
    build: (w, v, ctx) => {
      if (cond(ctx) && v !== undefined) inner.build(w, v, ctx);
    },
  };
}

/** A computed field: doesn't read/write any bytes; computes from context on parse. */
export function computed<T>(fn: (ctx: Ctx) => T): Schema<T> {
  return {
    parse: (_r, ctx) => fn(ctx),
    build: () => {
      /* not serialised */
    },
  };
}

/** A fixed-count array of `element`. */
export function fixedArray<T>(element: Schema<T>, count: number): Schema<T[]> {
  return {
    parse: (r, ctx) => {
      const out: T[] = [];
      for (let i = 0; i < count; i++) {
        const child: Ctx = { parent: ctx, params: ctx.params, index: i };
        out.push(element.parse(r, child));
      }
      return out;
    },
    build: (w, vs, ctx) => {
      if (vs.length !== count) {
        throw new Error(`fixedArray: expected ${count} elements, got ${vs.length}`);
      }
      vs.forEach((v, i) => {
        const child: Ctx = { parent: ctx, params: ctx.params, index: i };
        element.build(w, v, child);
      });
    },
  };
}

/** Get a parent-context value, like `this._.X` in construct. */
export function parentParam(ctx: Ctx, key: string): unknown {
  // construct's `this._` resolves to the parent's params for top-level structs.
  return ctx.parent?.fields?.[key] ?? ctx.params?.[key] ?? ctx.parent?.params?.[key];
}

/** Helper to access top-level params, like `this._params['X']`. */
export function param(ctx: Ctx, key: string): unknown {
  let cur: Ctx | undefined = ctx;
  while (cur) {
    if (cur.params && key in cur.params) return cur.params[key];
    cur = cur.parent;
  }
  return undefined;
}
