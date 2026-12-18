/* ==========================================================================
   SSLG · documents.js     (needs main.js loaded first)

   Reads the DOCS tab:
     id | title | type | date | file_url | published (optional)
       type      resolutions / proposals / minutes / reports
       file_url  Google Drive link (share as "Anyone with the link") — opens in the
                 in-page viewer with Open + Download buttons. Any other link opens in a new tab.
   CONFIG (optional):  docs_page_size  rows per page, default 10

   The address keeps your filters, so a view can be shared or bookmarked:
     documents.html?type=resolutions&q=election&year=2026&sort=old&page=2
   Preview with sample rows:  documents.html?demo=1
   ========================================================================== */
(function () {
  'use strict';

  const S = window.SSLG;
  const { qs, qsa, esc, safeUrl, driveId, formatDate, parseDate, pick, isPublished, state,
          fetchSheet, getConfig, DEMO, useSamples } = S;

  const TYPES = [
    { key: 'all', label: 'All', match: '' },
    { key: 'resolutions', label: 'Resolutions', match: 'resolution' },
    { key: 'proposals', label: 'Proposals', match: 'proposal' },
    { key: 'minutes', label: 'Minutes', match: 'minute' },
    { key: 'reports', label: 'Reports', match: 'report' },
  ];

  const els = {
    tabs: qs('#doc-tabs'), search: qs('#doc-search'), year: qs('#doc-year'), sort: qs('#doc-sort'),
    count: qs('#doc-count'), list: qs('#doc-list'), pager: qs('#doc-pager'), tools: qs('#doc-tools'),
  };
  const st = { type: 'all', q: '', year: '', sort: 'new', page: 1 };
  let docs = [];
  let pageSize = 10;

  /* ---------- helpers ---------- */
  const typeOf = (d) => TYPES.find((t) => t.match && d.type.toLowerCase().includes(t.match));
  const yearOf = (r) => {
    const d = parseDate(r.date);
    if (d) return String(d.getFullYear());
    const m = String(pick(r, 'id', 'doc_id') || '').match(/(20\d\d)/);
    return m ? m[1] : '';
  };

  function hl(text, q) {
    if (!q) return esc(text);
    const re = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig');
    return String(text).split(re).map((part, i) => (i % 2 ? '<mark>' + esc(part) + '</mark>' : esc(part))).join('');
  }

  /** Works out how a file can be shown inside the viewer. */
  function viewerInfo(url) {
    if (!url) return null;
    let m = url.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]{10,})/);
    if (m) return { preview: 'https://drive.google.com/file/d/' + m[1] + '/preview', download: 'https://drive.google.com/uc?export=download&id=' + m[1] };
    m = url.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([\w-]{10,})/);
    if (m) return { preview: 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/preview', download: 'https://docs.google.com/' + m[1] + '/d/' + m[2] + '/export?format=pdf' };
    return null;
  }

  /* ---------- URL <-> state ---------- */
  function readUrl() {
    const p = new URLSearchParams(location.search);
    st.type = TYPES.some((t) => t.key === p.get('type')) ? p.get('type') : 'all';
    st.q = (p.get('q') || '').trim();
    st.year = p.get('year') || '';
    st.sort = ['new', 'old', 'title', 'id'].includes(p.get('sort')) ? p.get('sort') : 'new';
    st.page = Math.max(1, parseInt(p.get('page'), 10) || 1);
  }
  function writeUrl() {
    const p = new URLSearchParams();
    if (DEMO) p.set('demo', '1');
    if (st.type !== 'all') p.set('type', st.type);
    if (st.q) p.set('q', st.q);
    if (st.year) p.set('year', st.year);
    if (st.sort !== 'new') p.set('sort', st.sort);
    if (st.page > 1) p.set('page', st.page);
    try { history.replaceState(null, '', p.toString() ? '?' + p : location.pathname); } catch (e) { /* file:// preview */ }
  }

  /* ---------- filtering ---------- */
  function filtered() {
    const t = TYPES.find((x) => x.key === st.type);
    const q = st.q.toLowerCase();
    const out = docs.filter((d) =>
      (!t.match || d.type.toLowerCase().includes(t.match)) &&
      (!st.year || d.year === st.year) &&
      (!q || d.id.toLowerCase().includes(q) || d.title.toLowerCase().includes(q))
    );
    const newest = (a, b) => (a.ts && b.ts ? b.ts - a.ts : 0) || b.i - a.i; // no dates: later rows count as newer
    const sorters = {
      new: newest,
      old: (a, b) => -newest(a, b),
      title: (a, b) => a.title.localeCompare(b.title),
      id: (a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }),
    };
    return out.sort(sorters[st.sort]);
  }

  /* ---------- rendering ---------- */
  function renderTabs() {
    els.tabs.innerHTML = TYPES.map((t) => {
      const n = t.match ? docs.filter((d) => d.type.toLowerCase().includes(t.match)).length : docs.length;
      return '<button type="button" class="doc-tab" data-type="' + t.key + '" aria-pressed="' + (st.type === t.key) + '">' +
        esc(t.label) + '<span class="doc-tab__n">' + n + '</span></button>';
    }).join('');
  }

  const ICON_VIEW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

  function row(d) {
    const kind = typeOf(d);
    const meta =
      (kind ? '<span>' + esc(kind.label.replace(/s$/, '')) + '</span>' : d.type ? '<span>' + esc(d.type) + '</span>' : '') +
      (d.dateText ? '<span>' + esc(d.dateText) + '</span>' : '');
    let action;
    if (!d.file) action = '<span class="btn-view is-disabled">Not available</span>';
    else if (viewerInfo(d.file)) action = '<button type="button" class="btn-view" data-i="' + d.i + '">View document' + ICON_VIEW + '</button>';
    else action = '<a class="btn-view" href="' + esc(d.file) + '" target="_blank" rel="noopener">View document' + ICON_VIEW + '</a>';

    return '<tr>' +
      '<td class="dt__id">' + hl(d.id || '—', st.q) + '</td>' +
      '<td class="dt__title">' + hl(d.title, st.q) + (meta ? '<span class="dt__meta">' + meta + '</span>' : '') + '</td>' +
      '<td class="dt__view">' + action + '</td></tr>';
  }

  function renderList() {
    const rows = filtered();
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    st.page = Math.min(st.page, pages);
    const from = (st.page - 1) * pageSize;
    const slice = rows.slice(from, from + pageSize);

    if (!rows.length) {
      els.count.textContent = '';
      els.list.innerHTML =
        '<div class="state state--empty"><p>No documents match your search.</p><button type="button" class="btn btn--small" id="doc-clear">Clear filters</button></div>';
      els.pager.innerHTML = '';
      return;
    }

    els.count.textContent = 'Showing ' + (from + 1) + '–' + (from + slice.length) + ' of ' + rows.length + (rows.length === 1 ? ' document' : ' documents');
    els.list.innerHTML =
      '<table class="dt"><thead><tr><th scope="col">ID</th><th scope="col">Title</th><th scope="col">View</th></tr></thead><tbody>' +
      slice.map(row).join('') + '</tbody></table>';

    // pager: 1 … current-1 current current+1 … last
    const show = new Set([1, pages, st.page - 1, st.page, st.page + 1].filter((n) => n >= 1 && n <= pages));
    let html = '';
    if (pages > 1) {
      html += '<button type="button" data-page="' + (st.page - 1) + '" aria-label="Previous page"' + (st.page === 1 ? ' disabled' : '') + '>‹</button>';
      let last = 0;
      Array.from(show).sort((a, b) => a - b).forEach((n) => {
        if (n - last > 1) html += '<span class="pager__gap" aria-hidden="true">…</span>';
        html += '<button type="button" data-page="' + n + '"' + (n === st.page ? ' aria-current="page"' : '') + '>' + n + '</button>';
        last = n;
      });
      html += '<button type="button" data-page="' + (st.page + 1) + '" aria-label="Next page"' + (st.page === pages ? ' disabled' : '') + '>›</button>';
    }
    els.pager.innerHTML = html;
  }

  function update(resetPage) {
    if (resetPage) st.page = 1;
    renderTabs();
    renderList();
    writeUrl();
  }

  /* ---------- viewer ---------- */
  const dlg = qs('#doc-viewer');
  const frame = qs('#viewer-frame');
  function openViewer(d) {
    const v = viewerInfo(d.file);
    if (!v || typeof dlg.showModal !== 'function') return window.open(d.file, '_blank', 'noopener');
    qs('#viewer-title').textContent = d.id ? d.id + ' · ' + d.title : d.title;
    qs('#viewer-open').href = d.file;
    qs('#viewer-download').href = v.download;
    frame.src = v.preview;
    document.body.classList.add('is-modal');
    dlg.showModal();
  }
  qs('#viewer-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => { frame.src = 'about:blank'; document.body.classList.remove('is-modal'); });

  /* ---------- events ---------- */
  els.tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-type]');
    if (b) { st.type = b.dataset.type; update(true); }
  });
  let timer;
  els.search.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { st.q = els.search.value.trim(); update(true); }, 150);
  });
  els.year.addEventListener('change', () => { st.year = els.year.value; update(true); });
  els.sort.addEventListener('change', () => { st.sort = els.sort.value; update(true); });
  els.pager.addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (!b || b.disabled) return;
    st.page = parseInt(b.dataset.page, 10);
    update(false);
    els.tools.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  els.list.addEventListener('click', (e) => {
    const view = e.target.closest('.btn-view[data-i]');
    if (view) return openViewer(docs.find((d) => d.i === +view.dataset.i));
    if (e.target.closest('#doc-clear')) {
      Object.assign(st, { type: 'all', q: '', year: '', page: 1 });
      els.search.value = ''; els.year.value = '';
      update(false);
    }
  });

  /* ---------- data ---------- */
  function sampleRows() {
    const kinds = [['RES', 'Resolution'], ['PRO', 'Proposal'], ['MIN', 'Minutes'], ['REP', 'Report']];
    const first = 'A resolution officially scheduling the 5th simultaneous club elections of Lydia D. Villangca Trade School on June 11, 2026 and mandating all co-curricular organizations to comply with the synchronized election timeline';
    return Array.from({ length: 14 }, (_, n) => {
      const [code, type] = kinds[n % 4];
      const no = String(Math.floor(n / 4) + 1).padStart(3, '0');
      return {
        id: code + '-' + no + '-' + (n > 9 ? 2025 : 2026),
        title: n === 0 ? first : 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore',
        type,
        date: 'June ' + (n + 1) + ', ' + (n > 9 ? 2025 : 2026),
        file_url: '',
      };
    });
  }

  async function load() {
    const cfg = await getConfig();
    pageSize = parseInt(cfg.get('docs_page_size', '10'), 10) || 10;

    let rows = DEMO ? [] : (await fetchSheet('DOCS')).filter((r) => r.title && isPublished(r));
    if (!rows.length) {
      if (!useSamples(cfg)) {
        els.tabs.hidden = els.tools.hidden = true;
        return state.empty(els.list, 'No documents have been published yet.');
      }
      rows = sampleRows();
    }

    docs = rows.map((r, i) => ({
      i,
      id: String(pick(r, 'id', 'doc_id', 'number')),
      title: r.title,
      type: String(r.type || ''),
      dateText: r.date ? formatDate(r.date) : '',
      ts: (parseDate(r.date) || 0) && +parseDate(r.date),
      year: yearOf(r),
      file: safeUrl(pick(r, 'file_url', 'link', 'url')),
    }));

    const years = Array.from(new Set(docs.map((d) => d.year).filter(Boolean))).sort().reverse();
    els.year.innerHTML = '<option value="">All years</option>' + years.map((y) => '<option>' + esc(y) + '</option>').join('');

    readUrl();
    els.search.value = st.q;
    els.year.value = years.includes(st.year) ? st.year : '';
    if (!years.includes(st.year)) st.year = '';
    els.sort.value = st.sort;
    update(false);
  }

  function start() {
    state.loading(els.list);
    load()
      .catch((err) => {
        console.error(err);
        state.error(els.list, 'We couldn’t load the documents. Check your connection and try again.', start);
      })
      .finally(() => S.loader.hide());
  }
  start();
})();
