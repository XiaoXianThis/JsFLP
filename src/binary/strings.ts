/*
 * jsflp - FL Studio project file (.flp) parser - TypeScript port of PyFLP
 * Copyright (C) 2024 jsflp contributors
 *
 * Licensed under GPL-3.0.
 *
 * String encode/decode helpers for ASCII and UTF-16-LE.
 */

const asciiDecoder = new TextDecoder("ascii");
const utf16leDecoder = new TextDecoder("utf-16le");
const utf8Decoder = new TextDecoder("utf-8");
const utf8Encoder = new TextEncoder();

/** Decodes a UTF-8 byte sequence into a string. */
export function decodeUtf8(bytes: Uint8Array): string {
  return utf8Decoder.decode(bytes);
}

/** Encodes a string as UTF-8 bytes. */
export function encodeUtf8(s: string): Uint8Array {
  return utf8Encoder.encode(s);
}

/** Decodes an ASCII byte sequence into a string. */
export function decodeAscii(bytes: Uint8Array): string {
  return asciiDecoder.decode(bytes);
}

/** Encodes a string as ASCII bytes. Non-ASCII characters are replaced with '?'. */
export function encodeAscii(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) {
    const cp = s.charCodeAt(i);
    out[i] = cp < 128 ? cp : 0x3f; // '?'
  }
  return out;
}

/** Decodes a UTF-16 little-endian byte sequence into a string. */
export function decodeUtf16Le(bytes: Uint8Array): string {
  return utf16leDecoder.decode(bytes);
}

/** Encodes a string as UTF-16 little-endian bytes (length = 2*chars). */
export function encodeUtf16Le(s: string): Uint8Array {
  const out = new Uint8Array(s.length * 2);
  for (let i = 0; i < s.length; i++) {
    const cp = s.charCodeAt(i);
    out[i * 2] = cp & 0xff;
    out[i * 2 + 1] = (cp >>> 8) & 0xff;
  }
  return out;
}
