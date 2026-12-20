/* ==========================================================================
   SSLG · main.js
   Shared on EVERY page. Load it before the page's own script (e.g. home.js).

   What lives here
   1. SETTINGS ........ the only place the sheet address / GIDs are written
   2. Data layer ...... fetchSheet(), getConfig() (CSV -> array of objects)
   3. Helpers ......... esc(), safeUrl(), imageUrl(), formatDate() ...
   4. Locked chrome ... header, nav, footer (edit once, every page updates)
   5. Loader .......... the loading circle

   CONFIG keys read here (all optional):
     school_year       text in the nav bar
     header_image      wordmark photo; when set it REPLACES the two lines of header text
     header_image_mobile  optional narrower/compact version used on phones (default: header_image)
     header_logo       the round seal beside it (default: assets/logo-sslg.png)
     footer_logo       logo in the footer; when set, a slot is made for it and the text moves right
     footer_logo_2     a second footer logo
     footer_tagline    footer sentence
     placeholders      "off" stops sample content showing in sections whose tab is empty
   Add ?demo=1 to any page address to preview everything with placeholder content.
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------
     1. SETTINGS
     ------------------------------------------------------------------ */
  const SETTINGS = {
    BASE_URL:
      'https://docs.google.com/spreadsheets/d/e/2PACX-1vTIFgXyOttJeJGsVaLwfFtNWb-c1YCJiJ8R5siL32ykA47xYYY7b8KmPXm_42vNAbaHXOkcqEG3tRCu/pub',
    GID: {
      NEWS: '1683102947',
      METRICS: '1647929887',
      CONFIG: '229901204',
      ROSTER: '416625956',
      DOCS: '29363756',
      CLUBS: '1803510665',
    },
    CACHE_MINUTES: 3, // how long a downloaded tab is reused (set 0 to always refetch)
    TIMEOUT_MS: 12000, // give up on a slow request after this long
    DEFAULT_SCHOOL_YEAR: '2026-2027', // used until/unless CONFIG has `school_year`
  };

  // Navigation. Add, remove or rename pages here only.
  // Pages inside a sub-folder declare where the site root is, e.g. <body data-root="../">
  const ROOT = (document.body && document.body.dataset.root) || '';

  const NAV = [
    { id: 'home', label: 'Home', href: 'index.html' },
    { id: 'officers', label: 'Officers', href: 'officers.html' },
    { id: 'documents', label: 'Official Documents', href: 'documents.html' },
    { id: 'feedback', label: 'Feedback & Requests', href: 'feedback.html' },
    { id: 'about', label: 'About', href: 'about.html' },
  ];

  /* ------------------------------------------------------------------
     2. DATA LAYER
     ------------------------------------------------------------------ */
  function parseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;

    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; }
          else quoted = false;
        } else field += c;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = '';
        rows.push(row); row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  // "Short Title" -> "short_title"
  const normKey = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  function toObjects(rows) {
    if (!rows.length) return [];
    const heads = rows[0].map(normKey);
    return rows
      .slice(1)
      .filter((r) => r.some((cell) => String(cell).trim() !== ''))
      .map((r) => {
        const o = {};
        heads.forEach((h, i) => { if (h) o[h] = (r[i] || '').trim(); });
        return o;
      });
  }

  const inflight = {};

  /** fetchSheet('NEWS') -> Promise<Array<Object>> keyed by lower_snake column headers */
  function fetchSheet(name) {
    const gid = SETTINGS.GID[name];
    if (!gid) return Promise.reject(new Error('Unknown sheet tab: ' + name));

    const cacheKey = 'sslg:' + gid;
    const ttl = SETTINGS.CACHE_MINUTES * 60 * 1000;

    try {
      const hit = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
      if (hit && ttl && Date.now() - hit.t < ttl) return Promise.resolve(hit.rows);
    } catch (e) { /* storage unavailable: carry on without cache */ }

    if (inflight[gid]) return inflight[gid];

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), SETTINGS.TIMEOUT_MS);
    const url = SETTINGS.BASE_URL + '?gid=' + gid + '&single=true&output=csv';

    inflight[gid] = fetch(url, { signal: ctrl.signal })
      .then((res) => {
        if (!res.ok) throw new Error('Sheet "' + name + '" returned HTTP ' + res.status);
        return res.text();
      })
      .then((text) => {
        const rows = toObjects(parseCSV(text));
        try { sessionStorage.setItem(cacheKey, JSON.stringify({ t: Date.now(), rows })); } catch (e) {}
        return rows;
      })
      .finally(() => { clearTimeout(timer); delete inflight[gid]; });

    return inflight[gid];
  }

  /**
   * CONFIG tab = two columns: key | value (an optional 3rd column is read as `caption`).
   * getConfig() -> { get(key, fallback), rows, map }
   */
  let configPromise = null;
  function getConfig() {
    if (!configPromise) {
      configPromise = fetchSheet('CONFIG')
        .catch((err) => { console.warn('CONFIG unavailable, using defaults.', err); return []; })
        .then((rows) => {
          const map = {};
          const list = [];
          rows.forEach((r) => {
            const key = normKey(r.key || r.setting || r.name || '');
            const value = r.value || r.content || '';
            if (!key) return;
            map[key] = value;
            list.push(Object.assign({}, r, { key, value }));
          });
          return { map, rows: list, get: (k, fb) => (map[k] !== undefined && map[k] !== '' ? map[k] : fb) };
        });
    }
    return configPromise;
  }

  /* ------------------------------------------------------------------
     3. HELPERS
     ------------------------------------------------------------------ */
  const qs = (sel, root) => (root || document).querySelector(sel);
  const qsa = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /** Escape text from the sheet before putting it in HTML. */
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
    );
  }

  /** Blocks javascript:/data: links coming from the sheet. */
  function safeUrl(u) {
    u = String(u || '').trim();
    return /^\s*(javascript|data|vbscript):/i.test(u) ? '' : u;
  }

  /** Returns the file id of a Google Drive share link, or ''. */
  function driveId(u) {
    const m = String(u || '').match(/(?:drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=|thumbnail\?id=)|docs\.google\.com\/(?:document|presentation|spreadsheets)\/d\/)([\w-]{10,})/);
    return m ? m[1] : '';
  }

  /** Turns a Drive share link into a direct image URL (file must be shared "Anyone with the link"). */
  function imageUrl(u) {
    const id = driveId(u);
    if (id) return 'https://lh3.googleusercontent.com/d/' + id;
    u = safeUrl(u);
    // site-relative paths from the sheet (e.g. assets/photo.jpg) work from sub-folders too
    return u && !/^([a-z][a-z0-9+.-]*:|\/)/i.test(u) ? ROOT + u : u;
  }

  /** Parses "1/15/2027", "2027-01-15", "January 15, 2027" ... or returns null. */
  function parseDate(s) {
    if (!s) return null;
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }

  function formatDate(s) {
    const d = parseDate(s);
    return d ? d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : String(s || '');
  }

  const truthy = (v) => ['true', 'yes', 'y', '1', 'x', '✓', 'checked'].includes(String(v || '').trim().toLowerCase());

  /** First non-empty value among several possible column names. */
  function pick(row, ...names) {
    for (const n of names) if (row[n] !== undefined && row[n] !== '') return row[n];
    return '';
  }

  /** Rows can be hidden from the site with a `published`/`show`/`visible`/`status`/`active` column. */
  function isPublished(row) {
    for (const k of ['published', 'show', 'visible', 'status', 'active']) {
      if (row[k] !== undefined && row[k] !== '') {
        return !['false', 'no', 'n', '0', 'hidden', 'draft', 'archived', 'inactive'].includes(row[k].toLowerCase());
      }
    }
    return true;
  }

  /* Placeholder previews: ?demo=1 forces them everywhere; empty tabs fall back to them automatically. */
  const DEMO = /[?&]demo(=1|=true|&|$)/i.test(location.search);
  const svgUri = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const placeholder = {
    wordmark: () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 64"><rect width="560" height="64" rx="6" fill="#dbe7f7"/><text x="280" y="39" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="20" fill="#3b6fb6">HEADER IMAGE PLACEHOLDER</text></svg>'),
    wordmarkMobile: () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 64"><rect width="300" height="64" rx="6" fill="#dbe7f7"/><text x="150" y="39" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="17" fill="#3b6fb6">MOBILE HEADER IMAGE</text></svg>'),
    logo: () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><circle cx="48" cy="48" r="44" fill="#dbe7f7" stroke="#8fb0de" stroke-width="3" stroke-dasharray="6 5"/><text x="48" y="54" text-anchor="middle" font-family="Arial,sans-serif" font-weight="700" font-size="16" fill="#3b6fb6">LOGO</text></svg>'),
    photo: () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 150" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2f8fe8"/><stop offset="1" stop-color="#1a56c4"/></linearGradient></defs><rect width="120" height="150" fill="url(#g)"/><circle cx="60" cy="58" r="22" fill="#fff" fill-opacity=".85"/><path d="M16 150c0-30 20-48 44-48s44 18 44 48z" fill="#fff" fill-opacity=".85"/></svg>'),
    shot: () => svgUri('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 456 230" preserveAspectRatio="xMidYMid slice"><rect width="456" height="230" fill="#808080"/><g fill="none" stroke="#cfcfcf" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"><rect x="188" y="78" width="80" height="62" rx="6"/><circle cx="212" cy="98" r="7"/><path d="M192 136l24-24 18 16 12-10 20 18"/></g></svg>'),
  };

  /** Should an empty tab show sample content? (always in ?demo=1; CONFIG `placeholders` = off disables it) */
  const useSamples = (cfg) => DEMO || String(cfg.get('placeholders', 'auto')).toLowerCase() !== 'off';

  /** Friendly loading / error / empty messages inside a container. */
  const state = {
    loading(el) {
      el.innerHTML = '<div class="state" role="status"><span class="spinner" aria-hidden="true"></span>Loading…</div>';
    },
    empty(el, msg) {
      el.innerHTML = '<p class="state">' + esc(msg) + '</p>';
    },
    error(el, msg, retry) {
      el.innerHTML =
        '<div class="state state--error" role="alert"><p>' + esc(msg) + '</p>' +
        (retry ? '<button type="button" class="btn btn--small">Try again</button>' : '') + '</div>';
      const b = qs('button', el);
      if (b && retry) b.addEventListener('click', retry);
    },
  };

  /* ------------------------------------------------------------------
     4. LOCKED CHROME  (header · nav · footer)
     ------------------------------------------------------------------ */
  function buildHeader(page) {
    const links = NAV.map(
      (n) =>
        '<li><a class="nav__link' + (n.id === page ? ' is-active' : '') + '" href="' + ROOT + n.href + '"' +
        (n.id === page ? ' aria-current="page"' : '') + '>' + esc(n.label) + '</a></li>'
    ).join('');

    return (
      '<a class="skip-link" href="#main">Skip to content</a>' +
      '<div class="brand-bar"><div class="brand-bar__inner">' +
        '<a class="brand" href="' + ROOT + 'index.html" aria-label="LDVTS Supreme Secondary Learner Government, home">' +
          '<img class="brand__logo" src="' + ROOT + 'assets/logo-sslg.png" alt="" onerror="this.remove()">' +
          // full one-line text for tablets/desktops
          '<span class="brand__text brand__text--desktop">' +
            '<span class="brand__school">Lydia D. Villangca Trade School</span>' +
            '<span class="brand__name">Supreme Secondary Learner Government</span>' +
          '</span>' +
          // compact stacked text for phones (separate container so it always fits)
          '<span class="brand__text brand__text--mobile">' +
            '<span class="brand__school">Lydia D. Villangca Trade School</span>' +
            '<span class="brand__name">Supreme Secondary<br>Learner Government</span>' +
          '</span>' +
        '</a>' +
      '</div></div>' +
      '<nav class="nav" aria-label="Main">' +
        '<div class="nav__bar">' +
          '<button class="nav__toggle" type="button" aria-expanded="false" aria-controls="nav-list">' +
            '<span class="nav__burger" aria-hidden="true"></span><span class="sr-only">Menu</span>' +
          '</button>' +
          '<ul class="nav__list" id="nav-list">' + links + '<li class="nav__indicator" aria-hidden="true"></li></ul>' +
          '<div class="nav__year"><span class="nav__year-label">School Year</span>' +
          '<span class="nav__year-value" data-school-year>' + esc(SETTINGS.DEFAULT_SCHOOL_YEAR) + '</span></div>' +
        '</div>' +
      '</nav>'
    );
  }

  function buildFooter(cfg) {
    return (
      '<footer class="footer"><div class="footer__inner">' +
        '<div class="footer__brand">' +
          '<span class="footer__logos" hidden></span>' +
          '<span class="footer__text">' +
            '<span class="footer__school">Lydia D. Villangca Trade School</span>' +
            '<span class="footer__name">Supreme Secondary Learner Government</span>' +
            '<span class="footer__tag" data-footer-tagline>' + esc(cfg.tagline) + '</span>' +
          '</span>' +
        '</div>' +
        '<p class="footer__credit">Developed jointly by the Secretariat-Communications Committee<br>LDVTS-SSLG. All rights reserved.</p>' +
      '</div></footer>'
    );
  }

  const FOOTER_TAGLINE =
    'Serving Lydians through an empowered, accountable, and transparent leadership. Hosted on the Project GLASS infrastructure.';

  function initNav() {
    const nav = qs('.nav');
    const list = qs('.nav__list', nav);
    const toggle = qs('.nav__toggle', nav);
    const indicator = qs('.nav__indicator', nav);
    const links = qsa('.nav__link', nav);
    const active = qs('.nav__link.is-active', nav);

    // sliding highlight (desktop)
    function moveTo(link, animate) {
      if (!link || !indicator) return;
      indicator.classList.toggle('is-ready', !!animate);
      indicator.style.width = link.offsetWidth + 'px';
      indicator.style.transform = 'translateX(' + link.offsetLeft + 'px)';
      indicator.style.opacity = '1';
    }
    function rest() {
      if (active) moveTo(active, true);
      else if (indicator) indicator.style.opacity = '0';
    }
    function place() {
      if (active) { moveTo(active, false); requestAnimationFrame(() => indicator.classList.add('is-ready')); }
    }

    links.forEach((l) => {
      l.addEventListener('mouseenter', () => moveTo(l, true));
      l.addEventListener('focus', () => moveTo(l, true));
      l.addEventListener('blur', rest);
    });
    list.addEventListener('mouseleave', rest);
    place();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(place);
    window.addEventListener('resize', () => { place(); closeMenu(); });

    // mobile menu
    function closeMenu() { nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); }
    toggle.addEventListener('click', () => {
      const open = nav.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
    document.addEventListener('click', (e) => { if (!nav.contains(e.target)) closeMenu(); });
  }

  /** Swaps in the header wordmark / seal and footer logos when the sheet provides images. */
  function applyBranding(cfg) {
    const brand = qs('.brand');
    if (brand) {
      // seal beside the name
      const sealSrc = DEMO ? placeholder.logo() : imageUrl(cfg.get('header_logo', ''));
      let seal = qs('.brand__logo', brand);
      if (sealSrc) {
        if (!seal) { seal = document.createElement('img'); seal.className = 'brand__logo'; seal.alt = ''; brand.prepend(seal); }
        seal.onerror = function () { this.remove(); };
        seal.src = sealSrc;
      }
      // wordmark photo replaces the two text lines
      // header_image      -> tablets/desktops;  header_image_mobile -> phones (falls back to header_image)
      const wordDesktop = DEMO ? placeholder.wordmark() : imageUrl(cfg.get('header_image', ''));
      const wordMobile = DEMO ? placeholder.wordmarkMobile() : (imageUrl(cfg.get('header_image_mobile', '')) || wordDesktop);
      const swap = (text, src, cls) => {
        if (!src || !text) return;
        const img = new Image();
        img.className = 'brand__wordmark ' + cls;
        img.alt = 'Lydia D. Villangca Trade School Supreme Secondary Learner Government';
        img.onerror = () => img.replaceWith(text); // image failed: put the text back
        img.src = src;
        text.replaceWith(img);
      };
      swap(qs('.brand__text--desktop', brand), wordDesktop, 'brand__wordmark--desktop');
      swap(qs('.brand__text--mobile', brand), wordMobile, 'brand__wordmark--mobile');
    }

    const slot = qs('.footer__logos');
    if (slot) {
      let logos = [cfg.get('footer_logo', ''), cfg.get('footer_logo_2', '')].map(imageUrl).filter(Boolean);
      if (DEMO && !logos.length) logos = [placeholder.logo(), placeholder.logo()];
      if (logos.length) {
        slot.innerHTML = logos.map((src) => '<img src="' + esc(src) + '" alt="" onerror="this.remove()">').join('');
        slot.hidden = false;
      }
    }
  }

  function initChrome() {
    const page = document.body.dataset.page || '';
    const header = qs('#site-header');
    const footer = qs('#site-footer');
    if (header) { header.innerHTML = buildHeader(page); initNav(); }
    if (footer) footer.innerHTML = buildFooter({ tagline: FOOTER_TAGLINE });

    if (DEMO) document.body.insertAdjacentHTML('beforeend', '<div class="demo-flag">Placeholder preview</div>');

    // CONFIG can override the school year, footer line, header image and footer logos
    getConfig().then((cfg) => {
      applyBranding(cfg);
      qsa('[data-school-year]').forEach((el) => { el.textContent = cfg.get('school_year', SETTINGS.DEFAULT_SCHOOL_YEAR); });
      qsa('[data-footer-tagline]').forEach((el) => { el.textContent = cfg.get('footer_tagline', FOOTER_TAGLINE); });
    });
  }

  /* ------------------------------------------------------------------
     5. LOADER  (the circle shown while data is being gathered)
     ------------------------------------------------------------------ */
  const loader = {
    el: null,
    hide() {
      document.body.classList.remove('is-loading'); // legacy class: make sure it can never stay
      const el = this.el || qs('#loader');
      if (!el || el.dataset.done) return;
      el.dataset.done = '1';
      el.classList.add('is-hidden');
      setTimeout(() => el.remove(), 500);
    },
  };

  /* ------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------ */
  function boot() {
    initChrome();
    // Safety net: never leave visitors staring at the circle.
    setTimeout(() => loader.hide(), SETTINGS.TIMEOUT_MS + 3000);
  }
  // Safety: a page restored from the back/forward cache must never keep a stale scroll lock.
  window.addEventListener('pageshow', () => {
    if (!document.querySelector('dialog[open]')) document.body.classList.remove('is-modal', 'is-loading');
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.SSLG = {
    SETTINGS, NAV, ROOT, DEMO, placeholder, useSamples, fetchSheet, getConfig, loader, state,
    qs, qsa, esc, safeUrl, imageUrl, driveId, parseDate, formatDate, truthy, pick, isPublished,
  };
})();
