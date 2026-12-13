'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const scripts = path.resolve(__dirname, '../scripts'), api = require(path.join(scripts, 'prepare.cjs'));
const template = fs.readFileSync(path.join(scripts, 'browser-fill.js'), 'utf8');
// Fixtures stay in the caller's connected workspace; never write into installed skills.
const outputs = fs.realpathSync(path.join(process.cwd(), 'outputs'));
const root = fs.mkdtempSync(path.join(outputs, 'boardgame-draft-test-'));
console.log('Retained test fixtures: ' + root);
const put = (file, data) => fs.writeFileSync(file, data, { flag: 'wx' });
const md = '# 棋盘旁的初稿\n\n## 正文\n【虚构片段】\n还没决定下一步。\n\n保留初稿和 #桌游。\n\n## 用户检查区\n不得混入正文\n## 话题标签\n#桌游 #聚会\n## AI说明\n本片段含AI辅助创作。\n';
const base = { ai: true, images: [{ path: 'z.webp' }, { path: 'a.PNG' }] };
function fixture(extra = {}, markdown = md) {
  const dir = fs.mkdtempSync(path.join(root, 'case-')), input = path.join(dir, 'manifest.json'), out = path.join(dir, 'bundle');
  put(path.join(dir, 'z.webp'), Buffer.from([8, 7, 0, 255])); put(path.join(dir, 'a.PNG'), Buffer.from([1, 2, 3]));
  put(path.join(dir, 'post.md'), markdown); put(input, JSON.stringify({ ...base, postPath: 'post.md', ...extra }));
  return { dir, input, out };
}
const prepared = f => { const result = api.prepare(f.input, f.out); return { result, bundle: JSON.parse(fs.readFileSync(result.bundlePath, 'utf8')) }; };
test('MD keeps fictional marker, draft wording, body and AI notice; skips internal area', () => {
  const { bundle } = prepared(fixture()); assert.equal(bundle.title, '棋盘旁的初稿');
  assert.equal(bundle.body, '【虚构片段】\n还没决定下一步。\n\n保留初稿和 #桌游。\n\n#聚会\n\n本片段含AI辅助创作。');
  assert.equal(bundle.published, false); assert.equal(bundle.status, 'prepared');
});
test('image order and bytes are preserved without decoding; all output paths absolute', () => {
  const f = fixture(), { bundle } = prepared(f);
  assert.deepEqual(bundle.images.map(i => [i.order, i.originalName, path.basename(i.path), i.size]), [[1, 'z.webp', '01.webp', 4], [2, 'a.PNG', '02.png', 3]]);
  for (const image of bundle.images) { assert(path.isAbsolute(image.path)); assert.deepEqual(fs.readFileSync(image.path), fs.readFileSync(path.join(f.dir, image.originalName))); }
});
test('JSON injection marker, less-than and JS line separators are escaped safely', () => {
  const payload = { title: '</script><script>throw 1</script>\u2028\u2029', body: '$& __DRAFT_PAYLOAD__' };
  const rendered = api.renderFill(payload, 'const data = __DRAFT_PAYLOAD__; data');
  assert(!rendered.includes('<')); assert(!rendered.includes('\u2028')); assert(!rendered.includes('\u2029'));
  assert.equal(vm.runInNewContext(rendered).title, payload.title); assert.throws(() => api.renderFill({}, 'no marker'));
});
test('existing out is refused before reading input; dangling output symlink also refused', () => {
  const f = fixture(); fs.mkdirSync(f.out); put(path.join(f.out, 'keep'), 'untouched');
  assert.throws(() => api.prepare('/missing/manifest.json', f.out), /output_already_exists/); assert.equal(fs.readFileSync(path.join(f.out, 'keep'), 'utf8'), 'untouched');
  const link = path.join(f.dir, 'link'); fs.symlinkSync(path.join(f.dir, 'absent'), link); assert.throws(() => api.prepare(f.input, link), /output_already_exists/);
});
test('duplicate resolved paths including symlink aliases are refused', () => {
  const f = fixture({ images: [{ path: 'z.webp' }, { path: 'alias.webp' }] }); fs.symlinkSync(path.join(f.dir, 'z.webp'), path.join(f.dir, 'alias.webp'));
  assert.throws(() => api.prepare(f.input, f.out), /duplicate_real_image_path/); assert(!fs.existsSync(f.out));
});
test('missing, zero-byte and unsupported extension images are refused', () => {
  for (const name of ['missing.png', 'empty.png', 'bad.gif']) { const f = fixture({ images: [{ path: name }] }); if (name !== 'missing.png') put(path.join(f.dir, name), name === 'empty.png' ? '' : 'bytes'); assert.throws(() => api.prepare(f.input, f.out)); assert(!fs.existsSync(f.out)); }
});
test('unknown H2 ends body and cannot leak user-check content; fenced headings stay body', () => {
  const text = '# 实际标题\n## 正文\n事实未核验\n```text\n## 非heading\n```\n## 自定义检查\n私密检查';
  assert.equal(api.transform({ ...base, ai: false }, text).body, '事实未核验\n```text\n## 非heading\n```');
  assert.equal(api.transform({ ...base, ai: false }, '# 实际标题\n## 正文\n正文\n##\n未知区域').body, '正文');
});
test('explicit fields override duplicate/invalid Markdown counterparts, including empty tags/notice', () => {
  const value = api.transform({ ...base, title: '指定标题', body: '原样正文', tags: [], ai: false, aiNotice: '' }, '# 标题\n# 重复\n## 正文\n旧\n## 正文\n重复\n## 话题标签\n不是标签\n## AI说明\n旧AI');
  assert.equal(value.title, '指定标题'); assert.equal(value.body, '原样正文'); assert.equal(value.aiNotice, '');
});
test('CRLF, paragraphs, blank lines and existing tags/notice normalize without duplicate append', () => {
  const value = api.transform({ ...base, title: '标题', body: '一\r\n二\r\n \r\n三\r\n\r\n#标签\r\nAI说明\r\n\r\n', tags: ['标签', '#标签'], aiNotice: 'AI说明' });
  assert.equal(value.body, '一\n二\n\n三\n\n#标签\nAI说明');
});
test('no fake facts or AI defaults; ai boolean required and ai=false forbids nonempty notice', () => {
  const value = api.transform({ ...base, title: '暂未核验', body: '规则待核验。' }); assert.equal(value.body, '规则待核验。'); assert.equal(value.aiNotice, ''); assert.match(value.warnings.join(), /external_nativeAI/);
  assert.throws(() => api.transform({ ...base, ai: undefined }, md), /ai_boolean/); assert.throws(() => api.transform({ ...base, ai: false }, md), /ai_false/);
});
test('unique nonliteral H1 and unique body required; tags section must be pure tokens', () => {
  for (const text of ['# 标题\n## 正文\n文', '# 一\n# 二\n## 正文\n文', '# 一\n## 正文\n文\n## 正文\n文', '# 一\n## 别的\n文', '# 一\n## 正文\n文\n## 话题标签\n#标签 说明']) assert.throws(() => api.transform(base, text));
});
test('conservative image limit, exact schema and Unicode code point warnings', () => {
  assert.throws(() => api.transform({ ...base, images: Array(19).fill({ path: 'x.png' }) }, md), /INTERNAL.*NOT_official/);
  for (const extra of [{ extra: true }, { images: [] }, { title: null }, { images: [{ path: 'x.png', extra: true }] }]) assert.throws(() => api.transform({ ...base, ...extra }, md));
  const astral = String.fromCodePoint(0x20000), value = api.transform({ ...base, ai: false, title: astral.repeat(20), body: '文'.repeat(1001) });
  assert.equal(value.warnings.length, 1); assert.equal(value.body.length, 1001); assert.match(value.warnings[0], /1000/);
  assert.match(api.transform({ ...base, title: astral.repeat(21), body: '正文' }).warnings.join(), /20_code_points/);
  for (const extra of [{title:''},{body:''},{title:'一\n二'}]) assert.throws(() => api.transform({...base,title:'标题',body:'正文',...extra}),/nonempty_singleline/);
});
test('relative post/image paths resolve from real manifest parent; post is optional with explicit text', () => {
  const f = fixture({ postPath: undefined, title: '标题', body: '正文', ai: false }), { bundle } = prepared(f); assert.equal(bundle.body, '正文');
  const nested = path.join(f.dir, 'sub'); fs.mkdirSync(nested); const link = path.join(nested, 'manifest-link.json'); fs.symlinkSync(f.input, link);
  assert.equal(api.prepare(link, path.join(nested, 'new-bundle')).imageCount, 2);
  const g = fixture({ postPath: path.join(f.dir, 'post.md'), images: [{ path: path.join(f.dir, 'z.webp') }] }); assert.equal(prepared(g).bundle.images.length, 1);
});
test('missing explicit source refuses even when an old post.md exists beside the manifest', () => {
  for (const extra of [{}, { title: '仅指定标题' }, { body: '仅指定正文' }]) {
    const f = fixture({ postPath: undefined, ...extra });
    assert.throws(() => api.prepare(f.input, f.out), /explicit_post_or_title_body_required/);
    assert(!fs.existsSync(f.out)); assert.equal(fs.readFileSync(path.join(f.dir, 'post.md'), 'utf8'), md);
  }
});
test('candidate collections from explicit body or postPath are refused before tags and AI notice', () => {
  for (const label of ['短梗候选', '候选合集']) {
    const body = `${label}\n1. 你在算分，我在算散场后吃什么。\n2. 不是我慢，是我的回合在深呼吸。`;
    const markdown = `# 待选择的冷梗\n## 正文\n${body}\n## 话题标签\n#桌游\n## AI说明\n封面由AI生成。`;
    for (const f of [fixture({ postPath: undefined, title: '待选择的冷梗', body, tags: ['桌游'], aiNotice: '封面由AI生成。' }), fixture({}, markdown)]) {
      assert.throws(() => api.prepare(f.input, f.out), /select_one_candidate_before_draft/);
      assert(!fs.existsSync(f.out));
    }
    assert.throws(() => api.transform({ ...base, title: '待选择的冷梗', body: '\n  ' + body, tags: ['非法 标签'], ai: false, aiNotice: '不应处理' }), /select_one_candidate_before_draft/);
  }
});
test('copy collision is exclusive and failure reports retained partialDirectory', () => {
  const f = fixture(), copy = fs.copyFileSync; let calls = 0;
  fs.copyFileSync = (source, target, flags) => { if (++calls === 2) put(target, 'keep'); return copy(source, target, flags); };
  try { assert.throws(() => api.prepare(f.input, f.out), error => error.code === 'EEXIST' && error.partialDirectory === f.out); } finally { fs.copyFileSync = copy; }
  assert.equal(fs.readFileSync(path.join(f.out, '02.png'), 'utf8'), 'keep'); assert(fs.existsSync(path.join(f.out, '01.webp')));
});
test('CLI supports both forms, emits only summaries; invalid JSON never leaks input', () => {
  const f = fixture(), run = spawnSync(process.execPath, [path.join(scripts, 'prepare.cjs'), '--input', f.input, '--out=' + f.out], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr); assert.equal(JSON.parse(run.stdout).imageCount, 2); assert(!run.stdout.includes('虚构片段'));
  assert.deepEqual(api.parseArgs(['--input=' + f.input, '--out', f.out]), { input: f.input, out: f.out }); assert.throws(() => api.parseArgs(['--input', 'relative', '--out', f.out]));
  const bad = path.join(f.dir, 'bad.json'); put(bad, '{private-body-secret'); const failed = spawnSync(process.execPath, [path.join(scripts, 'prepare.cjs'), '--input', bad, '--out', path.join(f.dir, 'new')], { encoding: 'utf8' });
  assert.equal(failed.status, 1); assert(!failed.stdout.includes('private-body-secret')); assert.equal(failed.stderr, '');
});
// Minimal DOM mocks: input setter/events, visible nodes, selection and paragraph insertion only.
function browser(options = {}, payload = {}) {
  const events = [], state = { inserts: 0, html: '' }, p = { title: '目标标题', body: '第一行\n第二行\n\n下一段', ai: false, expectedAccount: '', imageCount: 2, ...payload };
  const shape = extra => ({ parentElement: null, style: {}, getBoundingClientRect: () => ({ width: 100, height: 40, top: 3000 }), ...extra });
  class Input { get value() { return this._value; } set value(value) { this._value = value; } }
  const title = Object.assign(new Input(), shape({ _value: options.title ?? '', dispatchEvent: event => { events.push(event.type); if (options.throwEvent) throw Error('private DOM'); }, disabled: false, readOnly: false }));
  const paragraph = part => {
    const childNodes = part.split('\n').flatMap((line, index) => [...(index ? [{ nodeName: 'BR', classList: { contains: () => false } }] : []), { nodeType: 3, nodeValue: line }]);
    return { nodeName: 'P', innerText: part, childNodes, firstChild: childNodes[0] };
  };
  const paragraphs = text => text ? text.split('\n\n').map(paragraph) : [];
  const body = shape({ innerText: options.body ?? '', childNodes: paragraphs(options.body ?? ''), isContentEditable: !options.readOnly, focus() {} });
  if (options.emptyParagraph) { const br = { nodeName: 'BR', classList: { contains: () => true } }; body.childNodes = [{ nodeName: 'P', childNodes: [br], firstChild: br }]; }
  if (options.hidden) body.style.visibility = 'hidden';
  const images = Array.from({ length: options.count ?? 2 }, () => shape({ naturalWidth: options.brokenImage ? 0 : 600 }));
  const document = { querySelectorAll: selector => selector.startsWith('input') ? (options.duplicate ? [title, title] : [title]) : selector.startsWith('.tiptap') ? [body] : images, createRange: () => ({ selectNodeContents() {} }), execCommand: (command, ui, html) => {
    assert.equal(command, 'insertHTML'); assert.equal(ui, false); state.inserts++; state.html = html; if (options.insertFail) return false;
    const decode = text => text.replace(/<br>/g, '\n').replace(/&(amp|lt|gt|quot|#39);/g, (_, entity) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[entity]);
    body.childNodes = [...html.matchAll(/<p>([\s\S]*?)<\/p>/g)].map(match => paragraph(match[1] === '<br>' ? '' : decode(match[1]))); body.innerText = body.childNodes.map(node => node.innerText).join('\n\n'); return true;
  } };
  const context = { document, location: { href: options.url || 'https://creator.xiaohongshu.com/publish/publish?source=upload' }, URL, HTMLInputElement: Input, Event: class { constructor(type) { this.type = type; } }, getComputedStyle: node => ({ display: 'block', visibility: 'visible', opacity: '1', ...node.style }), window: { getSelection: () => ({ removeAllRanges() {}, addRange() {} }) } };
  const run = () => JSON.parse(vm.runInNewContext(api.renderFill(p, template), context));
  return { run, title, body, events, state, p };
}
test('browser exact HTTPS host/path guard', () => { for (const url of ['http://creator.xiaohongshu.com/publish/publish', 'https://creator.xiaohongshu.com.evil.test/publish/publish', 'https://creator.xiaohongshu.com/publish/edit']) { const b = browser({ url }); assert.equal(b.run().status, 'wrong_page'); assert.equal(b.events.length, 0); } });
test('browser update query guard', () => { for (const query of ['id=1', 'noteId=1', 'note_id=1', 'draftId=', 'mode=update', 'isEdit=true']) { const b = browser({ url: 'https://creator.xiaohongshu.com/publish/publish?' + query }); assert.equal(b.run().status, 'update_page_refused'); assert.equal(b.title.value, ''); } });
test('browser empty fill and immediate repeated idempotency', () => { const b = browser(); assert.equal(b.run().status, 'filled_dom_only'); assert.deepEqual(b.events, ['input', 'change']); assert.equal(b.body.innerText, b.p.body); assert.equal(b.run().status, 'already_filled'); assert.equal(b.state.inserts, 1); assert.equal(b.events.length, 2); });
test('browser handles empty ProseMirror trailing break and skips an already matching field', () => {
  assert.equal(browser({ emptyParagraph: true }).run().status, 'filled_dom_only');
  const titleOnly = browser({ body: '第一行\n第二行\n\n下一段' }); assert.equal(titleOnly.run().status, 'filled_dom_only'); assert.equal(titleOnly.state.inserts, 0);
  const bodyOnly = browser({ title: '目标标题' }); assert.equal(bodyOnly.run().status, 'filled_dom_only'); assert.equal(bodyOnly.events.length, 0);
});
test('browser different existing title OR body refuses entire operation', () => { for (const options of [{ title: '已有标题' }, { body: '已有正文' }]) { const b = browser(options); assert.equal(b.run().status, 'existing_content_refused'); assert.equal(b.events.length, 0); assert.equal(b.state.inserts, 0); assert.equal(b.title.value, options.title || ''); } });
test('browser already matching fields emit no events', () => { const b = browser({ title: '目标标题', body: '第一行\n第二行\n\n下一段' }); assert.equal(b.run().status, 'already_filled'); assert.equal(b.events.length, 0); assert.equal(b.state.inserts, 0); });
test('browser wrong image count or unready image blocks filling', () => { for (const options of [{ count: 1 }, { brokenImage: true }]) { const b = browser(options); assert.equal(b.run().status, 'needs_images'); assert.equal(b.events.length, 0); } });
test('browser insert false is partial with no retries or exception details', () => { const b = browser({ insertFail: true }); assert.equal(b.run().status, 'partial'); assert.equal(b.state.inserts, 1); assert.equal(browser({ throwEvent: true }).run().reason, 'input_exception'); });
test('browser HTML/script injection is escaped; multiline blank paragraphs round trip', () => { const text = '<script>bad()</script> & "quote"\n\'single\'\n\n\n第三段\n\n\n\n结束', b = browser({}, { body: text }); assert.equal(b.run().status, 'filled_dom_only'); assert(!b.state.html.includes('<script>')); assert(b.state.html.includes('&lt;script&gt;')); assert.equal(b.body.innerText, text); });
test('browser account is a caller prerequisite, never claimed verified; AI is reported only', () => { const b = browser({}, { expectedAccount: '由用户在页面确认的账号', ai: true }), result = b.run(); assert.equal(result.status, 'filled_dom_only'); assert.equal(result.accountVerified, false); assert.equal(result.expectedAccount, '由用户在页面确认的账号'); assert.equal(result.aiRequired, true); });
test('browser hidden/duplicate/noneditable form is refused; outside viewport is accepted', () => { for (const options of [{ hidden: true }, { duplicate: true }, { readOnly: true }]) { const b = browser(options); assert.match(b.run().status, /^needs_/); assert.equal(b.events.length, 0); } assert.equal(browser().run().status, 'filled_dom_only'); });
