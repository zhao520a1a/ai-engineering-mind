#!/usr/bin/env node
'use strict';
/**
 * Offline adaptation of node-transformer-template.js:
 * JSON config -> deterministic TRANSFORM -> one JSON result (no clock/preview).
 *
 * node asset-check.cjs --input=<config.json|-> [--output=<NEW.json>]
 * Paths, including paths inside config, resolve against the caller's cwd.
 * fingerprint: {operation:'fingerprint', files:[{path,role,sourcePage?,sourceUrl?}]}
 * compare: {operation:'compare', original:<path|descriptor>, download:<path|descriptor>,
 *           expectedSha256?:<64 hex>, expectedSize?:<bytes|{width,height}>}
 * Descriptors in compare may omit role. URLs must already be canonical http(s);
 * they are never repaired, fetched or guessed. Both source fields reject credentials
 * and sensitive query keys before any result can be persisted. Missing URLs are OK.
 *
 * Results contain basenames, format (magic, not extension), width/height (null for
 * PDF/binary), bytes, full lowercase SHA256 and verbatim public provenance.
 * compare checks both files against expectations; mismatch exits 1 with diagnostics.
 * --output uses wx, requires an existing parent and never overwrites or creates dirs.
 * Limits: 64 files, 128 KiB config, 256 MiB per asset. Errors are fixed, redacted JSON.
 * This is a container/header checker, NOT a complete image or PDF decoder: PNG CRC
 * and chunk structure, JPEG marker/scan boundaries and EOI, WebP RIFF/VP8/VP8L/VP8X
 * (including animation frame bounds). Pixel/entropy decoding is NOT performed.
 * Human Read/browser visual review remains mandatory; PDF contents are not validated.
 */
const fs = require('node:fs');
const crypto = require('node:crypto');

const LIMITS = Object.freeze({ config: 128 * 1024, asset: 256 * 1024 * 1024, files: 64 });
const ERRORS = Object.freeze({
  INVALID_ARGS: 'Use --input=<JSON file or -> and optionally --output=<new JSON file>.',
  INVALID_CONFIG: 'Invalid JSON config, field, type or operation.',
  CONFIG_READ: 'Cannot read config as a bounded regular file or stdin.',
  FILE_NOT_FOUND: 'An asset file does not exist.',
  FILE_READ: 'Cannot read an asset as a bounded regular file.',
  FILE_CHANGED: 'An input file changed during reading; retry with stable local files.',
  INVALID_URL: 'Source must be an already canonical absolute http(s) URL; no URL was rewritten.',
  SENSITIVE_URL: 'Refusing to persist a source URL containing credentials or sensitive query parameters.',
  INVALID_SHA256: 'expectedSha256 must contain exactly 64 hexadecimal characters, never 32.',
  INVALID_SIZE: 'expectedSize must be a nonnegative byte count or positive integer {width,height}.',
  INVALID_IMAGE: 'Recognized image has malformed, truncated or inconsistent container/header structure.',
  INVALID_PNG_CRC: 'PNG chunk CRC32 validation failed.',
  OUTPUT_EXISTS: 'Output already exists; exclusive creation refused to overwrite it.',
  OUTPUT_WRITE: 'Cannot create the new output file; its parent must already exist.',
  COMPARISON_MISMATCH: 'Files or configured expectations do not match.',
  INTERNAL_ERROR: 'Asset check failed; no private input or stack trace is emitted.'
});
class CheckError extends Error {
  constructor(code) { super(ERRORS[code]); this.code = code; }
}
function fail(code) { throw new CheckError(code); }
function ensure(condition, code = 'INVALID_IMAGE') { if (!condition) fail(code); }
function object(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function own(value, key) { return Object.prototype.hasOwnProperty.call(value, key); }
function keysOnly(value, allowed, code = 'INVALID_CONFIG') {
  ensure(object(value) && Object.keys(value).every(key => allowed.includes(key)), code);
}
function localPath(value, code = 'INVALID_CONFIG') {
  ensure(typeof value === 'string' && value.length > 0 && value.length <= 4096 &&
    !/[\x00-\x1f\x7f]/.test(value) && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value), code);
  return value;
}
function basename(value) { return value.split(/[\\/]/).pop(); }

