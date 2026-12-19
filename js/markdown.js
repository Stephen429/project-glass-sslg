/* ==========================================================================
   SSLG · markdown.js
   A small, safe Markdown -> HTML converter used by the news publisher.

   • Raw HTML typed into the article is ESCAPED, never executed.
   • Links / image sources are checked (no javascript: addresses).
   • Supported: # headings ("#" and "##" both become h2, "###" h3, "####" h4),
     **bold**, _italic_ / *italic*, ~~strike~~, `code`, ``` code blocks ```,
     [links](url), ![caption](image), - / 1. lists (nested by indenting),
     > quotes, --- rules, | tables |, auto-linked web addresses.
   • A line that contains only an image becomes <figure> with its text as the caption.
   • Uploaded images are written as ![caption](img:ID); the caller says what ID means.

   GlassMarkdown.render(markdown, { resolveImage(id) -> url | null })
     -> { html, missing: [ids], used: [ids], words }
   ========================================================================== */
(function (root) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function safeHref(u) {
    u = String(u || '').trim();
    if (!u) return '#';
    if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
    if (/^(#|\/|\.{1,2}\/)/.test(u)) return u;
    return /^[a-z][a-z0-9+.-]*:/i.test(u) ? '#' : u; // relative paths ok, unknown schemes not
  }
  function safeSrc(u) {
    u = String(u || '').trim();
    if (/^data:image\/(png|jpe?g|gif|webp|svg\+xml);base64,[a-z0-9+/=\s]+$/i.test(u)) return u;
    if (/^https?:/i.test(u) || /^(\/|\.{1,2}\/)/.test(u) || !/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
    return '';
  }

  const LI = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
  const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+-]*)\s*$/;
  const HR = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
  const ATX = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/;
  const QUOTE = /^ {0,3}>\s?/;
  const TABLE_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  const IMG_ONLY = /^!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)$/;
  const blank = (l) => /^\s*$/.test(l);

  function resolveSrc(src, ctx) {
    const m = /^img:([\w-]+)$/.exec(src);
    if (m) {
      ctx.used.add(m[1]);
      const url = ctx.resolve(m[1]);
      if (!url) { ctx.missing.add(m[1]); return null; }
      return url;
    }
    return safeSrc(src) || null;
  }
  const missing = '<span class="md-missing">Image not found</span>';

  /* ---------- inline ---------- */
  function inline(text, ctx, noLinks, store) {
    const top = !store;
    store = store || [];
    const keep = (h) => { store.push(h); return '\u0000' + (store.length - 1) + '\u0000'; };
    let s = String(text);

    s = s.replace(/\\([\\`*_{}\[\]()#+\-.!~|>])/g, (m, c) => keep(esc(c)));
    s = s.replace(/`([^`\n]+)`/g, (m, c) => keep('<code>' + esc(c) + '</code>'));
    s = s.replace(/!\[([^\]]*)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)/g, (m, alt, src, title) => {
      const url = resolveSrc(src, ctx);
      return keep(url ? '<img src="' + esc(url) + '" alt="' + esc(alt) + '"' + (title ? ' title="' + esc(title) + '"' : '') + ' loading="lazy" decoding="async">' : missing);
    });
    if (!noLinks) {
      s = s.replace(/\[([^\]]+)\]\(\s*([^)\s]+)(?:\s+"([^"]*)")?\s*\)/g, (m, t, u, title) => {
        const href = safeHref(u);
        const ext = /^https?:/i.test(href);
        return keep('<a href="' + esc(href) + '"' + (title ? ' title="' + esc(title) + '"' : '') + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + inline(t, ctx, true, store) + '</a>');
      });
      const auto = (u) => '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a>';
      s = s.replace(/<(https?:\/\/[^\s<>]+)>/g, (m, u) => keep(auto(u)));
      s = s.replace(/(^|[\s(])(https?:\/\/[^\s<>"']*[^\s<>"'.,;:!?)\]])/g, (m, pre, u) => pre + keep(auto(u)));
    }

    s = esc(s);
    s = s
      .replace(/\*\*\*([^\s*][\s\S]*?[^\s*]|[^\s*])\*\*\*/g, '<strong><em>$1</em></strong>')
      .replace(/\*\*([^\s*][\s\S]*?[^\s*]|[^\s*])\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[^\w])__([^\s_][\s\S]*?[^\s_]|[^\s_])__(?!\w)/g, '$1<strong>$2</strong>')
      .replace(/\*([^\s*][\s\S]*?[^\s*]|[^\s*])\*/g, '<em>$1</em>')
      .replace(/(^|[^\w])_([^\s_][\s\S]*?[^\s_]|[^\s_])_(?!\w)/g, '$1<em>$2</em>')
      .replace(/~~([^\s~][\s\S]*?[^\s~]|[^\s~])~~/g, '<del>$1</del>')
      .replace(/ {2,}\n|\\\n/g, '<br>')
      .replace(/\n/g, '<br>');

    if (!top) return s;
    for (let g = 0; g < 10 && /\u0000\d+\u0000/.test(s); g++) s = s.replace(/\u0000(\d+)\u0000/g, (m, n) => store[n]);
    return s;
  }

  /* ---------- lists ---------- */
  function buildList(items, ctx) {
    let html = '';
    const st = [];
    items.forEach((it) => {
      const tag = it.ordered ? 'ol' : 'ul';
      while (st.length && it.indent < st[st.length - 1].indent) html += '</li></' + st.pop().tag + '>';
      const top = st[st.length - 1];
      if (!top || it.indent > top.indent) {
        html += '<' + tag + (it.ordered && it.start !== 1 ? ' start="' + it.start + '"' : '') + '>';
        st.push({ indent: it.indent, tag });
      } else {
        html += '</li>';
        if (top.tag !== tag) { html += '</' + top.tag + '><' + tag + '>'; top.tag = tag; }
      }
      html += '<li>' + inline(it.text, ctx);
    });
    while (st.length) html += '</li></' + st.pop().tag + '>';
    return html;
  }

  function list(lines, i, ctx) {
    const items = [];
    while (i < lines.length) {
      const m = lines[i].match(LI);
      if (m) { items.push({ indent: m[1].length, ordered: /\d/.test(m[2]), start: parseInt(m[2], 10) || 1, text: m[3] }); i++; continue; }
      if (items.length && /^\s{2,}\S/.test(lines[i]) && !FENCE.test(lines[i])) { items[items.length - 1].text += '\n' + lines[i].trim(); i++; continue; }
      if (blank(lines[i]) && i + 1 < lines.length && LI.test(lines[i + 1])) { i++; continue; }
      break;
    }
    return { html: buildList(items, ctx), next: i };
  }

  /* ---------- blocks ---------- */
  function blocks(lines, ctx) {
    const out = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (blank(line)) { i++; continue; }
      let m;

      if ((m = line.match(FENCE))) {
        const ch = m[1][0], len = m[1].length, lang = m[2];
        const close = new RegExp('^ {0,3}' + (ch === '`' ? '`' : '~') + '{' + len + ',}\\s*$');
        const buf = [];
        i++;
        while (i < lines.length && !close.test(lines[i])) buf.push(lines[i++]);
        i++;
        out.push('<pre><code' + (lang ? ' class="language-' + esc(lang) + '"' : '') + '>' + esc(buf.join('\n')) + '</code></pre>');
        continue;
      }
      if (HR.test(line)) { out.push('<hr>'); i++; continue; }
      if ((m = line.match(ATX))) {
        const lvl = Math.min(5, Math.max(2, m[1].length));
        out.push('<h' + lvl + '>' + inline(m[2], ctx) + '</h' + lvl + '>');
        i++;
        continue;
      }
      if (QUOTE.test(line)) {
        const buf = [];
        while (i < lines.length && QUOTE.test(lines[i])) buf.push(lines[i++].replace(QUOTE, ''));
        out.push('<blockquote>' + blocks(buf, ctx) + '</blockquote>');
        continue;
      }
      if (line.includes('|') && i + 1 < lines.length && lines[i + 1].includes('-') && TABLE_SEP.test(lines[i + 1])) {
        const cells = (r) => r.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
        const head = cells(line);
        const al = cells(lines[i + 1]).map((c) => (/^:-+:$/.test(c) ? 'center' : /-+:$/.test(c) ? 'right' : /^:-+/.test(c) ? 'left' : ''));
        const cell = (tag, c, k) => '<' + tag + (al[k] ? ' style="text-align:' + al[k] + '"' : '') + '>' + inline(c, ctx) + '</' + tag + '>';
        i += 2;
        const body = [];
        while (i < lines.length && !blank(lines[i]) && lines[i].includes('|')) body.push(cells(lines[i++]));
        out.push('<div class="table-wrap"><table><thead><tr>' + head.map((c, k) => cell('th', c, k)).join('') + '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + head.map((_, k) => cell('td', r[k] || '', k)).join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if (LI.test(line)) { const r = list(lines, i, ctx); out.push(r.html); i = r.next; continue; }

      const buf = [line];
      i++;
      while (i < lines.length && !blank(lines[i]) && !FENCE.test(lines[i]) && !HR.test(lines[i]) && !ATX.test(lines[i]) && !QUOTE.test(lines[i]) && !LI.test(lines[i])) buf.push(lines[i++]);
      const joined = buf.join('\n').trim();
      const im = joined.match(IMG_ONLY);
      if (im) {
        const url = resolveSrc(im[2], ctx);
        out.push(url
          ? '<figure><img src="' + esc(url) + '" alt="' + esc(im[1]) + '" loading="lazy" decoding="async">' + (im[1].trim() ? '<figcaption>' + esc(im[1]) + '</figcaption>' : '') + '</figure>'
          : '<p>' + missing + '</p>');
      } else out.push('<p>' + inline(joined, ctx) + '</p>');
    }
    return out.join('\n');
  }

  function render(src, opts) {
    opts = opts || {};
    const ctx = { resolve: opts.resolveImage || (() => null), missing: new Set(), used: new Set() };
    const text = String(src || '').replace(/\r\n?/g, '\n').replace(/\t/g, '    ');
    const html = blocks(text.split('\n'), ctx);
    const words = text.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/[#>*_`~|\[\]()\-]/g, ' ').split(/\s+/).filter(Boolean).length;
    return { html, missing: Array.from(ctx.missing), used: Array.from(ctx.used), words };
  }

  root.GlassMarkdown = { render, esc };
})(window);
