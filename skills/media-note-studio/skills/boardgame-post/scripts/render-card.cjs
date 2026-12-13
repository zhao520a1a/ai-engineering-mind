#!/usr/bin/env node
'use strict';
/**
 * Adapted from skill-workflow-optimizer/templates/node-transformer-template.js:
 * parseArgs -> parseInput -> TRANSFORM -> one JSON summary on stdout.
 * Usage: node render-card.cjs --input /absolute/config.json
 *        node render-card.cjs --input=- < /absolute/config.json
 * Input JSON: {html, selector, outputDir, stem, playwrightModule,
 *   designWidth:900, designHeight:1200, outputWidth:1800, outputHeight:2400,
 *   channel OR executablePath, viewports:[{name,width,height}]}
 * All filesystem paths must be absolute. playwrightModule must be an existing
 * absolute module path, or explicitly "playwright" / "playwright-core".
 * Exactly one browser channel/executablePath is required; nothing is installed.
 * Defaults: selector=#teachingCard, stem=card; preview viewports desktop 1100x1440,
 * 390x844, 320x740. [] disables previews. Export always uses ?export=1.
 * Output: {success,status,phase,report:{status,path},errorCount,errorCodes,
 *   screenshots:[absolute paths],humanReviewRequired:true}. Exit 0 only on pass.
 * Detailed JSON and PNGs are exclusive writes. An existing nonempty outputDir
 * is never reused. Its parent must exist; .render.lock intentionally remains.
 * Only the supplied HTML is served, GET/HEAD, on 127.0.0.1. No external/local
 * dependencies are fetched: inline/data/blob assets only; no service workers.
 * DOM checks are bounded heuristics, NOT visual approval. Read every screenshot.
 * Export view report carries minText: smallest-font text rects in export pixels,
 * the deterministic crop boxes for 1:1 small-text clarity checks.
 */
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');