// ==================== Configuration parsing ====================
function parseArgs(argv) {
  const args = {};
  for (const arg of argv) {
    const match = /^--(input|output)=(.+)$/.exec(arg);
    ensure(match && !own(args, match[1]), 'INVALID_ARGS');
    args[match[1]] = localPath(match[2], 'INVALID_ARGS');
  }
  ensure(own(args, 'input') && args.output !== '-', 'INVALID_ARGS');
  return args;
}
function readLocal(file, limit, config = false) {
  let fd;
  const readError = config ? 'CONFIG_READ' : 'FILE_READ';
  try {
    // O_NONBLOCK prevents a named pipe from hanging before the regular-file check.
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NONBLOCK);
    const before = fs.fstatSync(fd);
    ensure(before.isFile() && Number.isSafeInteger(before.size) && before.size <= limit, readError);
    const buffer = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < buffer.length) {
      const n = fs.readSync(fd, buffer, offset, buffer.length - offset, null);
      ensure(n > 0, 'FILE_CHANGED');
      offset += n;
    }
    const extra = fs.readSync(fd, Buffer.alloc(1), 0, 1, null);
    const after = fs.fstatSync(fd);
    ensure(extra === 0 && before.size === after.size && before.mtimeMs === after.mtimeMs &&
      before.ctimeMs === after.ctimeMs, 'FILE_CHANGED');
    return buffer;
  } catch (error) {
    if (error instanceof CheckError) throw error;
    fail(!config && error.code === 'ENOENT' ? 'FILE_NOT_FOUND' : readError);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}
