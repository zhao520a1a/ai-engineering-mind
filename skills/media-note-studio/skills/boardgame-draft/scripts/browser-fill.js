/** Offline fill template: prepare.cjs supplies the sole payload marker. Returns JSON.
 * DOM input only; never saves, uploads, handles AI controls, or verifies account identity.
 */
(function () {
  'use strict';
  // ==================== 配置 ====================
  const CONFIG = {
    payload: __DRAFT_PAYLOAD__,
    title: 'input[placeholder="填写标题会有更多赞哦"]',
    body: '.tiptap.ProseMirror[contenteditable="true"]',
    images: '.img-preview-area .format-img img'
  };
  const p = CONFIG.payload;
  const result = (status, extra = {}) => JSON.stringify({ status, aiRequired: p.ai === true, expectedAccount: p.expectedAccount || '', accountVerified: false, ...extra });
  const normalize = text => text.replace(/\r\n?/g, '\n').replace(/^[\t ]+$/gm, '').replace(/\n+$/, '');
  const escapeHTML = text => text.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const visible = el => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    for (let node = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.display === 'none' || ['hidden', 'collapse'].includes(style.visibility) || style.opacity === '0') return false;
    }
    return true;
  };
  const inlineText = node => {
    if (node.nodeType === 3) return node.nodeValue;
    if (node.nodeName === 'BR') return node.classList.contains('ProseMirror-trailingBreak') ? '' : '\n';
    return Array.from(node.childNodes).map(inlineText).join('');
  };
  const readBody = el => {
    const children = Array.from(el.childNodes);
    if (children.length && children.every(node => node.nodeName === 'P'))
      return normalize(children.map(node => node.childNodes.length === 1 && node.firstChild.nodeName === 'BR' ? '' : inlineText(node)).join('\n\n'));
    return normalize(el.innerText);
  };
  // ==================== 执行：全部预检后才允许修改 ====================
  let changed = false;
  try {
    const url = new URL(location.href);
    if (url.protocol !== 'https:' || url.hostname !== 'creator.xiaohongshu.com' || url.port || url.pathname !== '/publish/publish') return result('wrong_page');
    for (const [key, value] of url.searchParams) {
      const name = key.toLowerCase().replace(/[-_]/g, '');
      if (/(?:id$|^id$|edit|update)/.test(name) || /(?:edit|update)/i.test(value)) return result('update_page_refused');
    }
    if (typeof p.title !== 'string' || typeof p.body !== 'string' || !p.title.trim() || p.title.includes('\n') || !p.body.trim() || typeof p.ai !== 'boolean' || !Number.isInteger(p.imageCount) || p.imageCount < 1 || p.imageCount > 18) return result('invalid_payload');
    // Account confirmation is a caller prerequisite: compare the visible account once.
    // expectedAccount is returned for handoff, never treated as proof of identity.
    const titles = Array.from(document.querySelectorAll(CONFIG.title));
    const bodies = Array.from(document.querySelectorAll(CONFIG.body));
    if (titles.length !== 1 || bodies.length !== 1 || !visible(titles[0]) || !visible(bodies[0])) return result('needs_form', { titleCount: titles.length, bodyCount: bodies.length });
    const title = titles[0], body = bodies[0];
    if (title.disabled || title.readOnly || !body.isContentEditable) return result('needs_editable_form');
    const images = Array.from(document.querySelectorAll(CONFIG.images)).filter(visible);
    if (images.length !== p.imageCount || images.some(img => !(img.naturalWidth > 0))) return result('needs_images', { imageCount: images.length, expectedImageCount: p.imageCount });
    const target = normalize(p.body), existing = readBody(body);
    if ((title.value !== '' && title.value !== p.title) || (existing !== '' && existing !== target)) return result('existing_content_refused');
    if (title.value === p.title && existing === target) return result('already_filled');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setValue || (existing !== target && typeof document.execCommand !== 'function')) return result('unsupported_input');
    if (title.value !== p.title) {
      changed = true; setValue.call(title, p.title);
      title.dispatchEvent(new Event('input', { bubbles: true }));
      title.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (existing !== target) {
      // Recheck after title handlers: never overwrite newly arrived body content.
      if (!body.isContentEditable || readBody(body) !== existing) return result('partial', { reason: 'body_changed_after_preflight' });
      body.focus();
      const range = document.createRange(), selection = window.getSelection();
      if (!selection) return result(changed ? 'partial' : 'input_failed', { reason: 'selection_unavailable' });
      range.selectNodeContents(body); selection.removeAllRanges(); selection.addRange(range);
      const html = target.split('\n\n').map(paragraph => '<p>' + (escapeHTML(paragraph).replace(/\n/g, '<br>') || '<br>') + '</p>').join('');
      changed = true;
      if (!document.execCommand('insertHTML', false, html)) return result('partial', { reason: 'insert_failed' });
    }
    return title.value === p.title && readBody(body) === target ? result('filled_dom_only') : result('partial', { reason: 'immediate_dom_mismatch' });
  } catch {
    return result(changed ? 'partial' : 'input_failed', { reason: 'input_exception' });
  }
})();