function fault(code, message) { return Object.assign(new Error(message), { code }); }
function clean(value) {
  return String(value).replace(/https?:\/\/[^\s"'<>]+/gi, raw => {
    try { const u = new URL(raw); return `${u.origin}${u.pathname}[query/fragment omitted]`; }
    catch { return '[URL omitted]'; }
  }).replace(/\b(?:token|signature|authorization|credential|secret|password|apikey|ossaccesskeyid)\s*[:=]\s*[^\s,;]+/gi, '[credential omitted]')
    .replace(/data:[^\s"')]+/gi, '[data URL omitted]')
    .replace(/[A-Za-z0-9+/=]{160,}/g, '[encoded content omitted]')
    .replace(/<[^>]{0,200}>/g, '[markup omitted]').slice(0, 500);
}
function parseArgs(argv = process.argv.slice(2)) {
  if (argv.length === 1 && argv[0].startsWith('--input=')) return { input: argv[0].slice(8) };
  if (argv.length === 2 && argv[0] === '--input') return { input: argv[1] };
  throw fault('ARGUMENTS', 'Use --input /absolute/config.json or --input=-');
}
function absolute(value, key) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || value.includes('\0'))
    throw fault('CONFIG_PATH', `${key} must be an absolute path`);
  return path.resolve(value);
}
function parseInput(input) {
  if (!input) throw fault('ARGUMENTS', '--input is required');
  const content = fs.readFileSync(input === '-' ? 0 : absolute(input, 'input'), 'utf8');
  if (Buffer.byteLength(content) > 1024 * 1024) throw fault('CONFIG_SIZE', 'Config exceeds 1 MiB');
  let data;
  try { data = JSON.parse(content); } catch { throw fault('CONFIG_JSON', 'Invalid input JSON'); }
  if (!data || Array.isArray(data) || typeof data !== 'object') throw fault('CONFIG_JSON', 'Expected an object');
  return data;
}
function safeName(value, key) {
  if (typeof value !== 'string' || !/^[\p{L}\p{N}_-]{1,80}$/u.test(value))
    throw fault('CONFIG_NAME', `${key} must contain 1-80 letters, digits, underscores or hyphens`);
  return value;
}
function dimension(value, key) {
  if (!Number.isSafeInteger(value) || value < 1 || value > 8192)
    throw fault('CONFIG_SIZE', `${key} must be an integer in 1..8192`);
  return value;
}
function absent(file) {
  try { fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  throw fault('OUTPUT_EXISTS', `Refusing existing output: ${file}`);
}
function prepareOutput(raw) {
  const dir = absolute(raw.outputDir, 'outputDir');
  const parent = path.dirname(dir);
  if (!fs.statSync(parent).isDirectory() || fs.realpathSync(parent) !== parent)
    throw fault('OUTPUT_PATH', 'Output parent must be an existing, non-symlink directory');
  try { fs.mkdirSync(dir); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir) !== dir)
    throw fault('OUTPUT_PATH', 'Output directory must not be a symlink');
  if (fs.readdirSync(dir).length) throw fault('OUTPUT_EXISTS', 'Output directory is not empty; use a new directory');
  fs.writeFileSync(path.join(dir, '.render.lock'), `${process.pid}\n`, { flag: 'wx' });
  if (fs.readdirSync(dir).some(n => n !== '.render.lock'))
    throw fault('OUTPUT_EXISTS', 'Output directory changed while reserving it');
  return dir;
}
function validate(raw, outputDir) {
  const allowed = new Set(['html', 'selector', 'outputDir', 'stem', 'designWidth', 'designHeight',
    'outputWidth', 'outputHeight', 'playwrightModule', 'channel', 'executablePath', 'viewports']);
  for (const k of Object.keys(raw)) if (!allowed.has(k)) throw fault('CONFIG_FIELD', `Unknown field: ${k}`);
  const c = { ...raw, outputDir, selector: raw.selector ?? '#teachingCard', stem: safeName(raw.stem ?? 'card', 'stem') };
  c.html = absolute(raw.html, 'html');
  if (!fs.statSync(c.html).isFile()) throw fault('HTML_PATH', 'html must be a file');
  if (typeof c.selector !== 'string' || !c.selector.trim() || c.selector.length > 500)
    throw fault('CONFIG_SELECTOR', 'selector must be a nonempty CSS selector');
  for (const [k, d] of Object.entries({ designWidth: 900, designHeight: 1200, outputWidth: 1800, outputHeight: 2400 }))
    c[k] = dimension(raw[k] ?? d, k);
  if (c.designWidth * c.outputHeight !== c.designHeight * c.outputWidth)
    throw fault('ASPECT_RATIO', 'Design/output aspect ratios must match; stretching is forbidden');
  // 非整数 deviceScaleFactor 会栅格出灰晕更宽的小字（如 1200/900=1.333），HTML 端看不出，PNG 放大即发虚
  const scale = c.outputWidth / c.designWidth;
  if (!Number.isInteger(scale) || scale < 2 || c.outputHeight / c.designHeight !== scale)
    throw fault('EXPORT_SCALE', 'Export size must be an integer multiple >=2 of the design size (900x1200 -> 1800x2400); fractional raster scales blur small text');
  if (typeof c.playwrightModule !== 'string' || !c.playwrightModule ||
      (!path.isAbsolute(c.playwrightModule) && !['playwright', 'playwright-core'].includes(c.playwrightModule)))
    throw fault('PLAYWRIGHT_MODULE', 'Provide an existing absolute Playwright module path or its explicit package name');
  if (Boolean(c.channel) === Boolean(c.executablePath))
    throw fault('BROWSER_CONFIG', 'Provide exactly one of channel or executablePath');
  if (c.channel && (typeof c.channel !== 'string' || !/^[a-z][a-z0-9-]{0,40}$/.test(c.channel)))
    throw fault('BROWSER_CONFIG', 'Invalid browser channel');
  if (c.executablePath) {
    c.executablePath = absolute(c.executablePath, 'executablePath');
    if (!fs.statSync(c.executablePath).isFile()) throw fault('BROWSER_PATH', 'Browser executable must be a file');
    fs.accessSync(c.executablePath, fs.constants.X_OK);
  }
  const views = raw.viewports ?? [{ name: 'desktop', width: 1100, height: 1440 },
    { name: '390', width: 390, height: 844 }, { name: '320', width: 320, height: 740 }];
  if (!Array.isArray(views) || views.length > 10) throw fault('CONFIG_VIEWPORT', 'viewports must be an array of up to 10 entries');
  const names = new Set(['export']);
  c.viewports = views.map(v => {
    if (!v || typeof v !== 'object' || Object.keys(v).some(k => !['name', 'width', 'height'].includes(k)))
      throw fault('CONFIG_VIEWPORT', 'Each viewport requires only name, width and height');
    const name = safeName(v.name, 'viewport.name');
    if (names.has(name)) throw fault('CONFIG_VIEWPORT', 'Viewport names must be unique and not export');
    names.add(name);
    return { name, width: dimension(v.width, 'viewport.width'), height: dimension(v.height, 'viewport.height') };
  });
  return c;
}

