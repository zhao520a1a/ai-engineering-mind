#!/usr/bin/env node
'use strict';
/**
 * Runnable offline regression suite. Adapted from the optimizer's Node template:
 * explicit JSON input -> deterministic TRANSFORM -> compact JSON stdout.
 * node test-render-card.cjs --input /absolute/test-config.json
 * node test-render-card.cjs --input=- < /absolute/test-config.json
 * Config uses render-card fields; outputDir is a NEW/empty test suite directory
 * whose parent exists. html is the ORIGINAL final HTML (read-only). No installs,
 * network research, business interactions, font edits, cleanup, or overwrites.
 * Fixtures are generated from strings / an in-memory copy, then saved with wx.
 * A passed negative case MUST exit nonzero and emit report.status=failed.
 * The original's export/desktop/390/320 PNGs still require human Read review.
 */
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const renderer = path.join(__dirname, 'render-card.cjs');
const { parseArgs, parseInput } = require(renderer);
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const write = (file, data) => fs.writeFileSync(file, data, { flag: 'wx' });

async function TRANSFORM(config) {
  assert.ok(path.isAbsolute(config.outputDir), 'outputDir must be absolute');
  assert.ok(path.isAbsolute(config.html), 'html must be absolute');
  const root = path.resolve(config.outputDir);
  const parent = path.dirname(root);
  assert.equal(fs.realpathSync(parent), parent, 'Output parent must exist without symlinks');
  try { fs.mkdirSync(root); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  assert.ok(fs.lstatSync(root).isDirectory(), 'Output directory must not be a symlink');
  assert.deepEqual(fs.readdirSync(root), [], 'Refusing a nonempty test directory');
  write(path.join(root, '.test.lock'), `${process.pid}\n`);
  const reportFile = path.join(root, 'test-report.json');
  const tests = [], started = Date.now(), originalHash = hash(config.html);
  const original = fs.readFileSync(config.html, 'utf8');
  const base = { ...config, viewports: [] };
  const dir = name => path.join(root, name);
  const fixture = (name, html) => { const file = dir(`${name}.html`); write(file, html); return file; };
  const simple = extra => `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}html,body{margin:0}#teachingCard{position:relative;width:900px;height:1200px;padding:30px;background:white}
    h1,p{margin:0 0 16px}h1{font-size:32px}p{font-size:20px;line-height:1.5}
    </style></head><body><main id="teachingCard"><h1>Render test</h1><p class="specs">2–8 players / test paragraph</p>${extra}</main></body></html>`;
  const invoke = (name, override = {}, mode = 'stdin') => {
    const c = { ...base, ...override, outputDir: override.outputDir ?? dir(name) };
    let args = [renderer, '--input=-'], input = JSON.stringify(c);
    if (mode === 'file') {
      const cfg = dir(`${name}.config.json`); write(cfg, JSON.stringify(c, null, 2));
      args = [renderer, '--input', cfg]; input = undefined;
    }
    const child = spawnSync(process.execPath, args, { input, encoding: 'utf8', timeout: 90000, maxBuffer: 2 * 1024 * 1024 });
    assert.ifError(child.error);
    let summary;
    try { summary = JSON.parse(child.stdout.trim()); } catch { throw new Error('Renderer did not return a single JSON summary'); }
    const detail = summary.report?.path ? JSON.parse(fs.readFileSync(summary.report.path, 'utf8')) : null;
    return { exitCode: child.status, summary, detail };
  };
  const record = (name, fn) => {
    const t = Date.now();
    try {
      const r = fn();
      tests.push({ name, status: 'passed', durationMs: Date.now() - t, ...(r || {}) });
    } catch (e) {
      tests.push({ name, status: 'failed', durationMs: Date.now() - t,
        error: String(e.message).replace(/data:[^\s]+/g, '[data omitted]').slice(0, 900) });
    }
  };
  const compact = r => ({ exitCode: r.exitCode, renderStatus: r.summary.status,
    errorCodes: r.summary.errorCodes, reportPath: r.summary.report.path });
  const negative = (name, override, expected) => record(name, () => {
    const r = invoke(name, override);
    assert.notEqual(r.exitCode, 0, 'Negative fixture unexpectedly succeeded');
    assert.equal(r.summary.success, false);
    assert.equal(r.summary.report.status, 'failed');
    assert.ok(expected.some(code => r.summary.errorCodes.includes(code)), `Missing expected ${expected.join('/')} in ${r.summary.errorCodes}`);
    assert.ok(r.detail, 'A valid empty outputDir must retain a detailed failure report');
    assert.equal(r.detail.status, 'failed');
    return compact(r);
  });
  let positive;
  record('redacts-url-credentials', () => {
    const { clean } = require(renderer);
    const value = clean('Blocked https://alice:PRIVATE_PASSWORD@example.com/image.png?Signature=PRIVATE_SIGNATURE#PRIVATE_FRAGMENT token=PRIVATE_TOKEN');
    for (const secret of ['alice','PRIVATE_PASSWORD','PRIVATE_SIGNATURE','PRIVATE_FRAGMENT','PRIVATE_TOKEN']) assert.ok(!value.includes(secret));
    assert.ok(value.includes('https://example.com/image.png'));
  });
  record('syntax-valid', () => {
    for (const file of [renderer, __filename]) {
      const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      assert.equal(r.status, 0, `Syntax check failed: ${file}`);
    }
  });
  record('syntax-invalid', () => {
    const invalid = dir('invalid-syntax.cjs'); write(invalid, 'const broken = ;\n');
    const r = spawnSync(process.execPath, ['--check', invalid], { encoding: 'utf8' });
    assert.notEqual(r.status, 0); return { exitCode: r.status };
  });
  record('malformed-json', () => {
    const r = spawnSync(process.execPath, [renderer, '--input=-'], { input: '{broken', encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    const summary = JSON.parse(r.stdout); assert.equal(summary.report.status, 'failed');
    assert.ok(summary.errorCodes.includes('CONFIG_JSON')); return { exitCode: r.status };
  });
  record('bad-config-path', () => {
    const r = spawnSync(process.execPath, [renderer, '--input', dir('missing-config.json')], { encoding: 'utf8' });
    assert.notEqual(r.status, 0);
    assert.equal(JSON.parse(r.stdout).report.status, 'failed'); return { exitCode: r.status };
  });
  record('final-html-positive', () => {
    positive = invoke('final-html-positive', { viewports: config.viewports ?? [
      { name: 'desktop', width: 1100, height: 1440 }, { name: '390', width: 390, height: 844 }, { name: '320', width: 320, height: 740 }
    ] }, 'file');
    assert.equal(positive.exitCode, 0, `Original failed: ${positive.summary.errorCodes}`);
    assert.equal(positive.detail.status, 'passed');
    const exp = positive.detail.views.find(v => v.name === 'export');
    assert.deepEqual(exp.pixels, { width: config.outputWidth ?? 1800, height: config.outputHeight ?? 2400 });
    assert.equal(exp.dom.card.width, config.designWidth ?? 900);
    assert.equal(exp.dom.card.height, config.designHeight ?? 1200);
    assert.ok(exp.minText?.rects?.length, 'Export view must report smallest-font text rects');
    const k = (config.outputWidth ?? 1800) / (config.designWidth ?? 900);
    assert.equal(exp.minText.rects[0].rect.left, Math.round(exp.dom.minText.rects[0].rect.left * k));
    for (const r of exp.minText.rects) assert.ok(r.rect.left >= 0 && r.rect.top >= 0 &&
      r.rect.right <= (config.outputWidth ?? 1800) && r.rect.bottom <= (config.outputHeight ?? 2400), 'minText rect outside export bounds');
    assert.equal(positive.detail.views.length, (config.viewports?.length ?? 3) + 1);
    assert.equal(positive.summary.humanReviewRequired, true);
    return { ...compact(positive), screenshots: positive.summary.screenshots };
  });
  negative('missing-html', { html: dir('does-not-exist.html') }, ['ENOENT']);
  negative('aspect-ratio', { outputHeight: 1599 }, ['ASPECT_RATIO']);
  negative('fractional-export-scale', { outputWidth: 1200, outputHeight: 1600 }, ['EXPORT_SCALE']);
  negative('export-scale-one', { outputWidth: 900, outputHeight: 1200 }, ['EXPORT_SCALE']);
  negative('missing-dependency', { playwrightModule: dir('missing-playwright.cjs') }, ['PLAYWRIGHT_MODULE']);
  negative('bad-browser-path', { channel: undefined, executablePath: dir('missing-browser') }, ['ENOENT', 'BROWSER_PATH']);
  negative('wrong-export-size', { html: fixture('wrong-export-size', simple('<style>#teachingCard{width:899px}</style>')) }, ['EXPORT_SIZE']);
  negative('broken-embedded-image', { html: fixture('broken-embedded-image', simple('<img width="30" height="30" alt="broken" src="data:image/png;base64,AAAA">')) }, ['BROKEN_IMAGE']);
  negative('missing-local-image', { html: fixture('missing-local-image', simple('<img width="30" height="30" alt="missing" src="./missing.png">')) }, ['RESOURCE_BLOCKED', 'BROKEN_IMAGE', 'LOAD_FAILED']);
  negative('external-resource', { html: fixture('external-resource', simple('<img width="30" height="30" alt="external" src="https://example.invalid/blocked.png">')) }, ['RESOURCE_BLOCKED']);
  negative('internal-overflow', { html: fixture('internal-overflow', simple('<div style="height:10px;width:100px;overflow:hidden"><p>Clipped content here</p></div>')) }, ['INTERNAL_OVERFLOW', 'TEXT_CLIPPED']);
  negative('text-outside', { html: fixture('text-outside', simple('<p style="position:absolute;left:-80px;top:500px">Outside card paragraph</p>')) }, ['TEXT_OUTSIDE', 'ELEMENT_OUTSIDE']);
  negative('page-overflow', { html: fixture('page-overflow', simple('<div style="position:absolute;left:850px;top:600px;width:300px;height:30px">Overflow</div>')) }, ['PAGE_OVERFLOW']);
  negative('console-error', { html: fixture('console-error', simple('<script>console.error("intentional fixture error")</script>')) }, ['CONSOLE_ERROR']);
  negative('page-error', { html: fixture('page-error', simple('<script>throw new Error("intentional page error")</script>')) }, ['PAGE_ERROR']);
  negative('descendant-text-cover', { html: fixture('descendant-text-cover', simple(`<script>
    const spec=document.querySelector('.specs');spec.style.position='relative';const cover=document.createElement('span');
    Object.assign(cover.style,{position:'absolute',inset:'0',background:'#10222b',zIndex:'10'});spec.append(cover);
    </script>`)) }, ['TEXT_OCCLUDED']);
  record('decoration-pointer-events-none', () => {
    const html = fixture('decoration-pointer-events-none', simple('<div aria-hidden="true" style="pointer-events:none;position:absolute;left:0;top:0;width:900px;height:200px;background:rgba(0,0,0,.02)"></div>'));
    const r = invoke('decoration-pointer-events-none', { html });
    assert.equal(r.exitCode, 0, `Decoration falsely flagged: ${r.summary.errorCodes}`);
    assert.equal(r.detail.status, 'passed'); return compact(r);
  });
  record('min-text-rects-export-space', () => {
    const html = fixture('min-text-rects', simple('<p style="font-size:11px">tiny caption line</p>'));
    const r = invoke('min-text-rects', { html });
    assert.equal(r.exitCode, 0, `min-text fixture failed: ${r.summary.errorCodes}`);
    const exp = r.detail.views.find(v => v.name === 'export');
    assert.equal(exp.minText.fontSize, 11);
    const design = exp.dom.minText.rects.find(t => t.text.includes('tiny caption'));
    const exported = exp.minText.rects.find(t => t.text.includes('tiny caption'));
    assert.ok(design && exported, 'Smallest text must appear in both design and export rect lists');
    const k = (config.outputWidth ?? 1800) / (config.designWidth ?? 900);
    for (const key of ['left', 'top', 'right', 'bottom']) assert.equal(exported.rect[key], Math.round(design.rect[key] * k));
    return compact(r);
  });
  record('final-specs-occlusion', () => {
    const cardSelector = JSON.stringify(config.selector ?? '#teachingCard');
    const injection = `<script>addEventListener('load',()=>{let spec=document.querySelector('.specs');
      if(!spec){spec=document.createElement('p');spec.className='specs';spec.textContent='2–8 players / specs regression';
        Object.assign(spec.style,{position:'absolute',left:'40px',top:'40px',margin:'0'});
        document.querySelector(${cardSelector}).append(spec);}
      const r=spec.getBoundingClientRect();
      const cover=document.createElement('div');cover.id='test-specs-cover';Object.assign(cover.style,{position:'absolute',left:(r.left+scrollX)+'px',top:(r.top+scrollY)+'px',width:r.width+'px',height:r.height+'px',background:'#10222b',zIndex:'2147483647'});document.body.append(cover);});</script>`;
    assert.ok(original.includes('</body>'));
    const html = fixture('final-specs-occlusion', original.replace('</body>', injection + '</body>'));
    const r = invoke('final-specs-occlusion', { html });
    assert.notEqual(r.exitCode, 0); assert.equal(r.detail.status, 'failed');
    assert.ok(r.summary.errorCodes.includes('TEXT_OCCLUDED'));
    assert.ok(r.detail.views.some(v => v.dom?.errors.some(e => e.code === 'TEXT_OCCLUDED' && e.element.includes('.specs') && e.hit === 'div#test-specs-cover')),
      'Must identify the dark cover above the specs, not just any unrelated layout error');
    assert.ok(r.summary.screenshots.length, 'Keep debug screenshot on failed inspection');
    return { ...compact(r), screenshots: r.summary.screenshots };
  });
  record('existing-output-no-overwrite', () => {
    assert.ok(positive?.detail, 'Positive artifacts required for overwrite regression');
    const out = dir('final-html-positive'), names = fs.readdirSync(out);
    const before = Object.fromEntries(names.map(n => [n, hash(path.join(out, n))]));
    const r = invoke('existing-output-no-overwrite', { outputDir: out });
    assert.notEqual(r.exitCode, 0); assert.equal(r.summary.report.status, 'failed');
    assert.ok(r.summary.errorCodes.includes('OUTPUT_EXISTS'));
    assert.deepEqual(fs.readdirSync(out), names);
    for (const name of names) assert.equal(hash(path.join(out, name)), before[name]);
    return compact(r);
  });
  record('original-unchanged', () => assert.equal(hash(config.html), originalHash));
  const report = { status: tests.every(t => t.status === 'passed') ? 'passed' : 'failed',
    total: tests.length, passed: tests.filter(t => t.status === 'passed').length,
    original: { path: config.html, sha256: originalHash, unchanged: hash(config.html) === originalHash },
    humanReviewRequired: true, durationMs: Date.now() - started, tests };
  write(reportFile, JSON.stringify(report, null, 2) + '\n');
  return { success: report.status === 'passed', status: report.status, total: report.total, passed: report.passed,
    reportPath: reportFile, failed: tests.filter(t => t.status === 'failed'), durationMs: report.durationMs };
}
(async () => {
  try {
    const result = await TRANSFORM(parseInput(parseArgs().input));
    process.stdout.write(JSON.stringify(result) + '\n'); process.exitCode = result.success ? 0 : 1;
  } catch (e) {
    process.stdout.write(JSON.stringify({ success: false, status: 'failed', error: String(e.message).slice(0, 900) }) + '\n');
    process.exitCode = 1;
  }
})();