function parseInput(input) {
  let buffer;
  if (input === '-') {
    try {
      const chunks = [];
      let total = 0;
      for (;;) {
        const chunk = Buffer.alloc(8192);
        const n = fs.readSync(0, chunk, 0, chunk.length, null);
        if (!n) break;
        total += n;
        ensure(total <= LIMITS.config, 'CONFIG_READ');
        chunks.push(chunk.subarray(0, n));
      }
      buffer = Buffer.concat(chunks);
    } catch (error) {
      if (error instanceof CheckError) throw error;
      fail('CONFIG_READ');
    }
  } else {
    buffer = readLocal(input, LIMITS.config, true);
  }
  try {
    // Fatal UTF-8 decoding avoids silently rewriting malformed provenance bytes.
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer));
  } catch { fail('INVALID_CONFIG'); }
}
function decodedQueryText(value) {
  // Also catch repeatedly percent-encoded credential key names.
  for (let i = 0; i <= value.length; i++) {
    let next;
    try { next = decodeURIComponent(value); } catch { return value; }
    if (next === value) return value;
    value = next;
  }
  fail('SENSITIVE_URL');
}
function sensitiveKey(key) {
  const normalized = decodedQueryText(key).toLowerCase().replace(/[^a-z0-9]/g, '');
  return /token|signature|expir|accesskey|accessid|authorization|credential|secret|password|passwd|apikey|session|auth|policy|jwt/.test(normalized) ||
    /^(sign|sig|key|hmac|ak|sk)$/.test(normalized);
}
function checkQuery(query) {
  const decoded = decodedQueryText(query);
  // Semicolons and nested URL parameters cannot hide credential keys either.
  for (const [key, value] of new URLSearchParams(decoded.replace(/[?;]/g, '&'))) {
    ensure(!sensitiveKey(key), 'SENSITIVE_URL');
    ensure(!/(?:^|[?&#;])[^=&#;]*(?:token|signature|expires|accesskey|authorization|credential|secret|password|api[_-]?key)\s*=/i
      .test(decodedQueryText(value)), 'SENSITIVE_URL');
  }
}
function sourceUrl(value) {
  ensure(typeof value === 'string' && value.length > 0 && value.length <= 4096, 'INVALID_URL');
  let url;
  try { url = new URL(value); } catch { fail('INVALID_URL'); }
  ensure(!url.username && !url.password, 'SENSITIVE_URL');
  checkQuery(url.search.slice(1));
  checkQuery(url.hash.slice(1));
  ensure(/^https?:\/\//.test(value) && ['http:', 'https:'].includes(url.protocol) && url.hostname &&
    url.href === value && !/[\s\x00-\x1f\x7f\\]/.test(value) &&
    !/%(?![0-9a-f]{2})/i.test(value) && !/%(?:0[0-9a-f]|1[0-9a-f]|7f)/i.test(value), 'INVALID_URL');
  return value; // Deliberately not url.href: never repair caller-provided provenance.
}
function descriptor(value, defaultRole) {
  const item = typeof value === 'string' && defaultRole ? { path: value } : value;
  keysOnly(item, ['path', 'role', 'sourcePage', 'sourceUrl']);
  const role = own(item, 'role') ? item.role : defaultRole;
  ensure(typeof role === 'string' && role.length > 0 && role.length <= 128 &&
    !/[\x00-\x1f\x7f]/.test(role), 'INVALID_CONFIG');
  const result = { path: localPath(item.path), role };
  for (const field of ['sourcePage', 'sourceUrl']) {
    if (own(item, field)) result[field] = sourceUrl(item[field]);
  }
  return result;
}
function validateConfig(config) {
  ensure(object(config), 'INVALID_CONFIG');
  if (config.operation === 'fingerprint') {
    keysOnly(config, ['operation', 'files']);
    ensure(Array.isArray(config.files) && config.files.length > 0 && config.files.length <= LIMITS.files,
      'INVALID_CONFIG');
    return { operation: config.operation, files: config.files.map(item => descriptor(item)) };
  }
  ensure(config.operation === 'compare', 'INVALID_CONFIG');
  keysOnly(config, ['operation', 'original', 'download', 'expectedSha256', 'expectedSize']);
  const result = { operation: config.operation, original: descriptor(config.original, 'original'),
    download: descriptor(config.download, 'download') };
  if (own(config, 'expectedSha256')) {
    ensure(typeof config.expectedSha256 === 'string' && /^[0-9a-f]{64}$/i.test(config.expectedSha256), 'INVALID_SHA256');
    result.expectedSha256 = config.expectedSha256.toLowerCase();
  }
  if (own(config, 'expectedSize')) {
    const size = config.expectedSize;
    if (object(size)) {
      keysOnly(size, ['width', 'height'], 'INVALID_SIZE');
      ensure(Number.isSafeInteger(size.width) && size.width > 0 && Number.isSafeInteger(size.height) &&
        size.height > 0, 'INVALID_SIZE');
      result.expectedSize = { width: size.width, height: size.height };
    } else {
      ensure(Number.isSafeInteger(size) && size >= 0, 'INVALID_SIZE');
      result.expectedSize = size;
    }
  }
  return result;
}

// ==================== Bounded format / basic dimensions ====================
const PNG_MAGIC = Buffer.from('89504e470d0a1a0a', 'hex');
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
function crc32(buffer, start, end) {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function bounds(buffer, start, size, end = buffer.length) {
  ensure(Number.isSafeInteger(start) && Number.isSafeInteger(size) && start >= 0 && size >= 0 &&
    end <= buffer.length && start <= end && size <= end - start);
}
function png(buffer) {
  ensure(buffer.length >= 8 && buffer.subarray(0, 8).equals(PNG_MAGIC));
  let offset = 8, width, height, depth, color, palette = false, dataBytes = 0;
  let seenData = false, dataEnded = false;
  while (offset < buffer.length) {
    bounds(buffer, offset, 12);
    const size = buffer.readUInt32BE(offset);
    ensure(size <= 0x7fffffff);
    bounds(buffer, offset + 12, size);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    ensure(/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type));
    const start = offset + 8, end = start + size;
    ensure(crc32(buffer, offset + 4, end) === buffer.readUInt32BE(end), 'INVALID_PNG_CRC');
    ensure(offset !== 8 || type === 'IHDR');
    if (type === 'IHDR') {
      ensure(offset === 8 && size === 13);
      width = buffer.readUInt32BE(start); height = buffer.readUInt32BE(start + 4);
      depth = buffer[start + 8]; color = buffer[start + 9];
      const depths = { 0: [1, 2, 4, 8, 16], 2: [8, 16], 3: [1, 2, 4, 8], 4: [8, 16], 6: [8, 16] };
      ensure(width > 0 && width <= 0x7fffffff && height > 0 && height <= 0x7fffffff &&
        depths[color]?.includes(depth) && buffer[start + 10] === 0 && buffer[start + 11] === 0 &&
        buffer[start + 12] <= 1);
    } else if (type === 'PLTE') {
      ensure(!palette && !seenData && color !== 0 && color !== 4 && size > 0 && size <= 768 && size % 3 === 0);
      ensure(color !== 3 || size / 3 <= 2 ** depth);
      palette = true;
    } else if (type === 'IDAT') {
      ensure(!dataEnded && (color !== 3 || palette));
      seenData = true; dataBytes += size;
    } else if (type === 'IEND') {
      ensure(size === 0 && seenData && dataBytes >= 6 && end + 4 === buffer.length);
      return { format: 'png', width, height };
    } else {
      // Unknown critical chunks cannot be safely claimed as a supported PNG.
      ensure(type[0] === type[0].toLowerCase());
    }
    if (seenData && type !== 'IDAT') dataEnded = true;
    offset = end + 4;
  }
  fail('INVALID_IMAGE'); // Includes missing IHDR / IEND and magic-only fakes.
}
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
function jpeg(buffer) {
  let offset = 2, frame = null, scans = 0;
  while (offset < buffer.length) {
    ensure(buffer[offset++] === 0xff);
    while (offset < buffer.length && buffer[offset] === 0xff) offset++;
    bounds(buffer, offset, 1);
    const marker = buffer[offset++];
    if (marker === 0xd9) {
      ensure(frame && scans > 0 && offset === buffer.length);
      return { format: 'jpeg', width: frame.width, height: frame.height };
    }
    ensure(marker !== 0x00 && marker !== 0xd8 && !(marker >= 0xd0 && marker <= 0xd7));
    if (marker === 0x01) continue; // TEM has no length.
    bounds(buffer, offset, 2);
    const size = buffer.readUInt16BE(offset);
    ensure(size >= 2); bounds(buffer, offset, size);
    const end = offset + size;
    if (SOF.has(marker)) {
      ensure(!frame && size >= 8);
      const count = buffer[offset + 7];
      ensure(count > 0 && size === 8 + count * 3);
      const height = buffer.readUInt16BE(offset + 3), width = buffer.readUInt16BE(offset + 5);
      ensure(width > 0 && height > 0 && buffer[offset + 2] > 0 && buffer[offset + 2] <= 16);
      const components = new Set();
      for (let i = offset + 8; i < end; i += 3) {
        const sampling = buffer[i + 1];
        ensure(!components.has(buffer[i]) && (sampling >> 4) > 0 && (sampling >> 4) <= 4 &&
          (sampling & 15) > 0 && (sampling & 15) <= 4 && buffer[i + 2] <= 3);
        components.add(buffer[i]);
      }
      frame = { width, height, components };
    }
    if (marker !== 0xda) { offset = end; continue; }
    ensure(frame && size >= 6);
    const count = buffer[offset + 2], selectors = new Set();
    ensure(count > 0 && count <= frame.components.size && size === 6 + count * 2);
    for (let i = offset + 3; i < offset + 3 + count * 2; i += 2) {
      ensure(frame.components.has(buffer[i]) && !selectors.has(buffer[i]) &&
        (buffer[i + 1] >> 4) <= 3 && (buffer[i + 1] & 15) <= 3);
      selectors.add(buffer[i]);
    }
    offset = end;
    let entropyBytes = 0;
    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) { entropyBytes++; offset++; continue; }
      const markerStart = offset++;
      while (offset < buffer.length && buffer[offset] === 0xff) offset++;
      bounds(buffer, offset, 1);
      if (buffer[offset] === 0x00) { entropyBytes++; offset++; continue; }
      if (buffer[offset] >= 0xd0 && buffer[offset] <= 0xd7) { offset++; continue; }
      offset = markerStart; break; // Parse the next marker, not an EOI substring search.
    }
    ensure(entropyBytes > 0);
    scans++;
  }
  fail('INVALID_IMAGE');
}
function riffChunks(buffer, start, end) {
  const chunks = [];
  while (start < end) {
    bounds(buffer, start, 8, end);
    const size = buffer.readUInt32LE(start + 4), data = start + 8;
    bounds(buffer, data, size + (size & 1), end);
    ensure(!(size & 1) || buffer[data + size] === 0);
    chunks.push({ type: buffer.toString('latin1', start, start + 4), start: data, size });
    start = data + size + (size & 1);
  }
  return chunks;
}
function webpPayload(buffer, chunk) {
  const { type, start, size } = chunk;
  if (type === 'VP8 ') {
    ensure(size >= 11);
    const tag = buffer.readUIntLE(start, 3), partition = tag >>> 5;
    ensure((tag & 1) === 0 && ((tag >>> 1) & 7) <= 3 && (tag & 16) !== 0 &&
      partition > 0 && partition <= size - 10 &&
      buffer[start + 3] === 0x9d && buffer[start + 4] === 0x01 && buffer[start + 5] === 0x2a);
    const width = buffer.readUInt16LE(start + 6) & 0x3fff;
    const height = buffer.readUInt16LE(start + 8) & 0x3fff;
    ensure(width > 0 && height > 0);
    return { width, height, alpha: false };
  }
  ensure(type === 'VP8L' && size >= 6 && buffer[start] === 0x2f);
  const bits = buffer.readUInt32LE(start + 1);
  ensure((bits >>> 29) === 0);
  return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, alpha: !!(bits & 0x10000000) };
}
function webpImage(buffer, chunks) {
  let image = null, alpha = false;
  for (const chunk of chunks) {
    if (chunk.type === 'ALPH') {
      ensure(!image && !alpha && chunk.size >= 2);
      const header = buffer[chunk.start];
      ensure((header & 0xc0) === 0 && (header & 3) <= 1 && ((header >>> 4) & 3) <= 1);
      alpha = true;
    } else if (chunk.type === 'VP8 ' || chunk.type === 'VP8L') {
      ensure(!image && !(alpha && chunk.type === 'VP8L'));
      image = webpPayload(buffer, chunk);
    }
  }
  ensure(image);
  return { ...image, alpha: alpha || image.alpha };
}
function webp(buffer) {
  bounds(buffer, 0, 12);
  ensure(buffer.readUInt32LE(4) + 8 === buffer.length);
  const chunks = riffChunks(buffer, 12, buffer.length);
  ensure(chunks.length > 0);
  const first = chunks[0];
  if (first.type !== 'VP8X') {
    ensure(['VP8 ', 'VP8L'].includes(first.type) && chunks.every(c =>
      !['VP8X', 'ALPH', 'ANIM', 'ANMF', 'ICCP', 'EXIF', 'XMP '].includes(c.type)));
    const image = webpImage(buffer, chunks);
    return { format: 'webp', width: image.width, height: image.height };
  }
  ensure(first.size === 10);
  const flags = buffer[first.start];
  ensure((flags & 0xc1) === 0 && buffer.readUIntLE(first.start + 1, 3) === 0);
  const width = buffer.readUIntLE(first.start + 4, 3) + 1;
  const height = buffer.readUIntLE(first.start + 7, 3) + 1;
  ensure(width * height <= 0xffffffff);
  const animation = !!(flags & 2), counts = new Map();
  let frames = 0, hasAlpha = false, animationHeader = false;
  for (const chunk of chunks.slice(1)) {
    counts.set(chunk.type, (counts.get(chunk.type) || 0) + 1);
    ensure(chunk.type !== 'VP8X');
    if (chunk.type === 'ANIM') {
      ensure(animation && !animationHeader && frames === 0 && chunk.size === 6);
      animationHeader = true;
    } else if (chunk.type === 'ANMF') {
      ensure(animation && animationHeader && chunk.size >= 16);
      const p = chunk.start;
      const x = buffer.readUIntLE(p, 3) * 2, y = buffer.readUIntLE(p + 3, 3) * 2;
      const w = buffer.readUIntLE(p + 6, 3) + 1, h = buffer.readUIntLE(p + 9, 3) + 1;
      ensure(x + w <= width && y + h <= height && (buffer[p + 15] & 0xfc) === 0);
      const nested = riffChunks(buffer, p + 16, p + chunk.size);
      ensure(nested.every(c => !['VP8X', 'ANIM', 'ANMF', 'ICCP', 'EXIF', 'XMP '].includes(c.type)));
      const image = webpImage(buffer, nested);
      ensure(image.width === w && image.height === h);
      hasAlpha ||= image.alpha;
      frames++;
    } else if (['VP8 ', 'VP8L', 'ALPH'].includes(chunk.type)) {
      ensure(!animation);
    } else if (['ICCP', 'EXIF', 'XMP '].includes(chunk.type)) {
      ensure(counts.get(chunk.type) === 1 && chunk.size > 0);
    }
  }
  if (animation) {
    ensure(animationHeader && frames > 0);
  } else {
    const image = webpImage(buffer, chunks.slice(1));
    ensure(image.width === width && image.height === height);
    hasAlpha = image.alpha;
  }
  ensure(!hasAlpha || !!(flags & 16));
  for (const [type, bit] of [['ICCP', 32], ['EXIF', 8], ['XMP ', 4]]) {
    ensure(!!counts.get(type) === !!(flags & bit));
  }
  return { format: 'webp', width, height };
}
function inspect(buffer) {
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(PNG_MAGIC.subarray(0, 4))) return png(buffer);
  if (buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xd8) return jpeg(buffer);
  if (buffer.toString('latin1', 0, 4) === 'RIFF') {
    ensure(buffer.length >= 12);
    if (buffer.toString('latin1', 8, 12) === 'WEBP') return webp(buffer);
  }
  return { format: buffer.toString('latin1', 0, 5) === '%PDF-' ? 'pdf' : 'binary', width: null, height: null };
}