// Runs in the page without application interactions or stylesheet/font changes.
async function inspectDOM({ selector, exporting, designWidth, designHeight }) {
  const errors = [], limits = { elements: 4000, textNodes: 2500, rectangles: 6000, samples: 40000 };
  let errorCount = 0, nodes = 0, rectangles = 0, samples = 0;
  const add = (code, detail) => { errorCount++; if (errors.length < 120) errors.push({ code, ...detail }); };
  const label = e => `${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).slice(0, 3).join('.') : ''}`.slice(0, 120);
  const box = r => Object.fromEntries(['left', 'top', 'right', 'bottom', 'width', 'height'].map(k => [k, Math.round(r[k] * 100) / 100]));
  const visible = e => {
    for (let p = e; p; p = p.parentElement) {
      const s = getComputedStyle(p);
      if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const matches = document.querySelectorAll(selector);
  if (matches.length !== 1) return { errors: [{ code: 'CARD_SELECTOR', count: matches.length }], errorCount: 1 };
  const card = matches[0];
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  const cr = card.getBoundingClientRect(), scale = cr.width / designWidth, tolerance = Math.max(0.65, scale);
  const outside = (r, b, t = tolerance) => r.left < b.left - t || r.right > b.right + t || r.top < b.top - t || r.bottom > b.bottom + t;
  if (!visible(card) || cr.width <= 0 || cr.height <= 0) add('CARD_HIDDEN', { element: label(card) });
  if (exporting && (Math.abs(cr.width - designWidth) > 0.05 || Math.abs(cr.height - designHeight) > 0.05 ||
      card.offsetWidth !== designWidth || card.offsetHeight !== designHeight))
    add('EXPORT_SIZE', { expected: [designWidth, designHeight], actual: box(cr), layout: [card.offsetWidth, card.offsetHeight] });
  if (Math.abs(cr.height - designHeight * scale) > tolerance) add('CARD_RATIO', { actual: box(cr) });
  const horizontalOverflow = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth;
  if (horizontalOverflow > 1 || cr.left < -tolerance || cr.right > innerWidth + tolerance)
    add('PAGE_OVERFLOW', { horizontalOverflow, card: box(cr) });
  if (exporting && (cr.top < -tolerance || cr.bottom > innerHeight + tolerance || document.documentElement.scrollHeight > innerHeight + 1))
    add('PAGE_OVERFLOW', { verticalOverflow: document.documentElement.scrollHeight - innerHeight });
  const elements = [card, ...card.querySelectorAll('*')];
  if (elements.length > limits.elements) add('DOM_LIMIT', { kind: 'elements', count: elements.length });
  for (const e of elements.slice(0, limits.elements)) {
    if (!visible(e) || ['SCRIPT', 'STYLE', 'BR'].includes(e.tagName)) continue;
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (r.width > 0 && r.height > 0 && outside(r, cr)) add('ELEMENT_OUTSIDE', { element: label(e), rect: box(r) });
    // Font ascent/leading can increase scrollHeight by a few pixels without a
    // layout box overflowing. For unclipped containers, confirm vertical box
    // overflow; text clipping and card-boundary checks remain strict below.
    const structural = /^(MAIN|DIV|SECTION|HEADER|FOOTER|ARTICLE|ASIDE|UL|OL|FIGURE)$/.test(e.tagName);
    const clipped = [s.overflowX, s.overflowY].some(v => v !== 'visible');
    const childOutsideY = structural && [...e.children].some(child => {
      if (!visible(child)) return false;
      const childRect = child.getBoundingClientRect();
      return childRect.height > 0 && (childRect.top < r.top - tolerance || childRect.bottom > r.bottom + tolerance);
    });
    if ((structural || clipped) && e.clientWidth > 0 && e.clientHeight > 0 &&
        (e.scrollWidth > e.clientWidth + 1 || ((clipped || childOutsideY) && e.scrollHeight > e.clientHeight + 1)))
      add('INTERNAL_OVERFLOW', { element: label(e), x: e.scrollWidth - e.clientWidth, y: e.scrollHeight - e.clientHeight });
  }
  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  let node;
  const sizeCandidates = [];
  scan: while ((node = walker.nextNode())) {
    if (!node.textContent.trim() || !node.parentElement || node.parentElement.closest('script,style,noscript,svg,template') || !visible(node.parentElement)) continue;
    if (++nodes > limits.textNodes) { add('DOM_LIMIT', { kind: 'textNodes' }); break; }
    const owner = node.parentElement, range = document.createRange();
    const ownerSize = parseFloat(getComputedStyle(owner).fontSize);
    range.selectNodeContents(node);
    const initialScrollY = scrollY, initialScrollX = scrollX;
    for (const rect of range.getClientRects()) {
      if (++rectangles > limits.rectangles) { add('DOM_LIMIT', { kind: 'rectangles' }); break scan; }
      if (rect.width <= 0 || rect.height <= 0) continue;
      const docRect = { left: rect.left + initialScrollX, right: rect.right + initialScrollX,
        top: rect.top + initialScrollY, bottom: rect.bottom + initialScrollY, width: rect.width, height: rect.height };
      const info = { element: label(owner), text: node.textContent.trim().slice(0, 70), rect: box(docRect) };
      sizeCandidates.push({ fontSize: ownerSize, element: info.element, text: info.text, rect: docRect });
      if (outside(docRect, cr)) add('TEXT_OUTSIDE', info);
      // Check clipping ancestors; compare text rectangles, not merely element boxes.
      for (let p = owner; p && card.contains(p); p = p.parentElement) {
        const s = getComputedStyle(p), pr = p.getBoundingClientRect();
        const b = { left: pr.left + scrollX, right: pr.right + scrollX, top: pr.top + scrollY, bottom: pr.bottom + scrollY };
        const clipsX = /^(hidden|clip|scroll|auto)$/.test(s.overflowX), clipsY = /^(hidden|clip|scroll|auto)$/.test(s.overflowY);
        if ((clipsX && (docRect.left < b.left - tolerance || docRect.right > b.right + tolerance)) ||
            (clipsY && (docRect.top < b.top - tolerance || docRect.bottom > b.bottom + tolerance))) {
          add('TEXT_CLIPPED', { ...info, ancestor: label(p) }); break;
        }
      }
      if (docRect.top < scrollY || docRect.bottom > scrollY + innerHeight)
        window.scrollTo({ top: Math.max(0, docRect.top - innerHeight / 3), left: 0, behavior: 'instant' });
      const columns = Math.max(1, Math.min(9, Math.ceil(docRect.width / Math.max(6, 18 * scale))));
      let obstruction = null;
      for (let x = 0; x < columns; x++) for (const fy of [0.35, 0.5, 0.65]) {
        if (++samples > limits.samples) { add('DOM_LIMIT', { kind: 'samples' }); break scan; }
        const px = docRect.left + docRect.width * (x + 0.5) / columns - scrollX;
        const py = docRect.top + docRect.height * fy - scrollY;
        if (px < 0 || px >= innerWidth || py < 0 || py >= innerHeight) { obstruction = { hit: 'outside viewport' }; continue; }
        const hit = document.elementFromPoint(px, py);
        // A child covering its parent's direct text is still an obstruction.
        // Do not accept arbitrary descendants merely because they share a box.
        const accepts = hit && (hit === owner ||
          (getComputedStyle(owner).pointerEvents === 'none' && hit.contains(owner)));
        if (!accepts) obstruction = { hit: hit ? label(hit) : null, point: [Math.round(px), Math.round(py + scrollY)] };
      }
      if (obstruction) add('TEXT_OCCLUDED', { ...info, ...obstruction });
    }
  }
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  const minSize = sizeCandidates.length ? Math.min(...sizeCandidates.map(c => c.fontSize)) : null;
  const minText = minSize == null ? null : { fontSize: minSize, rects: sizeCandidates.filter(c => c.fontSize === minSize).slice(0, 8)
    .map(c => ({ element: c.element, text: c.text, rect: box({ left: c.rect.left - cr.left, top: c.rect.top - cr.top,
      right: c.rect.right - cr.left, bottom: c.rect.bottom - cr.top, width: c.rect.width, height: c.rect.height }) })) };
  return { card: box(cr), horizontalOverflow, errors, errorCount, minText,
    sampled: { elements: Math.min(elements.length, limits.elements), textNodes: nodes, rectangles, points: samples }, limits };
}

async function TRANSFORM(c, report, add) {
  let pw;
  try { pw = require(c.playwrightModule); } catch (e) { throw fault('PLAYWRIGHT_MODULE', `Cannot require configured Playwright: ${clean(e.message)}`); }
  if (typeof pw.chromium?.launch !== 'function') throw fault('PLAYWRIGHT_MODULE', 'Configured module has no chromium.launch');
  const html = fs.readFileSync(c.html);
  report.input = { html: c.html, sha256: crypto.createHash('sha256').update(html).digest('hex'), bytes: html.length };
  report.config = c;
  const csp = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src 'none'; worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const server = http.createServer((req, res) => {
    if (!['GET', 'HEAD'].includes(req.method) || !['/card.html', '/card.html?export=1'].includes(req.url)) {
      res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end(); return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
      'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
    res.end(req.method === 'HEAD' ? undefined : html);
  });
  let browser;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    report.server = { host: '127.0.0.1', port: server.address().port, policy: 'single HTML, read-only, embedded assets only' };
    report.phase = 'browser';
    browser = await pw.chromium.launch({ headless: true, timeout: 20000,
      ...(c.executablePath ? { executablePath: c.executablePath } : { channel: c.channel }) });
    for (const v of [{ name: 'export', width: c.designWidth, height: c.designHeight }, ...c.viewports]) {
      report.phase = `render:${v.name}`;
      const exporting = v.name === 'export', screenshotPath = path.join(c.outputDir, `${c.stem}-${v.name}.png`);
      absent(screenshotPath); // BEFORE opening a page or calling screenshot.
      const entry = { name: v.name, viewport: { width: v.width, height: v.height }, errors: [], errorCount: 0 };
      report.views.push(entry);
      const issue = (code, message, detail = {}) => {
        const e = { code, message: clean(message), ...detail };
        entry.errorCount++;
        if (entry.errors.length < 120) entry.errors.push(e);
        add(code, message, { view: v.name });
      };
      let context;
      try {
        context = await browser.newContext({ viewport: entry.viewport, deviceScaleFactor: exporting ? c.outputWidth / c.designWidth : 1,
          serviceWorkers: 'block', acceptDownloads: false });
        context.setDefaultTimeout(15000);
        const target = `${origin}/card.html${exporting ? '?export=1' : ''}`;
        await context.route('**/*', async route => {
          const r = route.request();
          if (r.url() === target && r.isNavigationRequest() && r.resourceType() === 'document' &&
              !r.frame().parentFrame() && r.method() === 'GET') return route.continue();
          issue('RESOURCE_BLOCKED', `Blocked non-embedded resource: ${r.url()}`);
          await route.abort('blockedbyclient');
        });
        if (typeof context.routeWebSocket === 'function') await context.routeWebSocket(/.*/, socket => {
          issue('RESOURCE_BLOCKED', `Blocked WebSocket: ${socket.url()}`); socket.close();
        });
        await context.exposeBinding('__renderPolicyViolation', (_, data) => issue('RESOURCE_BLOCKED', `${data.directive}: ${data.uri}`));
        await context.addInitScript(() => {
          document.addEventListener('securitypolicyviolation', e => {
            window.__renderPolicyViolation({ directive: e.violatedDirective, uri: e.blockedURI });
          });
        });
        const page = await context.newPage();
        context.on('page', p => { issue('UNEXPECTED_PAGE', 'Unexpected popup; no business interaction is permitted'); void p.close(); });
        page.on('console', m => { if (m.type() === 'error') issue('CONSOLE_ERROR', m.text()); });
        page.on('pageerror', e => issue('PAGE_ERROR', e.message));
        page.on('requestfailed', r => issue('LOAD_FAILED', `${r.url()}: ${r.failure()?.errorText}`));
        page.on('response', r => { if (r.status() >= 400) issue('LOAD_FAILED', `${r.status()} ${r.url()}`); });
        page.on('crash', () => issue('PAGE_CRASH', 'Page crashed'));
        page.on('dialog', d => { issue('PAGE_DIALOG', 'Page opened a dialog'); void d.dismiss(); });
        try { await page.goto(target, { waitUntil: 'load', timeout: 15000 }); }
        catch (e) { issue('LOAD_FAILED', e.message); }
        const resources = await page.evaluate(async () => {
          const timeout = new Promise(resolve => setTimeout(() => resolve({ timedOut: true }), 10000));
          return Promise.race([timeout, (async () => {
            await document.fonts.ready;
            const images = await Promise.all([...document.images].map(async (im, index) => {
              try { await im.decode(); return im.naturalWidth > 0 && im.naturalHeight > 0 ? null : { index, error: 'zero natural size' }; }
              catch { return { index, error: 'image decode failed' }; }
            }));
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            return { images: document.images.length, brokenImages: images.filter(Boolean),
              fonts: [...document.fonts].map(f => ({ family: f.family, status: f.status })) };
          })()]);
        });
        entry.resources = resources;
        if (resources.timedOut) issue('RESOURCE_TIMEOUT', 'Fonts/images did not settle in 10 seconds');
        for (const img of resources.brokenImages ?? []) issue('BROKEN_IMAGE', `Image ${img.index}: ${img.error}`);
        for (const f of resources.fonts ?? []) if (f.status === 'error') issue('BROKEN_FONT', f.family);
        entry.dom = await page.evaluate(inspectDOM, { selector: c.selector, exporting, designWidth: c.designWidth, designHeight: c.designHeight });
        for (const error of entry.dom.errors) issue(error.code, JSON.stringify(error));
        if (entry.dom.errorCount > entry.dom.errors.length) issue('DOM_ERRORS_TRUNCATED', `${entry.dom.errorCount} DOM errors; details bounded`);
        if (exporting && entry.dom.minText) {
          const k = c.outputWidth / c.designWidth;
          entry.minText = { fontSize: entry.dom.minText.fontSize, space: 'export-px', rects: entry.dom.minText.rects.map(r => ({
            element: r.element, text: r.text, rect: Object.fromEntries(Object.entries(r.rect).map(([key, v]) => [key, Math.round(v * k)])) })) };
        }
        try {
          absent(screenshotPath);
          // Playwright receives NO path: it cannot overwrite anything. Persist its buffer exclusively.
          const png = exporting ? await page.locator(c.selector).screenshot({ type: 'png', timeout: 15000 }) :
            await page.screenshot({ type: 'png', fullPage: true, timeout: 15000 });
          if (png.length < 24 || !png.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
            throw fault('SCREENSHOT_FORMAT', 'Expected PNG screenshot');
          entry.pixels = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
          fs.writeFileSync(screenshotPath, png, { flag: 'wx' });
          entry.screenshot = screenshotPath;
          if (exporting && (entry.pixels.width !== c.outputWidth || entry.pixels.height !== c.outputHeight))
            issue('OUTPUT_SIZE', `Expected ${c.outputWidth}x${c.outputHeight}, got ${entry.pixels.width}x${entry.pixels.height}`);
        } catch (e) { issue(e.code || 'SCREENSHOT_FAILED', e.message); }
      } catch (e) { issue(e.code || 'RENDER_FAILED', e.message); }
      finally {
        if (context) try { await context.close(); } catch (e) { issue('CLOSE_FAILED', e.message); }
        entry.status = entry.errorCount ? 'failed' : 'passed';
      }
    }
  } finally {
    if (browser) try { await browser.close(); } catch (e) { add('CLOSE_FAILED', e.message); }
    if (server.listening) await new Promise(resolve => { server.close(resolve); server.closeAllConnections?.(); });
  }
}
async function main() {
  const start = Date.now(), report = { schemaVersion: 1, status: 'failed', phase: 'input', errors: [], errorCount: 0,
    views: [], humanReviewRequired: true, limitations: 'Bounded DOM/elementFromPoint checks are not pixel-level or human visual approval.' };
  const codes = new Set();
  const add = (code, message, detail = {}) => {
    report.errorCount++; codes.add(code);
    if (report.errors.length < 200) report.errors.push({ code, message: clean(message), ...detail });
  };
  let reportPath = null, outputDir;
  try {
    const raw = parseInput(parseArgs().input);
    report.phase = 'preflight';
    outputDir = prepareOutput(raw);
    reportPath = path.join(outputDir, 'render-report.json');
    absent(reportPath);
    const config = validate(raw, outputDir);
    for (const name of ['export', ...config.viewports.map(v => v.name)]) absent(path.join(outputDir, `${config.stem}-${name}.png`));
    await TRANSFORM(config, report, add);
  } catch (e) { add(e.code || 'RENDER_FAILED', e.message); }
  report.status = report.errorCount ? 'failed' : 'passed';
  report.durationMs = Date.now() - start;
  report.finishedAt = new Date().toISOString();
  if (reportPath) {
    try { fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' }); }
    catch (e) { add('REPORT_WRITE_FAILED', e.message); report.status = 'failed'; reportPath = null; }
  }
  process.stdout.write(JSON.stringify({ success: report.status === 'passed', status: report.status, phase: report.phase,
    report: { status: report.status, path: reportPath }, errorCount: report.errorCount, errorCodes: [...codes],
    errors: report.errors.slice(0, 3), screenshots: report.views.filter(v => v.screenshot).map(v => v.screenshot),
    humanReviewRequired: true, durationMs: report.durationMs }) + '\n');
  process.exitCode = report.status === 'passed' ? 0 : 1;
}
if (require.main === module) main().catch(e => {
  process.stdout.write(JSON.stringify({ success: false, status: 'failed', report: { status: 'failed', path: null },
    errorCodes: [e.code || 'UNEXPECTED'], error: clean(e.message) }) + '\n'); process.exitCode = 1;
});
module.exports = { parseArgs, parseInput, validate, inspectDOM, clean };
