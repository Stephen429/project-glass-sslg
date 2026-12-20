/* ==========================================================================
   SSLG · admin.js   —   News publisher for /admin/index.html
   (needs main.js and markdown.js loaded first)

   ► PASTE YOUR GOOGLE APPS SCRIPT WEB APP URL BELOW (the one that ends in /exec).
     It is the only thing you need to edit in this file. No passcode, key or token is
     ever stored in the code: the passcode is typed by the person at the sign-in screen,
     checked by your server, and kept only in sessionStorage until the tab closes or
     Lock is pressed.

   What the server receives (POST, Content-Type: text/plain;charset=utf-8):
     sign-in : { "action": "verify", "passcode": "…" }                       -> { "ok": true }
     publish : { "passcode", "date", "title", "body", "link", "htmlContent" }
                -> { "ok": true, "action": "created"|"updated", "link": "assets/news/newsX.html",
                     "published": "yyyy-MM-dd HH:mm", "commitSha": "…" }
                or { "ok": false, "error": "…" }
     popup   : { "action": "announcement", "passcode": "…", "announcement": { enabled, type, title, message,
                  buttonText, buttonLink, frequency, expiresAt } }
                -> { "ok": true, "commitSha": "…", "published": "yyyy-MM-dd HH:mm" (optional "id") }
                The server writes assets/data/announcement.json (the public site and the preview read it).
   ========================================================================== */
const ENDPOINT_URL = 'https://script.google.com/macros/s/AKfycbzu2WYP79Frh3OFl2NV3_vWegsh8SWbMbW2k03X5EqMAOKVBTjVDIIedPEXjlX1PcKm/exec';