// ==================== Deterministic transformation ====================
const VALIDATION = Object.freeze({
  scope: 'container-and-basic-dimensions-only',
  pixelDecodePerformed: false,
  pdfContentValidated: false,
  requiresVisualReview: true,
  nextStep: 'A human must visually inspect images with Read or a browser; hashes and headers do not replace visual acceptance.'
});
function fingerprint(item, buffer) {
  const result = { filename: basename(item.path), role: item.role };
  for (const field of ['sourcePage', 'sourceUrl']) if (own(item, field)) result[field] = item[field];
  return { ...result, ...inspect(buffer), bytes: buffer.length,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex') };
}
function TRANSFORM(input) {
  const config = validateConfig(input); // Validate all provenance before touching outputs.
  if (config.operation === 'fingerprint') {
    return { success: true, operation: config.operation,
      files: config.files.map(item => fingerprint(item, readLocal(item.path, LIMITS.asset))),
      validation: VALIDATION };
  }
  const originalBuffer = readLocal(config.original.path, LIMITS.asset);
  const downloadBuffer = readLocal(config.download.path, LIMITS.asset);
  const original = fingerprint(config.original, originalBuffer);
  const download = fingerprint(config.download, downloadBuffer);
  const byteIdentical = originalBuffer.equals(downloadBuffer); // Not a hash-only proxy.
  const sizeMatch = file => typeof config.expectedSize === 'number' ? file.bytes === config.expectedSize :
    file.width === config.expectedSize.width && file.height === config.expectedSize.height;
  const checks = {
    byteIdentical,
    formatMatch: original.format === download.format,
    dimensionsMatch: original.width === download.width && original.height === download.height,
    bytesMatch: original.bytes === download.bytes,
    expectedSha256Match: own(config, 'expectedSha256') ?
      original.sha256 === config.expectedSha256 && download.sha256 === config.expectedSha256 : null,
    expectedSizeMatch: own(config, 'expectedSize') ? sizeMatch(original) && sizeMatch(download) : null
  };
  const success = Object.values(checks).every(value => value !== false);
  return { success, operation: config.operation, original, download, byteIdentical, checks,
    ...(success ? {} : { error: { code: 'COMPARISON_MISMATCH', message: ERRORS.COMPARISON_MISMATCH } }),
    validation: VALIDATION };
}

// ==================== JSON output / entry point ====================
function formatOutput(result) { return JSON.stringify(result) + '\n'; }
function main(argv = process.argv.slice(2)) {
  try {
    const args = parseArgs(argv);
    const result = TRANSFORM(parseInput(args.input));
    const output = formatOutput(result);
    if (args.output) {
      try { fs.writeFileSync(args.output, output, { encoding: 'utf8', flag: 'wx', mode: 0o600 }); }
      catch (error) { fail(error.code === 'EEXIST' ? 'OUTPUT_EXISTS' : 'OUTPUT_WRITE'); }
    }
    process.stdout.write(output);
    process.exitCode = result.success ? 0 : 1;
  } catch (error) {
    const code = error instanceof CheckError ? error.code : 'INTERNAL_ERROR';
    process.stdout.write(formatOutput({ success: false, error: { code, message: ERRORS[code] } }));
    process.exitCode = 1;
  }
}
if (require.main === module) main();
module.exports = { TRANSFORM, inspect };
