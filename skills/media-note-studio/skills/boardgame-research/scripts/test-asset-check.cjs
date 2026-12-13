#!/usr/bin/env node
'use strict';
/**
 * Offline regression suite. Run with ASSET_CHECK_TEST_CONFIG=/absolute/config.json
 * node --test /absolute/path/test-asset-check.cjs. No user-directory defaults.
 * Test-only JSON keys: outputDir, projectDir, png, jpeg, webp, webpx (absolute paths),
 * pngWidth, pngHeight, jpegWidth, jpegHeight, webpWidth, webpHeight, webpxWidth,
 * webpxHeight (independently verified positive integer pixel dimensions).
 * outputDir and the read-only fixture root projectDir must already exist.
 * The caller must `ls` outputDir before running; all artifacts use exclusive create.
 * No mkdir, cleanup, network, install or real-skill writes. Config is tests-only.
 * webp must be simple lossy VP8; webpx must be extended VP8X+ALPH.
 * Synthetic containers test header handling ONLY, not visual/pixel acceptance.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const assert = require('node:assert/strict');
const { inspect } = require('./asset-check.cjs');

function absolutePath(value, label) {
  assert.ok(typeof value === 'string' && path.isAbsolute(value), `${label} must be an absolute path`);
  return value;
}
const CONFIG = absolutePath(process.env.ASSET_CHECK_TEST_CONFIG, 'ASSET_CHECK_TEST_CONFIG (required)');
assert.ok(fs.statSync(CONFIG).isFile(), 'ASSET_CHECK_TEST_CONFIG must name a JSON file');
const cfg = JSON.parse(fs.readFileSync(CONFIG, 'utf8'));
assert.ok(cfg && typeof cfg === 'object' && !Array.isArray(cfg), 'test config must be a JSON object');
const PROJECT = absolutePath(cfg.projectDir, 'projectDir');
const ASSETS = absolutePath(cfg.outputDir, 'outputDir');
assert.ok(fs.statSync(PROJECT).isDirectory(), 'projectDir must already exist');
assert.ok(fs.statSync(ASSETS).isDirectory(), 'outputDir must already exist');
for (const format of ['png', 'jpeg', 'webp', 'webpx']) {
  const fixture = absolutePath(cfg[format], format);
  assert.ok(fs.statSync(fixture).isFile(), `${format} fixture must be an existing file`);
  const relative = path.relative(fs.realpathSync(PROJECT), fs.realpathSync(fixture));
  assert.ok(relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative),
    `${format} fixture must be inside the read-only projectDir`);
  for (const axis of ['Width', 'Height']) {
    const key = `${format}${axis}`;
    assert.ok(Number.isSafeInteger(cfg[key]) && cfg[key] > 0,
      `${key} must be an independently verified positive integer`);
  }
}
const SCRIPT = path.join(__dirname, 'asset-check.cjs');
const PNG = cfg.png, JPG = cfg.jpeg, WEBP = cfg.webp, WEBPX = cfg.webpx;
const PREFIX = `asset-check-${process.pid}-${crypto.randomBytes(6).toString('hex')}`;
let sequence = 0;
function nextName(name) { return path.join(ASSETS, `${PREFIX}-${++sequence}-${name}`); }
function artifact(name, contents) {
  const file = nextName(name);
  fs.writeFileSync(file, contents, { flag: 'wx', mode: 0o600 });
  return file;
}
function digest(buffer) { return crypto.createHash('sha256').update(buffer).digest('hex'); }
function invoke(config, args = [], inputFile = null) {
  const result = spawnSync(process.execPath, [SCRIPT, `--input=${inputFile || '-'}`, ...args], {
    cwd: PROJECT,
    input: inputFile ? undefined : typeof config === 'string' ? config : JSON.stringify(config),
    encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.stderr, '');
  assert.equal(result.stdout.trim().split('\n').length, 1, 'exactly one compact JSON result');
  assert.ok(!result.stdout.includes(PROJECT), 'stdout must not expose the private project path');
  assert.ok(!result.stdout.includes('data:image'));
  const json = JSON.parse(result.stdout);
  assert.ok(!Object.hasOwn(json, 'stack'));
  assert.ok(!Object.hasOwn(json, 'data'));
  assert.ok(!Object.hasOwn(json, 'base64'));
  return { ...result, json };
}
function fingerprint(file, extra = {}) {
  return { operation: 'fingerprint', files: [{ path: file, role: 'box-art', ...extra }] };
}
function expectError(result, code) {
  assert.equal(result.status, 1);
  assert.equal(result.json.success, false);
  assert.equal(result.json.error.code, code);
  assert.ok(!JSON.stringify(result.json).includes('PRIVATE_SENTINEL'));
}
function crc(buffer) { // Independent, deliberately non-table CRC32 oracle.
  let value = 0xffffffff;
  for (const byte of buffer) {
    value ^= byte;
    for (let i = 0; i < 8; i++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return (value ^ 0xffffffff) >>> 0;
}
function pngChunks(buffer) {
  const chunks = [];
  for (let offset = 8; offset < buffer.length;) {
    const size = buffer.readUInt32BE(offset);
    chunks.push({ type: buffer.toString('latin1', offset + 4, offset + 8), offset, size,
      buffer: buffer.subarray(offset, offset + size + 12) });
    offset += size + 12;
  }
  return chunks;
}
function changePngHeader(buffer, mutate) {
  const changed = Buffer.from(buffer);
  mutate(changed);
  changed.writeUInt32BE(crc(changed.subarray(12, 29)), 29);
  return changed;
}
function riffChunk(type, payload) {
  const out = Buffer.alloc(8 + payload.length + (payload.length & 1));
  out.write(type, 0, 'latin1'); out.writeUInt32LE(payload.length, 4); payload.copy(out, 8);
  return out;
}
function riff(...chunks) {
  const body = Buffer.concat(chunks), header = Buffer.alloc(12);
  header.write('RIFF'); header.writeUInt32LE(body.length + 4, 4); header.write('WEBP', 8);
  return Buffer.concat([header, body]);
}
function extendedHeader(width, height, flags = 0) {
  const header = Buffer.alloc(10);
  header[0] = flags;
  header.writeUIntLE(width - 1, 4, 3); header.writeUIntLE(height - 1, 7, 3);
  return riffChunk('VP8X', header);
}
const pngBytes = fs.readFileSync(PNG), jpgBytes = fs.readFileSync(JPG);
const webpBytes = fs.readFileSync(WEBP);
// Preserve the real compressed VP8 bitstream; dimensions come from an independent oracle.
assert.equal(webpBytes.toString('latin1', 12, 16), 'VP8 ', 'webp fixture must be simple lossy VP8');
const vp8Size = webpBytes.readUInt32LE(16);
const vp8 = webpBytes.subarray(20, 20 + vp8Size);
const webpWidth = cfg.webpWidth, webpHeight = cfg.webpHeight;

test('real project PNG: complete SHA256, dimensions, stable stdout, local-only provenance', () => {
  const config = fingerprint(PNG);
  const first = invoke(config), second = invoke(config);
  assert.equal(first.status, 0);
  assert.equal(first.stdout, second.stdout);
  const file = first.json.files[0];
  assert.equal(file.filename, path.basename(PNG));
  assert.equal(file.format, 'png');
  assert.equal(file.width, cfg.pngWidth); assert.equal(file.height, cfg.pngHeight);
  assert.equal(file.bytes, pngBytes.length);
  assert.match(file.sha256, /^[0-9a-f]{64}$/);
  assert.equal(file.sha256, digest(pngBytes));
  assert.ok(!Object.hasOwn(file, 'sourceUrl'));
  assert.equal(first.json.validation.pixelDecodePerformed, false);
  assert.equal(first.json.validation.requiresVisualReview, true);
});

test('real project JPEG: dimensions, complete hash and no path disclosure', () => {
  const result = invoke(fingerprint(JPG));
  assert.equal(result.status, 0);
  const file = result.json.files[0];
  assert.equal(file.format, 'jpeg');
  // Config expectations are independently verified, never derived from inspect().
  assert.equal(file.width, cfg.jpegWidth); assert.equal(file.height, cfg.jpegHeight);
  assert.equal(file.bytes, jpgBytes.length); assert.equal(file.sha256, digest(jpgBytes));
});

test('magic wins over misleading extension; compare real PNG copy byte-for-byte', () => {
  const copy = artifact('png-disguised-as.jpeg', pngBytes);
  const result = invoke({ operation: 'compare', original: PNG, download: copy,
    expectedSha256: digest(pngBytes).toUpperCase(), expectedSize: pngBytes.length });
  assert.equal(result.status, 0); assert.equal(result.json.byteIdentical, true);
  assert.equal(result.json.download.format, 'png');
  assert.ok(Object.values(result.json.checks).every(value => value === true));
});

test('different real images produce failure and separate format/dimensions/byte checks', () => {
  const result = invoke({ operation: 'compare', original: PNG, download: JPG });
  expectError(result, 'COMPARISON_MISMATCH');
  assert.equal(result.json.byteIdentical, false);
  assert.equal(result.json.checks.formatMatch, false);
  assert.equal(result.json.checks.dimensionsMatch,
    cfg.pngWidth === cfg.jpegWidth && cfg.pngHeight === cfg.jpegHeight);
  assert.equal(result.json.checks.bytesMatch, pngBytes.length === jpgBytes.length);
  assert.equal(result.json.checks.expectedSha256Match, null);
});

test('same-size binary mismatch still compares actual bytes, not size', () => {
  const first = artifact('original.bin', Buffer.from([1, 2, 3, 4, 5, 6, 7, 8]));
  const second = artifact('download.bin', Buffer.from([1, 2, 3, 4, 5, 6, 7, 9]));
  const result = invoke({ operation: 'compare', original: first, download: second });
  expectError(result, 'COMPARISON_MISMATCH');
  assert.equal(result.json.checks.bytesMatch, true);
  assert.equal(result.json.byteIdentical, false);
});

test('32-hex, non-hex, non-string and wrong-length SHA256 expectations are rejected', async t => {
  for (const [name, hash] of [['truncated', digest(pngBytes).slice(0, 32)], ['nonhex', 'g'.repeat(64)],
    ['number', 123], ['short', 'a'.repeat(63)], ['long', 'b'.repeat(65)]]) {
    await t.test(name, () => {
      expectError(invoke({ operation: 'compare', original: PNG, download: PNG, expectedSha256: hash }), 'INVALID_SHA256');
    });
  }
});

test('valid 64-hex but false expectation cannot pass identical-file comparison', () => {
  const result = invoke({ operation: 'compare', original: PNG, download: PNG, expectedSha256: '0'.repeat(64) });
  expectError(result, 'COMPARISON_MISMATCH');
  assert.equal(result.json.byteIdentical, true);
  assert.equal(result.json.checks.expectedSha256Match, false);
});

test('byte-count and pixel-size expectations pass or fail explicitly', () => {
  const base = { operation: 'compare', original: PNG, download: PNG };
  assert.equal(invoke({ ...base, expectedSize: { width: cfg.pngWidth, height: cfg.pngHeight } }).status, 0);
  expectError(invoke({ ...base, expectedSize: { width: cfg.pngWidth + 1, height: cfg.pngHeight } }), 'COMPARISON_MISMATCH');
  expectError(invoke({ ...base, expectedSize: pngBytes.length + 1 }), 'COMPARISON_MISMATCH');
  for (const expectedSize of [-1, String(cfg.pngWidth), { width: cfg.pngWidth }, { width: 0, height: cfg.pngHeight }]) {
    expectError(invoke({ ...base, expectedSize }), 'INVALID_SIZE');
  }
});

test('missing asset/directory produce redacted nonzero failures', () => {
  expectError(invoke(fingerprint(nextName('PRIVATE_SENTINEL-missing.png'))), 'FILE_NOT_FOUND');
  expectError(invoke(fingerprint(ASSETS)), 'FILE_READ');
});

test('JSON file input and wx output round trip; existing file is never overwritten', () => {
  const config = artifact('input.json', JSON.stringify(fingerprint(PNG)));
  const output = nextName('result.json');
  const first = invoke(null, [`--output=${output}`], config);
  assert.equal(first.status, 0);
  assert.equal(fs.readFileSync(output, 'utf8'), first.stdout);
  const before = fs.readFileSync(output);
  expectError(invoke(fingerprint(JPG), [`--output=${output}`]), 'OUTPUT_EXISTS');
  assert.deepEqual(fs.readFileSync(output), before);
});

test('output directory is not silently created', () => {
  const missingDirectory = nextName('missing-directory');
  expectError(invoke(fingerprint(PNG), [`--output=${path.join(missingDirectory, 'result.json')}`]), 'OUTPUT_WRITE');
  assert.equal(fs.existsSync(missingDirectory), false);
});

test('sensitive query variants rejected without persisting or echoing the URL', async t => {
  const parameters = [
    'token', 'Signature', 'Expires', 'OSSAccessKeyId', 'authorization', 'TOKEN',
    'X-Amz-Signature', 'X-Amz-Credential', 'x-oss-security-token', 'access_token',
    'api_key', '%74oken', '%2574oken', 'sig', 'sessionId', 'sign', 'expire', 'jwt', 'auth_key'
  ];
  for (const parameter of parameters) {
    await t.test(parameter, () => {
      const output = nextName('refused.json');
      const result = invoke(fingerprint(PNG, { sourceUrl: `https://example.com/box.png?${parameter}=PRIVATE_SENTINEL` }),
        [`--output=${output}`]);
      expectError(result, 'SENSITIVE_URL');
      assert.ok(!result.stdout.includes('example.com'));
      assert.equal(fs.existsSync(output), false);
    });
  }
});

test('sourcePage, userinfo, fragments and nested credential parameters also refuse persistence', () => {
  const cases = [
    { sourcePage: 'https://example.com/rules?Authorization=PRIVATE_SENTINEL' },
    { sourceUrl: 'https://user:PRIVATE_SENTINEL@example.com/box.png' },
    { sourceUrl: 'https://example.com/box.png#access_token=PRIVATE_SENTINEL' },
    { sourceUrl: 'https://example.com/box.png?v=1;Signature=PRIVATE_SENTINEL' },
    { sourceUrl: 'https://example.com/box.png?next=https%3A%2F%2Fexample.com%2Fa%3Ftoken%3DPRIVATE_SENTINEL' }
  ];
  for (const extra of cases) expectError(invoke(fingerprint(PNG, extra)), 'SENSITIVE_URL');
});

test('public version URLs and provenance remain byte-for-byte unchanged and ordered', () => {
  const sourceUrl = 'https://example.com/box.png?v=1700000000&width=1400';
  const sourcePage = 'https://example.com/games/box?edition=original#rules';
  const config = { operation: 'fingerprint', files: [
    { path: JPG, role: 'second-art', sourcePage, sourceUrl },
    { path: PNG, role: 'first-art', sourceUrl: 'http://example.com/image?v=2' }
  ] };
  const output = nextName('public-provenance.json');
  const result = invoke(config, [`--output=${output}`]);
  assert.equal(result.status, 0);
  assert.equal(result.json.files[0].sourceUrl, sourceUrl);
  assert.equal(result.json.files[0].sourcePage, sourcePage);
  assert.deepEqual(result.json.files.map(file => file.role), ['second-art', 'first-art']);
  assert.deepEqual(JSON.parse(fs.readFileSync(output, 'utf8')), result.json);
});

test('invalid or noncanonical URL is rejected rather than fixed or guessed', () => {
  for (const sourceUrl of ['not-a-url', '//example.com/box.png', 'ftp://example.com/box.png',
    'https://EXAMPLE.com/box.png', 'https://example.com', 'https://example.com/a/../box.png',
    'https://example.com/box.png?bad=%zz', ' https://example.com/box.png',
    'https://example.com/box.png?x=%0a']) {
    expectError(invoke(fingerprint(PNG, { sourceUrl })), 'INVALID_URL');
  }
});

test('compare descriptors preserve public sources and default roles', () => {
  const url = 'https://example.com/box.png?v=7';
  const result = invoke({ operation: 'compare', original: { path: PNG, sourceUrl: url },
    download: { path: PNG, role: 'downloaded', sourcePage: 'https://example.com/box' } });
  assert.equal(result.status, 0);
  assert.equal(result.json.original.role, 'original');
  assert.equal(result.json.original.sourceUrl, url);
  assert.equal(result.json.download.role, 'downloaded');
});

test('PNG magic-only fake, missing IHDR, missing IEND and missing IDAT are rejected', async t => {
  const chunks = pngChunks(pngBytes), signature = pngBytes.subarray(0, 8);
  const cases = [
    ['eight-bytes', signature],
    ['no-IHDR', Buffer.concat([signature, ...chunks.filter(c => c.type !== 'IHDR').map(c => c.buffer)])],
    ['no-IEND', Buffer.concat([signature, ...chunks.filter(c => c.type !== 'IEND').map(c => c.buffer)])],
    ['no-IDAT', Buffer.concat([signature, ...chunks.filter(c => c.type !== 'IDAT').map(c => c.buffer)])]
  ];
  for (const [name, bytes] of cases) await t.test(name, () => {
    expectError(invoke(fingerprint(artifact(`${name}.png`, bytes))), 'INVALID_IMAGE');
  });
});

test('PNG invalid CRC, oversized chunk, zero dimension, truncated CRC and trailing bytes rejected', async t => {
  const invalidCrc = Buffer.from(pngBytes); invalidCrc[29] ^= 1;
  const hugeChunk = Buffer.from(pngBytes); hugeChunk.writeUInt32BE(0x7fffffff, 8);
  const cases = [
    ['crc', invalidCrc, 'INVALID_PNG_CRC'],
    ['chunk-bounds', hugeChunk, 'INVALID_IMAGE'],
    ['zero-width', changePngHeader(pngBytes, b => b.writeUInt32BE(0, 16)), 'INVALID_IMAGE'],
    ['truncated-crc', pngBytes.subarray(0, pngBytes.length - 1), 'INVALID_IMAGE'],
    ['trailing', Buffer.concat([pngBytes, Buffer.from([0])]), 'INVALID_IMAGE']
  ];
  for (const [name, bytes, code] of cases) await t.test(name, () => {
    expectError(invoke(fingerprint(artifact(`${name}.png`, bytes))), code);
  });
});

test('JPEG missing EOI, truncated segment, bad segment length and magic-only fake rejected', async t => {
  assert.equal(jpgBytes.readUInt16BE(jpgBytes.length - 2), 0xffd9);
  const cases = [
    ['missing-EOI', jpgBytes.subarray(0, jpgBytes.length - 2)],
    ['truncated-segment', Buffer.from('ffd8ffe000100102', 'hex')],
    ['invalid-length', Buffer.from('ffd8ffe00001ffd9', 'hex')],
    ['eight-bytes', Buffer.from('ffd800000000ffd9', 'hex')],
    ['only-markers', Buffer.from('ffd8ffd9', 'hex')]
  ];
  for (const [name, bytes] of cases) await t.test(name, () => {
    expectError(invoke(fingerprint(artifact(`${name}.jpg`, bytes))), 'INVALID_IMAGE');
  });
});

test('EOI-looking bytes inside a JPEG APP segment cannot mask a missing real EOI', () => {
  const appWithEoi = Buffer.from('ffe10006ffd90102', 'hex');
  const malformed = Buffer.concat([jpgBytes.subarray(0, 2), appWithEoi, jpgBytes.subarray(2, jpgBytes.length - 2)]);
  expectError(invoke(fingerprint(artifact('embedded-fake-EOI.jpg', malformed))), 'INVALID_IMAGE');
});

test('real project lossy VP8 and extended VP8X+ALPH are supported', () => {
  for (const [file, width, height] of [
    [WEBP, cfg.webpWidth, cfg.webpHeight], [WEBPX, cfg.webpxWidth, cfg.webpxHeight]
  ]) {
    const result = invoke(fingerprint(file));
    assert.equal(result.status, 0);
    assert.equal(result.json.files[0].format, 'webp');
    assert.equal(result.json.files[0].width, width);
    assert.equal(result.json.files[0].height, height);
    assert.equal(result.json.files[0].sha256, digest(fs.readFileSync(file)));
  }
});

test('VP8L lossless dimensions and VP8X canvas parsing (container checks only)', () => {
  // Header-level lossless fixture, explicitly not proof of a decodable image.
  const payload = Buffer.alloc(7); payload[0] = 0x2f;
  payload.writeUInt32LE((2 - 1) | ((3 - 1) << 14), 1);
  const lossless = artifact('lossless-header.webp', riff(riffChunk('VP8L', payload)));
  const extended = artifact('extended.webp', riff(extendedHeader(webpWidth, webpHeight), riffChunk('VP8 ', vp8)));
  const result = invoke(fingerprint(lossless));
  assert.equal(result.status, 0);
  assert.equal(result.json.files[0].width, 2); assert.equal(result.json.files[0].height, 3);
  assert.equal(result.json.validation.pixelDecodePerformed, false);
  assert.equal(result.json.validation.requiresVisualReview, true);
  assert.equal(invoke(fingerprint(extended)).status, 0);
});

test('animated VP8X validates nested frame dimensions and canvas bounds', () => {
  const frame = Buffer.alloc(16);
  frame.writeUIntLE(webpWidth - 1, 6, 3); frame.writeUIntLE(webpHeight - 1, 9, 3);
  frame.writeUIntLE(100, 12, 3);
  const container = frameHeader => riff(extendedHeader(webpWidth, webpHeight, 2),
    riffChunk('ANIM', Buffer.alloc(6)), riffChunk('ANMF', Buffer.concat([frameHeader, riffChunk('VP8 ', vp8)])));
  assert.equal(invoke(fingerprint(artifact('animation.webp', container(frame)))).status, 0);
  const outside = Buffer.from(frame); outside.writeUIntLE(1, 0, 3);
  expectError(invoke(fingerprint(artifact('animation-outside.webp', container(outside)))), 'INVALID_IMAGE');
});

test('WebP RIFF/chunk bounds, padding, canvas/header-only and payload version failures', async t => {
  const wrongRiff = Buffer.from(webpBytes); wrongRiff.writeUInt32LE(webpBytes.length, 4);
  const wrongChunk = Buffer.from(webpBytes); wrongChunk.writeUInt32LE(0xffffffff, 16);
  const lossless = Buffer.alloc(7); lossless[0] = 0x2f; lossless.writeUInt32LE(0xe0000000, 1);
  const oddChunk = riffChunk('JUNK', Buffer.from([1])); oddChunk[oddChunk.length - 1] = 1;
  const cases = [
    ['fake-eight', Buffer.from('RIFFxxxx')],
    ['riff-length', wrongRiff], ['chunk-length', wrongChunk],
    ['header-only', riff(extendedHeader(1, 1))],
    ['canvas-mismatch', riff(extendedHeader(webpWidth + 1, webpHeight), riffChunk('VP8 ', vp8))],
    ['padding', riff(riffChunk('VP8 ', vp8), oddChunk)],
    ['vp8l-version', riff(riffChunk('VP8L', lossless))],
    ['truncated-vp8l', riff(riffChunk('VP8L', Buffer.from([0x2f, 0, 0])))],
    ['truncated-vp8', riff(riffChunk('VP8 ', Buffer.alloc(8)))]
  ];
  for (const [name, bytes] of cases) await t.test(name, () => {
    expectError(invoke(fingerprint(artifact(`${name}.webp`, bytes))), 'INVALID_IMAGE');
  });
});

test('PDF and unknown binary are hashed without inventing dimensions or decoding claims', () => {
  const pdf = artifact('pdf-disguised.png', Buffer.from('%PDF-1.7\nopaque test bytes\n%%EOF\n'));
  const binary = artifact('not-really.jpeg', Buffer.from('opaque binary test'));
  const result = invoke({ operation: 'fingerprint', files: [
    { path: pdf, role: 'rules' }, { path: binary, role: 'unknown' }
  ] });
  assert.equal(result.status, 0);
  assert.deepEqual(result.json.files.map(file => file.format), ['pdf', 'binary']);
  for (const file of result.json.files) {
    assert.equal(file.width, null); assert.equal(file.height, null);
    assert.match(file.sha256, /^[0-9a-f]{64}$/);
  }
  assert.equal(result.json.validation.pdfContentValidated, false);
});

test('bad JSON, bad operation, unknown config fields and CLI arguments fail safely', () => {
  expectError(invoke('{"PRIVATE_SENTINEL":'), 'INVALID_CONFIG');
  for (const config of [[], null, { operation: 'fetch' }, { operation: 'fingerprint', files: [] },
    { ...fingerprint(PNG), authorization: 'PRIVATE_SENTINEL' }]) {
    expectError(invoke(JSON.stringify(config)), 'INVALID_CONFIG');
  }
  expectError(invoke(fingerprint(PNG), ['--unknown=PRIVATE_SENTINEL']), 'INVALID_ARGS');
  expectError(invoke(fingerprint(PNG), ['--input=-']), 'INVALID_ARGS');
  expectError(invoke(fingerprint(PNG), ['--output=-']), 'INVALID_ARGS');
  expectError(invoke(null, [], nextName('missing-config.json')), 'CONFIG_READ');
});

test('relative asset paths are caller-relative, while output exposes only basenames', () => {
  const relative = path.relative(PROJECT, PNG);
  const result = invoke(fingerprint(relative));
  assert.equal(result.status, 0);
  assert.equal(result.json.files[0].filename, path.basename(PNG));
});

test('every truncated recognized image prefix fails, never leaks a native bounds exception', () => {
  for (const bytes of [pngBytes, jpgBytes, webpBytes]) {
    const firstRecognized = bytes === pngBytes ? 4 : bytes === jpgBytes ? 2 : 4;
    for (let length = firstRecognized; length < Math.min(bytes.length, 256); length++) {
      assert.throws(() => inspect(bytes.subarray(0, length)), error =>
        ['INVALID_IMAGE', 'INVALID_PNG_CRC'].includes(error.code));
    }
  }
});
