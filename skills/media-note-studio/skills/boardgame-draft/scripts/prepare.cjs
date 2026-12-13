#!/usr/bin/env node
'use strict';
/** Offline manifest -> a NEW bundle directory; no dependencies or runtime template lookup.
 * CLI: node prepare.cjs --input /absolute/manifest.json --out /new/directory
 * Both --key value and --key=value work. stdout contains diagnostics, never post content.
 */
const fs = require('node:fs');
const path = require('node:path');
// ==================== 配置解析 ====================
const CONFIG = { maxImages: 18, extensions: new Set(['.png', '.jpg', '.jpeg', '.webp']) };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const fail = code => { throw Object.assign(new Error(code), { diagnostic: code }); };
function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const match = /^--(input|out)(?:=(.*))?$/.exec(argv[i]);
    if (!match || own(args, match[1])) fail('invalid_or_duplicate_argument');
    const value = match[2] === undefined ? argv[++i] : match[2];
    if (!value || value.startsWith('--')) fail('missing_argument_value');
    args[match[1]] = value;
  }
  if (!args.input || !args.out || !path.isAbsolute(args.input)) fail('absolute_input_and_out_required');
  return args;
}
// ==================== 数据转换逻辑 ====================
const lf = text => text.replace(/\r\n?/g, '\n');
const clean = text => lf(text).replace(/^[\t ]+$/gm, '').replace(/\n+$/, '');
const sectionText = lines => clean(lines.join('\n')).replace(/^\n+/, '');
function parsePost(text) {
  const titles = [], sections = Object.create(null);
  let current = null, fence = null;
  for (const line of lf(text).split('\n')) {
    const code = /^ {0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (current) current.push(line);
      if (new RegExp(`^ {0,3}${fence[0]}{${fence.length},}[\\t ]*$`).test(line)) fence = null;
      continue;
    }
    if (code) { fence = code[1]; if (current) current.push(line); continue; }
    const heading = /^ {0,3}(#{1,2})(?:[\t ]+(.*?))?[\t ]*$/.exec(line);
    if (heading) {
      current = null;
      heading[2] = (heading[2] || '').replace(/(?:^|[\t ]+)#+[\t ]*$/, '').trim();
      if (heading[1] === '#') titles.push(heading[2]);
      else { current = []; (sections[heading[2]] ||= []).push(current); }
    } else if (current) current.push(line);
  }
  return { titles, sections };
}
function fromSection(post, name, required = false) {
  const matches = post.sections[name] || [];
  if (matches.length > 1 || (required && matches.length !== 1)) fail('ambiguous_or_missing_' + name);
  return matches.length ? sectionText(matches[0]) : '';
}
function normalizeTag(tag) {
  if (!/^#?[^\s#]+$/u.test(tag)) fail('tags_must_be_single_tokens');
  return tag.startsWith('#') ? tag : '#' + tag;
}
function validateManifest(manifest) {
  if (!manifest || Array.isArray(manifest) || typeof manifest !== 'object') fail('invalid_manifest');
  const keys = ['title', 'body', 'postPath', 'tags', 'aiNotice', 'ai', 'expectedAccount', 'images'];
  if (Object.keys(manifest).some(key => !keys.includes(key))) fail('unknown_manifest_field');
  for (const key of ['title', 'body', 'postPath', 'aiNotice', 'expectedAccount'])
    if (own(manifest, key) && typeof manifest[key] !== 'string') fail('invalid_' + key);
  if (typeof manifest.ai !== 'boolean') fail('ai_boolean_required');
  if (!Array.isArray(manifest.images) || manifest.images.length < 1 || manifest.images.length > CONFIG.maxImages)
    fail('images_require_1_to_18_INTERNAL_conservative_limit_NOT_official');
  if (manifest.images.some(img => !img || typeof img !== 'object' || Object.keys(img).length !== 1 || typeof img.path !== 'string' || !img.path)) fail('invalid_image_entry');
  if (own(manifest, 'tags') && (!Array.isArray(manifest.tags) || manifest.tags.some(tag => typeof tag !== 'string'))) fail('invalid_tags');
}
function transform(manifest, markdown = '') {
  validateManifest(manifest);
  const post = parsePost(markdown);
  if (!own(manifest, 'title') && (post.titles.length !== 1 || !post.titles[0] || post.titles[0] === '标题')) fail('unique_nonliteral_H1_required');
  const title = lf(own(manifest, 'title') ? manifest.title : post.titles[0]);
  let body = clean(own(manifest, 'body') ? manifest.body : fromSection(post, '正文', true));
  if (!title.trim() || title.includes('\n') || !body.trim()) fail('nonempty_singleline_title_and_body_required');
  if (/^(?:短梗候选|候选合集)/u.test(body.trimStart())) fail('select_one_candidate_before_draft');
  let tags = manifest.tags;
  if (!own(manifest, 'tags')) {
    const source = fromSection(post, '话题标签');
    if (source && !/^#[^\s#]+(?:[\t ]+#[^\s#]+)*$/u.test(source)) fail('markdown_tags_must_be_pure_hashtags');
    tags = source ? source.split(/[\t ]+/) : [];
  }
  if (!Array.isArray(tags) || tags.some(tag => typeof tag !== 'string')) fail('invalid_tags');
  const missing = [...new Set(tags.map(normalizeTag))].filter(tag => {
    const escaped = tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return !new RegExp(escaped + '(?![\\p{L}\\p{N}_#])', 'u').test(body);
  });
  if (missing.length) body = [body, missing.join(' ')].filter(Boolean).join('\n\n');
  const aiNotice = clean(own(manifest, 'aiNotice') ? manifest.aiNotice : fromSection(post, 'AI说明'));
  if (!manifest.ai && aiNotice.trim()) fail('ai_false_forbids_nonempty_aiNotice');
  if (aiNotice && !body.includes(aiNotice)) body = [body, aiNotice].filter(Boolean).join('\n\n');
  const warnings = [];
  if ([...title].length > 20) warnings.push('title_exceeds_20_code_points_not_modified');
  if ([...body].length > 1000) warnings.push('body_exceeds_1000_code_points_not_modified');
  if (manifest.ai && !aiNotice.trim()) warnings.push('external_nativeAI_required_no_notice_invented');
  return { title, body, ai: manifest.ai, aiNotice, expectedAccount: manifest.expectedAccount || '', warnings };
}
const safeJSON = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
function renderFill(payload, template) {
  const marker = '__DRAFT_PAYLOAD__';
  if (template.split(marker).length !== 2) fail('template_requires_one_payload_marker');
  return template.replace(marker, () => safeJSON(payload));
}
function absent(target) {
  try { fs.lstatSync(target); } catch (error) { if (error.code === 'ENOENT') return; throw error; }
  fail('output_already_exists');
}
function regularFile(target) {
  const real = fs.realpathSync(target), stat = fs.statSync(real);
  if (!stat.isFile()) fail('regular_file_required');
  return { real, size: stat.size };
}
function prepare(input, output) {
  let partialDirectory;
  try {
    const requested = path.resolve(output);
    absent(requested); // Refuse before reading the manifest, including dangling output symlinks.
    const directory = path.join(fs.realpathSync(path.dirname(requested)), path.basename(requested));
    absent(directory);
    if (!path.isAbsolute(input)) fail('absolute_input_required');
    const source = regularFile(input).real, base = path.dirname(source);
    let manifest;
    try { manifest = JSON.parse(fs.readFileSync(source, 'utf8')); } catch { fail('invalid_manifest_json'); }
    // Validate shape without composing the long text twice.
    validateManifest(manifest);
    if (!own(manifest, 'postPath') && (!own(manifest, 'title') || !own(manifest, 'body'))) fail('explicit_post_or_title_body_required');
    const postPath = manifest.postPath ?? null;
    const markdown = postPath === null ? '' : fs.readFileSync(regularFile(path.resolve(base, postPath)).real, 'utf8');
    const { warnings, ...content } = transform(manifest, markdown);
    const seen = new Set();
    const images = manifest.images.map((image, index) => {
      const file = regularFile(path.resolve(base, image.path)), ext = path.extname(file.real).toLowerCase();
      if (!CONFIG.extensions.has(ext) || file.size === 0) fail('image_extension_or_nonempty_file_required');
      if (seen.has(file.real)) fail('duplicate_real_image_path');
      seen.add(file.real);
      return { order: index + 1, originalName: path.basename(image.path), path: path.join(directory, String(index + 1).padStart(2, '0') + ext), size: file.size, source: file.real };
    });
    const fill = renderFill({ ...content, imageCount: images.length }, fs.readFileSync(path.join(__dirname, 'browser-fill.js'), 'utf8'));
    fs.mkdirSync(directory); partialDirectory = directory;
    for (const image of images) fs.copyFileSync(image.source, image.path, fs.constants.COPYFILE_EXCL);
    const bundle = { ...content, images: images.map(({ source, ...image }) => image), status: 'prepared', published: false };
    const bundlePath = path.join(directory, 'bundle.json'), fillPath = path.join(directory, 'fill.js'), copyPath = path.join(directory, 'copy.txt');
    for (const [file, text] of [[bundlePath, JSON.stringify(bundle, null, 2) + '\n'], [fillPath, fill], [copyPath, `标题\n${content.title}\n\n正文\n${content.body}\n`]])
      fs.writeFileSync(file, text, { flag: 'wx', encoding: 'utf8' });
    return { status: 'prepared', directory, bundlePath, fillPath, copyPath, imageCount: images.length, warnings };
  } catch (error) { if (partialDirectory) error.partialDirectory = partialDirectory; throw error; }
}
// ==================== 主程序 ====================
function main(argv = process.argv.slice(2)) {
  try { const args = parseArgs(argv); console.log(JSON.stringify(prepare(args.input, args.out))); }
  catch (error) {
    console.log(JSON.stringify({ status: 'error', warnings: [error.diagnostic || error.code || 'preparation_failed'], ...(error.partialDirectory ? { partialDirectory: error.partialDirectory } : {}) }));
    process.exitCode = 1;
  }
}
module.exports = { parseArgs, parsePost, transform, safeJSON, renderFill, prepare, main };
if (require.main === module) main();