(function () {
  'use strict';

  const S = window.SSLG;
  const MD = window.GlassMarkdown;
  const { qs, qsa, esc } = S;

  const ROOT = '../';
  const TEMPLATE_URL = ROOT + 'assets/news/article-template.html';
  const SESSION_KEY = 'glass-admin-passcode';
  const DRAFT_KEY = 'glass-admin-draft-v1';
  const MAX_SIDE = 1600;          // photos are resized so the longest side is at most this many pixels
  const JPEG_QUALITY = 0.85;
  const WARN_MB = 6;              // warn when the whole article is bigger than this
  const MAX_MB = 18;              // refuse to send anything bigger than this

  const $ = (id) => document.getElementById(id);
  const el = {
    gate: $('gate'), gateForm: $('gate-form'), pass: $('passcode'), gateBtn: $('gate-btn'), gateMsg: $('gate-msg'),
    studio: $('studio'), lock: $('lock-btn'), newBtn: $('new-btn'), draftState: $('draft-state'), banner: $('banner'),
    date: $('f-date'), title: $('f-title'), body: $('f-body'), link: $('f-link'), bodyCount: $('body-count'),
    toolbar: $('toolbar'), viewSeg: $('view-seg'), workspace: $('workspace'), md: $('md'),
    frame: $('preview-frame'), previewPane: $('preview-pane'), deviceSeg: $('device-seg'), previewNote: $('preview-note'),
    imgInput: $('img-input'), dropzone: $('dropzone'), imgList: $('img-list'), imgCount: $('img-count'),
    checks: $('checks'), publishBtn: $('publish-btn'), publishLabel: $('publish-label'),
    linkDlg: $('link-dialog'), linkForm: $('link-form'), linkText: $('link-text'), linkUrl: $('link-url'),
    confirmDlg: $('confirm-dialog'), confirmText: $('confirm-text'),
  };

  const images = new Map();   // id -> { id, name, mime, size, dataUri, blobUrl }
  let studioReady = false;
  let busy = false;
  let template = null;        // cached promise
  let frameReady = false;
  let failedAttempts = 0;

  /* =====================================================================
     Server calls
     ===================================================================== */
  const endpointReady = () => /^https:\/\/script\.google(usercontent)?\.com\//.test(ENDPOINT_URL);

  async function callServer(payload, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || 90000);
    try {
      const res = await fetch(ENDPOINT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // keeps it a "simple" request: no CORS preflight
        body: JSON.stringify(payload),
        signal: ctrl.signal,
        redirect: 'follow',
      });
      const text = await res.text();
      let data;
      try { data = JSON.parse(text); }
      catch (e) { throw new Error('The server sent an unexpected reply' + (res.ok ? '.' : ' (HTTP ' + res.status + ').') + ' Check that the Web App is deployed for “Anyone”.'); }
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('The server took too long to answer. Please try again.');
      if (err instanceof TypeError) throw new Error('Could not reach the server. Check your connection and the endpoint address.');
      throw err;
    } finally { clearTimeout(timer); }
  }

  async function verify(passcode) {
    try {
      const r = await callServer({ action: 'verify', passcode }, 30000);
      return r && r.ok === true ? { ok: true } : { ok: false, error: (r && r.error) || 'That passcode is not correct.' };
    } catch (e) { return { ok: false, network: true, error: e.message }; }
  }

  /* =====================================================================
     Sign-in · lock
     ===================================================================== */
  function showGate(message) {
    el.studio.hidden = true;
    el.gate.hidden = false;
    el.gateMsg.textContent = message || '';
    el.gateBtn.disabled = !endpointReady();
    if (!endpointReady()) el.gateMsg.textContent = 'The publishing server is not connected yet. Paste your Apps Script Web App URL into ENDPOINT_URL at the top of js/admin.js.';
  }

  function lock(message) {
    try { sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    el.pass.value = '';
    showGate(message);
    el.pass.focus();
  }

  function unlock(passcode) {
    try { sessionStorage.setItem(SESSION_KEY, passcode); } catch (e) {}
    el.pass.value = '';
    el.gate.hidden = true;
    el.studio.hidden = false;
    initStudio();
    el.title.focus({ preventScroll: true });
  }

  const getPass = () => { try { return sessionStorage.getItem(SESSION_KEY) || ''; } catch (e) { return ''; } };

  el.gateForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pass = el.pass.value;
    if (!pass) { el.gateMsg.textContent = 'Enter the passcode.'; el.pass.focus(); return; }
    if (!endpointReady()) return showGate();
    el.gateBtn.disabled = true;
    el.gateBtn.textContent = 'Checking…';
    el.gateMsg.textContent = '';
    const r = await verify(pass);
    el.gateBtn.textContent = 'Unlock';
    if (r.ok) { failedAttempts = 0; el.gateBtn.disabled = false; return unlock(pass); }
    el.gateMsg.textContent = r.error;
    el.pass.select();
    failedAttempts = r.network ? failedAttempts : failedAttempts + 1;
    setTimeout(() => { el.gateBtn.disabled = !endpointReady(); }, Math.min(1000 * failedAttempts, 8000)); // gentle slow-down after wrong tries
  });

  el.lock.addEventListener('click', () => lock('Locked. Enter the passcode to continue.'));

  /* =====================================================================
     Editor helpers (textarea editing that keeps Undo working)
     ===================================================================== */
  const ta = el.md;

  function replaceRange(start, end, text, selStart, selEnd) {
    ta.focus();
    ta.setSelectionRange(start, end);
    let ok = false;
    try { ok = document.execCommand('insertText', false, text); } catch (e) {}
    if (!ok || ta.value.slice(start, start + text.length) !== text) {
      ta.setRangeText(text, start, end, 'end');
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const a = selStart == null ? start + text.length : selStart;
    ta.setSelectionRange(a, selEnd == null ? a : selEnd);
  }

  function wrapInline(m, placeholder) {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd, sel = v.slice(s, e), L = m.length;
    if (sel.length >= 2 * L && sel.startsWith(m) && sel.endsWith(m)) return replaceRange(s, e, sel.slice(L, -L), s, s + sel.length - 2 * L);
    if (v.slice(s - L, s) === m && v.slice(e, e + L) === m) return replaceRange(s - L, e + L, sel, s - L, s - L + sel.length);
    const t = sel || placeholder;
    replaceRange(s, e, m + t + m, s + L, s + L + t.length);
  }

  function lineRange() {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const ls = v.lastIndexOf('\n', s - 1) + 1;
    let le = v.indexOf('\n', e > s && v[e - 1] === '\n' ? e - 1 : e);
    if (le < 0) le = v.length;
    return { ls, le, text: v.slice(ls, le) };
  }
  function mapLines(fn) {
    const r = lineRange();
    const out = fn(r.text.split('\n')).join('\n');
    replaceRange(r.ls, r.le, out, r.ls, r.ls + out.length);
  }

  function heading(n) {
    const pre = '#'.repeat(n) + ' ';
    mapLines((ls) => {
      const all = ls.filter((l) => l.trim()).every((l) => l.startsWith(pre));
      return ls.map((l) => (!l.trim() ? l : all ? l.slice(pre.length) : pre + l.replace(/^#{1,6}\s+/, '')));
    });
  }
  function bullets() {
    const re = /^\s*[-*+]\s+/;
    mapLines((ls) => {
      const all = ls.filter((l) => l.trim()).every((l) => re.test(l));
      return ls.map((l) => (!l.trim() ? l : all ? l.replace(re, '') : '- ' + l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')));
    });
  }
  function numbered() {
    const re = /^\s*\d+[.)]\s+/;
    mapLines((ls) => {
      const all = ls.filter((l) => l.trim()).every((l) => re.test(l));
      let n = 0;
      return ls.map((l) => (!l.trim() ? l : all ? l.replace(re, '') : ++n + '. ' + l.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, '')));
    });
  }
  function quote() {
    mapLines((ls) => {
      const all = ls.filter((l) => l.trim()).every((l) => /^>\s?/.test(l));
      return ls.map((l) => (!l.trim() ? l : all ? l.replace(/^>\s?/, '') : '> ' + l));
    });
  }

  /** Inserts a block with blank lines around it. sel = [from, to] offsets inside the block to select. */
  function insertBlock(block, sel) {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
    const before = v.slice(0, s), after = v.slice(e);
    const pre = !before ? '' : before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
    const post = !after ? '\n' : after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n';
    const base = s + pre.length;
    replaceRange(s, e, pre + block + post, sel ? base + sel[0] : base + block.length, sel ? base + sel[1] : undefined);
  }

  function codeTool() {
    const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd, sel = v.slice(s, e);
    if (sel.includes('\n')) return insertBlock('```\n' + sel + '\n```');
    wrapInline('`', 'code');
  }
  function tableTool() {
    const t = '| Column 1 | Column 2 |\n| --- | --- |\n| Text | Text |';
    insertBlock(t, [2, 10]);
  }
  function linkTool() {
    const v = ta.value, sel = v.slice(ta.selectionStart, ta.selectionEnd);
    const isUrl = /^(https?:\/\/|mailto:)\S+$/i.test(sel.trim());
    el.linkText.value = isUrl ? '' : sel;
    el.linkUrl.value = isUrl ? sel.trim() : '';
    el.linkDlg.dataset.range = ta.selectionStart + ':' + ta.selectionEnd;
    el.linkDlg.showModal();
    (el.linkUrl.value ? el.linkText : el.linkUrl).focus();
  }
  el.linkForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const [s, en] = el.linkDlg.dataset.range.split(':').map(Number);
    let url = el.linkUrl.value.trim();
    if (!url) return el.linkUrl.focus();
    if (!/^([a-z][a-z0-9+.-]*:|\/|#|\.{1,2}\/)/i.test(url)) url = 'https://' + url;
    const text = el.linkText.value.trim() || url;
    el.linkDlg.close();
    replaceRange(s, en, '[' + text + '](' + url + ')');
  });
  $('link-cancel').addEventListener('click', () => el.linkDlg.close());

  const I = (d) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>';
  const TOOLS = [
    { label: 'Bold (Ctrl+B)', html: '<span>B</span>', run: () => wrapInline('**', 'bold text') },
    { label: 'Italic (Ctrl+I)', html: '<i>I</i>', run: () => wrapInline('_', 'italic text') },
    { label: 'Strikethrough', html: '<span style="text-decoration:line-through">S</span>', run: () => wrapInline('~~', 'text') },
    'sep',
    { label: 'Heading', html: '<span>H2</span>', run: () => heading(2) },
    { label: 'Subheading', html: '<span>H3</span>', run: () => heading(3) },
    'sep',
    { label: 'Link (Ctrl+K)', html: I('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'), run: linkTool },
    { label: 'Add image', html: I('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-5 4 4 3-3 4 4"/>'), run: () => el.imgInput.click() },
    'sep',
    { label: 'Bulleted list', html: I('<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'), run: bullets },
    { label: 'Numbered list', html: I('<path d="M10 6h10M10 12h10M10 18h10"/><path d="M4 5l1.5-1v4M3.8 12.2c.5-.8 2.2-.7 2.2.4 0 .8-1.6 1.4-2.2 2.4H6M4 17.5h1.6l-1 1.2c.9 0 1.6.4 1.6 1.2 0 1-1.4 1.4-2.3.8"/>'), run: numbered },
    { label: 'Quote', html: I('<path d="M5 18V12a5 5 0 0 1 5-5M13 18v-6a5 5 0 0 1 5-5"/><path d="M5 12h4v6H5zM13 12h4v6h-4z"/>'), run: quote },
    { label: 'Divider line', html: I('<path d="M4 12h16"/><path d="M8 7h8M8 17h8" opacity=".5"/>'), run: () => insertBlock('---') },
    'sep',
    { label: 'Code', html: I('<path d="M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14"/>'), run: codeTool },
    { label: 'Table', html: I('<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 10h18M3 15h18M9 5v14"/>'), run: tableTool },
  ];

  function buildToolbar() {
    el.toolbar.innerHTML = TOOLS.map((t, i) => t === 'sep' ? '<span class="tb__sep" aria-hidden="true"></span>' :
      '<button type="button" class="tb__btn" data-i="' + i + '" title="' + esc(t.label) + '" aria-label="' + esc(t.label) + '">' + t.html + '</button>').join('');
    el.toolbar.addEventListener('mousedown', (e) => { if (e.target.closest('.tb__btn')) e.preventDefault(); }); // keep the text selection
    el.toolbar.addEventListener('click', (e) => {
      const b = e.target.closest('.tb__btn');
      if (b) TOOLS[+b.dataset.i].run();
    });
  }

  ta.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') { e.preventDefault(); wrapInline('**', 'bold text'); }
      else if (k === 'i') { e.preventDefault(); wrapInline('_', 'italic text'); }
      else if (k === 'k') { e.preventDefault(); linkTool(); }
      else if (k === 's') { e.preventDefault(); saveDraft(true); }
      return;
    }
    // Enter inside a list continues the list; Enter on an empty item ends it
    if (e.key === 'Enter' && !e.shiftKey && !mod && ta.selectionStart === ta.selectionEnd) {
      const r = lineRange();
      const m = r.text.match(/^(\s*)([-*+]|(\d+)[.)])\s+(.*)$/);
      if (!m || ta.selectionStart < r.ls + m[1].length + 2) return;
      e.preventDefault();
      if (!m[4].trim()) return replaceRange(r.ls, r.le, '', r.ls, r.ls);
      const marker = m[3] ? (parseInt(m[3], 10) + 1) + '. ' : m[2] + ' ';
      replaceRange(ta.selectionStart, ta.selectionEnd, '\n' + m[1] + marker);
    }
  });

  /* =====================================================================
     Images
     ===================================================================== */
  const fmtKB = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const newId = () => 'i' + Math.random().toString(36).slice(2, 7) + Date.now().toString(36).slice(-3);
  const readAsDataURL = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read the image.')); r.readAsDataURL(blob); });

  async function loadBitmap(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file); } catch (e) {} }
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { URL.revokeObjectURL(url); res(img); };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not open ' + file.name + ' as an image.')); };
      img.src = url;
    });
  }

  async function processImage(file) {
    if (!/^image\//.test(file.type)) throw new Error(file.name + ' is not an image.');
    if (file.size > 20 * 1048576) throw new Error(file.name + ' is larger than 20 MB.');
    let blob = file, mime = file.type;
    if (!/^image\/(gif|svg\+xml)$/.test(file.type)) {
      const bmp = await loadBitmap(file);
      const w0 = bmp.width, h0 = bmp.height;
      const scale = Math.min(1, MAX_SIDE / Math.max(w0, h0));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w0 * scale); canvas.height = Math.round(h0 * scale);
      const ctx = canvas.getContext('2d');
      mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      if (mime === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      let out = await new Promise((r) => canvas.toBlob(r, mime, JPEG_QUALITY));
      if (out && mime === 'image/png' && out.size > 1048576) { // big PNG photo: JPEG is far smaller
        mime = 'image/jpeg';
        ctx.globalCompositeOperation = 'destination-over'; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        out = await new Promise((r) => canvas.toBlob(r, mime, JPEG_QUALITY));
      }
      if (out && (scale < 1 || out.size < file.size || file.type !== mime)) blob = out; else mime = file.type;
    } else if (file.size > 3 * 1048576) throw new Error(file.name + ' is too big for a ' + (file.type.includes('gif') ? 'GIF' : 'vector image') + ' (3 MB maximum).');
    return { blob, mime, dataUri: await readAsDataURL(blob) };
  }

  async function addFiles(fileList, insert) {
    const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg)$/i.test(f.name));
    if (!files.length) return;
    const problems = [];
    for (const f of files) {
      try {
        const { blob, mime, dataUri } = await processImage(f);
        const id = newId();
        images.set(id, { id, name: f.name, mime, size: blob.size, dataUri, blobUrl: URL.createObjectURL(blob) });
        renderImages();
        if (insert !== false) insertBlock('![](img:' + id + ')', [2, 2]);
      } catch (err) { problems.push(err.message); }
    }
    if (problems.length) showBanner('error', 'Some images were not added', problems.join(' '));
    touch();
  }

  function renderImages() {
    const used = new Set(MD.render(ta.value, { resolveImage: () => 'x' }).used);
    el.imgCount.textContent = images.size;
    el.imgList.innerHTML = Array.from(images.values()).map((im) =>
      '<li class="thumb" data-id="' + im.id + '"><img src="' + esc(im.blobUrl) + '" alt="">' +
      '<div class="thumb__info"><div><div class="thumb__name" title="' + esc(im.name) + '">' + esc(im.name) + '</div>' +
      '<div class="thumb__meta">' + fmtKB(im.size) + ' · ' + (used.has(im.id) ? '<span class="thumb__used">in article</span>' : 'not used yet') + '</div></div>' +
      '<div class="thumb__act"><button type="button" data-act="insert">Insert</button><button type="button" class="danger" data-act="remove">Remove</button></div></div></li>').join('');
  }

  el.imgList.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-act]');
    if (!b) return;
    const id = b.closest('.thumb').dataset.id;
    if (b.dataset.act === 'insert') insertBlock('![](img:' + id + ')', [2, 2]);
    else {
      const im = images.get(id);
      if (im) URL.revokeObjectURL(im.blobUrl);
      images.delete(id);
      touch();
    }
    renderImages();
  });
  el.imgInput.addEventListener('change', () => { addFiles(el.imgInput.files); el.imgInput.value = ''; });

  function dragHandlers(target, cls) {
    ['dragenter', 'dragover'].forEach((t) => target.addEventListener(t, (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); target.classList.add(cls); } }));
    ['dragleave', 'drop'].forEach((t) => target.addEventListener(t, () => target.classList.remove(cls)));
    target.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); addFiles(e.dataTransfer.files); } });
  }
  dragHandlers(ta, 'is-drag');
  dragHandlers(el.dropzone, 'is-drag');
  ta.addEventListener('paste', (e) => {
    const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => f.type.startsWith('image/'));
    if (files.length) { e.preventDefault(); addFiles(files); }
  });

  /* =====================================================================
     Article model, template, preview
     ===================================================================== */
  function todayValue() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function dateText(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
    if (!m) return '';
    return new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
  }
  const readTime = (words) => Math.max(1, Math.round(words / 200)) + ' min read';

  function model() {
    return { iso: el.date.value, date: dateText(el.date.value), title: el.title.value.trim(), summary: el.body.value.trim(), link: el.link.value.trim(), md: ta.value };
  }
  function renderArticle(mode) {
    return MD.render(ta.value, { resolveImage: (id) => { const im = images.get(id); return im ? (mode === 'export' ? im.dataUri : im.blobUrl) : null; } });
  }

  function getTemplate() {
    if (!template) {
      template = fetch(TEMPLATE_URL, { cache: 'no-cache' })
        .then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then((t) => { if (!/\{\{CONTENT\}\}/.test(t)) throw new Error('the template has no {{CONTENT}} placeholder'); return t; })
        .catch((e) => { template = null; throw new Error('Could not load assets/news/article-template.html (' + e.message + '). Open this page from your website rather than from a file on your computer.'); });
    }
    return template;
  }

  function fillTemplate(tpl, m, r, robots) {
    const map = {
      TITLE: esc(m.title), DESCRIPTION: esc(m.summary), DATE_ISO: esc(m.iso), DATE_TEXT: esc(m.date),
      READ_TIME: readTime(r.words), ROBOTS: robots, CONTENT: r.html,
    };
    // the explanatory comment at the top of the template is for editors only: leave it out of published articles
    return tpl.replace(/<!--[\s\S]*?-->\s*/, '').replace(/\{\{(\w+)\}\}/g, (all, k) => (k in map ? map[k] : all));
  }

  let previewTimer;
  function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(patchPreview, 220); }

  async function startPreview() {
    try {
      const tpl = await getTemplate();
      const base = new URL(ROOT + 'assets/news/', location.href).href;
      const m = model(), r = renderArticle('preview');
      let html = fillTemplate(tpl, m, r, 'noindex');
      html = html.replace(/<head>/i, '<head><base href="' + base + '">');
      frameReady = false;
      el.frame.onload = () => {
        frameReady = true;
        const doc = el.frame.contentDocument;
        doc.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); }); // links do nothing in the preview
        patchPreview();
      };
      el.previewNote.hidden = true;
      el.frame.srcdoc = html;
    } catch (err) {
      el.previewNote.hidden = false;
      el.previewNote.textContent = err.message;
    }
  }

  function patchPreview() {
    if (!frameReady) return;
    const doc = el.frame.contentDocument;
    if (!doc) return;
    const m = model(), r = renderArticle('preview');
    const set = (sel, html) => { const n = doc.querySelector(sel); if (n && n.innerHTML !== html) n.innerHTML = html; };
    set('[data-article-title]', esc(m.title) || '<span style="opacity:.4">Your headline</span>');
    set('[data-article-lede]', esc(m.summary));
    const lede = doc.querySelector('[data-article-lede]'); if (lede) lede.style.display = m.summary ? '' : 'none';
    set('[data-article-date]', esc(m.date) || '—');
    set('[data-article-read]', readTime(r.words));
    set('[data-article-content]', r.html || '<p style="color:#8a93a3">Start writing to see your article here.</p>');
  }

  /* =====================================================================
     Checks · validation
     ===================================================================== */
  const LINK_RE = /^assets\/news\/[A-Za-z0-9_-]+\.html$/;

  function payloadSizeMB() {
    const r = renderArticle('export');
    let bytes = r.html.length + ta.value.length + el.body.value.length + 6000;
    return bytes / 1048576;
  }

  function validate() {
    const m = model(), r = renderArticle('export');
    const list = [];
    const add = (ok, good, bad, field) => list.push({ ok, text: ok ? good : bad, field });
    add(!!m.date, 'Date: ' + m.date, 'Choose a date', el.date);
    add(!!m.title, 'Headline added', 'Add a headline', el.title);
    add(!!m.summary, 'Summary added', 'Add a short summary for the news card', el.body);
    add(m.md.trim().length > 0, 'Article text added (' + r.words + ' words)', 'Write the article text', ta);
    add(!r.missing.length, images.size ? 'All images found' : 'Images (none added)', 'An image in the article was removed. Re-add it or delete its ![ ]( ) line', ta);
    add(!m.link || LINK_RE.test(m.link), m.link ? 'Replacing ' + m.link : 'New article (file name chosen automatically)', 'Link must look like assets/news/newsC.html', el.link);
    const mb = payloadSizeMB();
    add(mb < MAX_MB, mb > WARN_MB ? 'Article size: ' + mb.toFixed(1) + ' MB (large, may be slow)' : 'Article size: ' + mb.toFixed(1) + ' MB', 'Too large to send (' + mb.toFixed(1) + ' MB). Remove or shrink some images', ta);
    add(endpointReady(), 'Publishing server connected', 'Paste your Web App URL into ENDPOINT_URL in js/admin.js', null);
    return list;
  }

  function renderChecks() {
    const list = validate();
    el.checks.innerHTML = list.map((c) => '<li class="' + (c.ok ? 'is-ok' : 'is-bad') + '">' + esc(c.text) + '</li>').join('');
    return list;
  }

  function markInvalid(list) {
    [el.date, el.title, el.body, el.link].forEach((f) => f.removeAttribute('aria-invalid'));
    list.filter((c) => !c.ok && c.field && c.field !== ta).forEach((c) => c.field.setAttribute('aria-invalid', 'true'));
  }

  /* =====================================================================
     Banner
     ===================================================================== */
  function showBanner(kind, title, text, rows, box) {
    box = box || el.banner;
    box.innerHTML =
      '<div class="banner banner--' + kind + '" role="' + (kind === 'error' ? 'alert' : 'status') + '">' +
      '<button class="banner__x" type="button" aria-label="Dismiss">×</button>' +
      '<div class="banner__title">' + esc(title) + '</div>' + (text ? '<div>' + (text.startsWith('<') ? text : esc(text)) + '</div>' : '') +
      (rows ? '<div class="banner__row">' + rows + '</div>' : '') + '</div>';
    qs('.banner__x', box).addEventListener('click', () => { box.innerHTML = ''; });
    box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  /* =====================================================================
     Publish
     ===================================================================== */
  function setBusy(on) {
    busy = on;
    el.publishBtn.disabled = on;
    el.publishBtn.classList.toggle('is-busy', on);
    el.publishLabel.textContent = on ? 'Publishing…' : 'Publish article';
  }

  el.publishBtn.addEventListener('click', () => {
    if (busy) return;
    const list = renderChecks();
    markInvalid(list);
    const bad = list.find((c) => !c.ok);
    if (bad) {
      showBanner('error', 'Almost there', bad.text + '.');
      if (bad.field) { bad.field.scrollIntoView({ behavior: 'smooth', block: 'center' }); bad.field.focus({ preventScroll: true }); }
      return;
    }
    const m = model();
    const confirmHtml =
      '<p><strong>' + esc(m.title) + '</strong></p><p>' + esc(m.date) + '</p>' +
      '<p>' + (m.link ? 'This will <strong>replace</strong> <code>' + esc(m.link) + '</code>.' : 'This will create a <strong>new article</strong> and add it to the news list.') +
      ' It is saved to the website’s GitHub repository and goes live as soon as the site updates.</p>';
    askConfirm('Publish this article?', confirmHtml, 'Publish now').then((ok) => { if (ok) publish(); });
  });

  /** One confirm dialog for every "are you sure?": resolves true on OK, false on Cancel / Esc. */
  let confirmResolve = null;
  function askConfirm(title, html, okLabel) {
    $('confirm-title').textContent = title;
    el.confirmText.innerHTML = html;
    $('confirm-ok').textContent = okLabel || 'OK';
    el.confirmDlg.showModal();
    return new Promise((res) => { confirmResolve = res; });
  }
  function settleConfirm(v) { if (confirmResolve) { const r = confirmResolve; confirmResolve = null; r(v); } }
  $('confirm-cancel').addEventListener('click', () => { el.confirmDlg.close(); settleConfirm(false); });
  $('confirm-ok').addEventListener('click', () => { el.confirmDlg.close(); settleConfirm(true); });
  el.confirmDlg.addEventListener('close', () => settleConfirm(false));

  async function publish() {
    setBusy(true);
    el.banner.innerHTML = '';
    try {
      const m = model();
      const tpl = await getTemplate();
      const htmlContent = fillTemplate(tpl, m, renderArticle('export'), 'index, follow');
      const payload = { passcode: getPass(), date: m.date, title: m.title, body: m.summary, link: m.link, htmlContent };
      const res = await callServer(payload, 120000);

      if (res && res.ok) {
        if (res.link) el.link.value = res.link;            // later edits will update the same file
        saveDraft(true);
        const sha = String(res.commitSha || '');
        showBanner('ok', 'Article ' + (res.action === 'updated' ? 'updated' : 'published') + ' successfully',
          'It can take a minute or two for the live site to refresh.',
          '<span>File: <code>' + esc(res.link || '') + '</code></span>' +
          (sha ? '<span>Commit: <code title="' + esc(sha) + '">' + esc(sha.slice(0, 7)) + '</code> <button type="button" class="linkish" data-copy="' + esc(sha) + '">Copy</button></span>' : '') +
          (res.published ? '<span>Time: ' + esc(res.published) + '</span>' : '') +
          (res.link ? '<span><a href="' + esc(ROOT + res.link) + '" target="_blank" rel="noopener">View article</a></span>' : ''));
        const cp = qs('[data-copy]', el.banner);
        if (cp) cp.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copy); cp.textContent = 'Copied'; });
      } else {
        const msg = (res && res.error) || 'The server did not accept the article.';
        showBanner('error', 'Not published', msg + ' Your draft is still here, nothing was lost.');
        if (/passcode|unauthori|forbidden/i.test(msg)) lock('Your session was not accepted. Enter the passcode again. Your draft is kept.');
      }
    } catch (err) {
      showBanner('error', 'Not published', err.message + ' Your draft is still here, nothing was lost.');
    } finally { setBusy(false); }
  }

  /* =====================================================================
     Draft (saved only in this browser, never the passcode)
     ===================================================================== */
  let saveTimer;
  function touch() { clearTimeout(saveTimer); saveTimer = setTimeout(() => saveDraft(false), 700); renderChecks(); schedulePreview(); renderImages(); }

  function saveDraft(manual) {
    const m = model();
    const base = { date: el.date.value, title: el.title.value, body: el.body.value, link: el.link.value, md: ta.value };
    const full = Object.assign({}, base, { images: Array.from(images.values()).map((i) => ({ id: i.id, name: i.name, mime: i.mime, dataUri: i.dataUri })) });
    let note = 'Draft saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(full)); }
    catch (e) {
      try { localStorage.setItem(DRAFT_KEY, JSON.stringify(Object.assign({}, base, { images: [] }))); note += ' (text only: images are too big to keep)'; }
      catch (e2) { note = 'Could not save the draft in this browser'; }
    }
    el.draftState.textContent = note;
    return m;
  }

  async function restoreDraft() {
    let d;
    try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { d = null; }
    if (!d || !(d.title || d.md || d.body)) return false;
    el.date.value = d.date || todayValue(); el.title.value = d.title || ''; el.body.value = d.body || ''; el.link.value = d.link || ''; ta.value = d.md || '';
    for (const im of d.images || []) {
      try {
        const blob = await (await fetch(im.dataUri)).blob();
        images.set(im.id, { id: im.id, name: im.name, mime: im.mime, size: blob.size, dataUri: im.dataUri, blobUrl: URL.createObjectURL(blob) });
      } catch (e) {}
    }
    return true;
  }

  function resetEditor() {
    images.forEach((i) => URL.revokeObjectURL(i.blobUrl));
    images.clear();
    el.date.value = todayValue(); el.title.value = ''; el.body.value = ''; el.link.value = ''; ta.value = '';
    try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
    el.draftState.textContent = 'Draft not saved yet';
    el.banner.innerHTML = '';
    el.bodyCount.textContent = '0';
    touch();
  }
  el.newBtn.addEventListener('click', () => {
    if ((el.title.value || el.body.value || ta.value) && !confirm('Start a new article? The current draft will be cleared from this browser.')) return;
    resetEditor();
  });

  /* =====================================================================
     Studio setup
     ===================================================================== */
  function setView(v) {
    el.workspace.dataset.view = v;
    qsa('button', el.viewSeg).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)));
    if (v !== 'write') schedulePreview();
  }
  el.viewSeg.addEventListener('click', (e) => { const b = e.target.closest('button[data-view]'); if (b) setView(b.dataset.view); });
  el.deviceSeg.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-device]');
    if (!b) return;
    el.previewPane.dataset.device = b.dataset.device;
    qsa('button', el.deviceSeg).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  });

  async function initStudio() {
    if (studioReady) return;
    studioReady = true;
    buildToolbar();
    el.date.value = todayValue();
    const restored = await restoreDraft();
    el.bodyCount.textContent = el.body.value.length;
    setView(window.matchMedia('(min-width: 900px)').matches ? 'split' : 'write');
    ['input', 'change'].forEach((t) => [el.date, el.title, el.body, el.link, ta].forEach((f) => f.addEventListener(t, () => { el.bodyCount.textContent = el.body.value.length; touch(); })));
    renderImages();
    renderChecks();
    startPreview();
    initTabs();
    if (restored) {
      el.draftState.textContent = 'Draft restored';
      showBanner('info', 'Your previous draft was restored', 'It was kept in this browser. Use “New article” to start fresh.');
    }
  }

  /* =====================================================================
     TABS  ·  News Publisher | Announcement Popup
     ===================================================================== */
  const tabBtn = { news: $('tab-news'), announce: $('tab-announce') };
  const tabPanel = { news: $('panel-news'), announce: $('panel-announce') };

  function setTab(name, focus) {
    if (!tabPanel[name]) name = 'news';
    Object.keys(tabBtn).forEach((k) => {
      const on = k === name;
      tabBtn[k].setAttribute('aria-selected', String(on));
      tabBtn[k].tabIndex = on ? 0 : -1;
      tabPanel[k].hidden = !on;
    });
    if (focus) tabBtn[name].focus();
    try { history.replaceState(null, '', name === 'announce' ? '#announcement' : location.pathname + location.search); } catch (e) {}
    if (name === 'announce') annOpenTab(); else schedulePreview();
  }
  let tabsReady = false;
  function initTabs() {
    if (!tabsReady) {
      tabsReady = true;
      Object.keys(tabBtn).forEach((k) => tabBtn[k].addEventListener('click', () => setTab(k)));
      $('tabs').addEventListener('keydown', (e) => {
        const keys = Object.keys(tabBtn), i = keys.indexOf(Object.keys(tabBtn).find((k) => tabBtn[k] === document.activeElement));
        if (i < 0) return;
        let n = null;
        if (e.key === 'ArrowRight') n = (i + 1) % keys.length;
        else if (e.key === 'ArrowLeft') n = (i + keys.length - 1) % keys.length;
        else if (e.key === 'Home') n = 0;
        else if (e.key === 'End') n = keys.length - 1;
        if (n !== null) { e.preventDefault(); setTab(keys[n], true); }
      });
    }
    setTab(location.hash === '#announcement' ? 'announce' : 'news');
  }

  /* =====================================================================
     ANNOUNCEMENT POPUP MANAGER
     ===================================================================== */
  const A = {
    enabled: $('a-enabled'), enabledText: $('a-enabled-text'), title: $('a-title'), titleCount: $('a-title-count'),
    message: $('a-message'), msgCount: $('a-msg-count'), btnText: $('a-btn-text'), btnLink: $('a-btn-link'),
    freq: $('a-frequency'), freqHint: $('a-freq-hint'), expires: $('a-expires'), expClear: $('a-exp-clear'),
    save: $('ann-save'), saveLabel: $('ann-save-label'), checks: $('ann-checks'), banner: $('ann-banner'),
    live: $('ann-live'), liveText: $('ann-live-text'), reload: $('ann-reload'),
    stage: $('ann-stage'), frame: $('ann-frame'), canvas: $('ann-canvas'), device: $('ann-device'), replay: $('ann-replay'), note: $('ann-prev-note'),
  };
  const ANN_TYPE_NAMES = ['Advisory', 'Event', 'Urgent', 'Notice'];
  const FREQS = ['once_per_id', 'once_per_session', 'always'];
  const FREQ_HINT = {
    once_per_id: 'Each visitor sees it one time. Saving a new announcement shows it again to everyone.',
    once_per_session: 'Visitors see it once per visit: again after they close the browser tab and come back.',
    always: 'It appears on every page load. Best kept for short, urgent notices.',
  };
  let annBound = false, annDirty = false, annLive = null, annCtrl = null, annSaving = false, annTimer;

  const annTypeValue = () => (qs('input[name="a-type"]:checked') || {}).value || 'Advisory';

  function annModel() {
    return {
      enabled: A.enabled.checked,
      type: annTypeValue(),
      title: A.title.value.trim(),
      message: A.message.value.trim(),
      buttonText: A.btnText.value.trim(),
      buttonLink: A.btnLink.value.trim(),
      frequency: A.freq.value,
      expiresAt: A.expires.value,
    };
  }

  function annFill(a) {
    a = a || {};
    A.enabled.checked = a.enabled === true;
    const t = ANN_TYPE_NAMES.find((x) => x.toLowerCase() === String(a.type || '').toLowerCase()) || 'Advisory';
    qsa('input[name="a-type"]').forEach((r) => { r.checked = r.value === t; });
    A.title.value = String(a.title || '');
    A.message.value = String(a.message || '');
    A.btnText.value = String(a.buttonText || '');
    A.btnLink.value = String(a.buttonLink || '');
    A.freq.value = FREQS.includes(a.frequency) ? a.frequency : 'once_per_id';
    A.expires.value = /^\d{4}-\d{2}-\d{2}$/.test(String(a.expiresAt || '')) ? a.expiresAt : '';
  }

  function annUi() {
    A.titleCount.textContent = A.title.value.length;
    A.msgCount.textContent = A.message.value.length;
    A.enabledText.textContent = A.enabled.checked ? 'On. Visitors will see it' + (A.expires.value ? ' until ' + A.expires.value + '.' : '.') : 'Off. Visitors will not see it.';
    A.freqHint.textContent = FREQ_HINT[A.freq.value] || '';
  }

  const stamp = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()); };

  function annShowLive(extra) {
    if (!annLive || !annLive.found) {
      A.live.dataset.state = 'none';
      A.liveText.textContent = annLive && annLive.error ? 'Could not read the live settings, so the form starts blank.' : 'No announcement has been published yet. The popup is off.';
      return;
    }
    const a = annLive.data, live = S.announcement.isLive(a);
    const expired = a.enabled === true && !live && (a.title || a.message);
    A.live.dataset.state = live ? 'on' : expired ? 'expired' : 'off';
    let t = live ? 'Live now: ' + (a.type || 'Notice') + ' “' + (a.title || '') + '”' + (a.expiresAt ? ', until ' + a.expiresAt : '') + '.'
      : expired ? 'Expired on ' + a.expiresAt + '. Visitors no longer see it.' : 'The popup is switched off on the website.';
    const when = a.updatedAt || a.published;
    if (when) t += ' Last saved ' + when + '.';
    A.liveText.textContent = t + (extra ? ' ' + extra : '');
  }

  async function annFetchLive() {
    try {
      const r = await fetch(ROOT + 'assets/data/announcement.json?t=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return { found: false };
      const j = await r.json();
      return { found: true, data: j && typeof j === 'object' ? j : {} };
    } catch (e) { return { found: false, error: true }; }
  }

  async function annLoad(force) {
    annLive = await annFetchLive();
    if (force || !annDirty) { annFill(annLive.found ? annLive.data : {}); annDirty = false; }
    annShowLive(annDirty ? 'You have unsaved changes (use “Reload live settings” to discard them).' : '');
    annUi(); annChecks(); annPreview();
  }

  /** Sizes the virtual screen (700px desktop / 390px phone) and scales it to fit the column. */
  function annFit() {
    const phone = A.frame.dataset.device === 'phone';
    const cw = phone ? 390 : 700, ch = phone ? 640 : 470;
    const avail = A.frame.parentElement.clientWidth;
    if (!avail) return;
    const k = Math.min(1, avail / cw);
    A.canvas.style.width = cw + 'px';
    A.canvas.style.height = ch + 'px';
    A.canvas.style.transform = 'scale(' + k + ')';
    A.frame.style.width = Math.round(cw * k) + 2 + 'px';
    A.frame.style.height = Math.round(ch * k) + 2 + 'px';
  }

  function annOpenTab() {
    if (!annBound) {
      annBound = true;
      if ('ResizeObserver' in window) new ResizeObserver(annFit).observe(A.frame.parentElement);
      window.addEventListener('resize', annFit);
      [A.enabled, A.title, A.message, A.btnText, A.btnLink, A.freq, A.expires].forEach((f) => { f.addEventListener('input', annEdited); f.addEventListener('change', annEdited); });
      qsa('input[name="a-type"]').forEach((r) => r.addEventListener('change', annEdited));
      A.expClear.addEventListener('click', () => { A.expires.value = ''; annEdited(); });
      A.reload.addEventListener('click', () => annLoad(true));
      A.replay.addEventListener('click', annPreview);
      A.device.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-device]');
        if (!b) return;
        A.frame.dataset.device = b.dataset.device;
        qsa('button', A.device).forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        annFit();
        annPreview();
      });
      A.save.addEventListener('click', annSave);
    }
    annFit();
    annLoad(false);
  }

  function annEdited() {
    annDirty = true;
    annUi();
    annChecks();
    clearTimeout(annTimer);
    annTimer = setTimeout(annPreview, 200);
  }

  /** The preview uses the very same popup code as the public site, so what you see is what visitors get. */
  function annPreview() {
    if (annCtrl) { annCtrl.destroy(); annCtrl = null; }
    const m = annModel();
    const shown = Object.assign({}, m, {
      enabled: true,
      title: m.title || 'Your title appears here',
      message: m.message || 'Your message appears here. You can use **bold**, _italic_ and [links](https://example.com).',
    });
    annCtrl = S.announcement.open(shown, { container: A.stage, preview: true });
    A.note.textContent = m.enabled ? '' : 'The popup is switched off, so visitors will not see this yet.';
  }

  function validLink(v) {
    if (/\s/.test(v)) return false;
    if (/^[a-z][a-z0-9+.-]*:/i.test(v)) return /^(https?|mailto|tel):/i.test(v);
    return true;
  }

  function annChecks() {
    const m = annModel(), list = [];
    const add = (ok, good, bad, field) => list.push({ ok, text: ok ? good : bad, field });
    if (m.enabled) {
      add(!!m.title, 'Title added', 'Add a title', A.title);
      add(!!m.message, 'Message added', 'Add a message', A.message);
    } else list.push({ ok: true, text: 'Popup is switched off. Visitors will see nothing.' });
    if (m.buttonText || m.buttonLink) {
      add(!!(m.buttonText && m.buttonLink), 'Button text and link added', 'A button needs both text and a link', m.buttonText ? A.btnLink : A.btnText);
      if (m.buttonLink) add(validLink(m.buttonLink), 'Button link looks valid', 'Button link must start with https://, mailto: or tel:, or be a page on the site such as documents.html', A.btnLink);
    } else list.push({ ok: true, text: 'No button' });
    if (m.expiresAt) {
      const past = m.expiresAt < todayValue();
      add(!(past && m.enabled), 'Shows until ' + m.expiresAt, 'The last day is already past, so the popup would never show', A.expires);
    } else list.push({ ok: true, text: 'No end date (stays until you switch it off)' });
    add(endpointReady(), 'Publishing server connected', 'Paste your Web App URL into ENDPOINT_URL in js/admin.js', null);
    A.checks.innerHTML = list.map((c) => '<li class="' + (c.ok ? 'is-ok' : 'is-bad') + '">' + esc(c.text) + '</li>').join('');
    [A.title, A.message, A.btnText, A.btnLink, A.expires].forEach((f) => f.removeAttribute('aria-invalid'));
    return list;
  }

  async function annSave() {
    if (annSaving) return;
    const list = annChecks();
    const bad = list.find((c) => !c.ok);
    if (bad) {
      if (bad.field) bad.field.setAttribute('aria-invalid', 'true');
      showBanner('error', 'Almost there', bad.text + '.', null, A.banner);
      if (bad.field) bad.field.focus({ preventScroll: true });
      return;
    }
    const m = annModel();
    const ok = await askConfirm(
      m.enabled ? 'Save and show this popup?' : 'Switch the popup off?',
      m.enabled
        ? '<p><strong>' + esc(m.type) + ': ' + esc(m.title) + '</strong></p><p>Visitors will see it ' + esc(FREQ_HINT[m.frequency].charAt(0).toLowerCase() + FREQ_HINT[m.frequency].slice(1)) + (m.expiresAt ? ' It stops showing after ' + esc(m.expiresAt) + '.' : '') + '</p><p>It is saved to the website’s GitHub repository.</p>'
        : '<p>The settings are saved and the popup is hidden from everyone.</p>',
      m.enabled ? 'Save announcement' : 'Save');
    if (!ok) return;

    annSaving = true;
    A.save.disabled = true; A.save.classList.add('is-busy'); A.saveLabel.textContent = 'Saving…';
    A.banner.innerHTML = '';
    try {
      const res = await callServer({
        action: 'announcement',
        passcode: getPass(),
        announcement: {
          enabled: m.enabled, type: m.type, title: m.title, message: m.message,
          buttonText: m.buttonText, buttonLink: m.buttonLink, frequency: m.frequency, expiresAt: m.expiresAt,
        },
      }, 60000);

      if (res && res.ok) {
        const sha = String(res.commitSha || ''), when = res.published || res.updatedAt || res.timestamp || stamp();
        annDirty = false;
        annLive = { found: true, data: Object.assign({}, m, { id: res.id, updatedAt: when }) };
        annShowLive('Saved just now. Visitors see the change once the website finishes updating.');
        showBanner('ok', m.enabled ? 'Announcement saved and switched on' : 'Announcement saved and switched off',
          'It can take a minute or two for the live site to refresh.',
          '<span>File: <code>assets/data/announcement.json</code></span>' +
          (sha ? '<span>Commit: <code title="' + esc(sha) + '">' + esc(sha.slice(0, 7)) + '</code> <button type="button" class="linkish" data-copy="' + esc(sha) + '">Copy</button></span>' : '') +
          '<span>Time: ' + esc(when) + '</span>', A.banner);
        const cp = qs('[data-copy]', A.banner);
        if (cp) cp.addEventListener('click', () => { navigator.clipboard && navigator.clipboard.writeText(cp.dataset.copy); cp.textContent = 'Copied'; });
      } else {
        const msg = (res && res.error) || 'The server did not accept the announcement.';
        showBanner('error', 'Not saved', msg + ' Your changes are still here, nothing was lost.', null, A.banner);
        if (/passcode|unauthori|forbidden/i.test(msg)) lock('Your session was not accepted. Enter the passcode again. Your changes are kept.');
      }
    } catch (err) {
      showBanner('error', 'Not saved', err.message + ' Your changes are still here, nothing was lost.', null, A.banner);
    } finally {
      annSaving = false;
      A.save.disabled = false; A.save.classList.remove('is-busy'); A.saveLabel.textContent = 'Save Announcement';
    }
  }

  /* =====================================================================
     Boot: if this tab already has a verified passcode, re-check it with the server
     ===================================================================== */
  (async function boot() {
    if (!endpointReady()) return showGate();
    const saved = getPass();
    if (!saved) return showGate();
    el.gateMsg.textContent = 'Checking your session…';
    el.gateBtn.disabled = true;
    const r = await verify(saved);
    if (r.ok) return unlock(saved);
    if (r.network) { showGate(r.error); return; }
    lock('Your session has ended. Enter the passcode again.');
  })();
})();
