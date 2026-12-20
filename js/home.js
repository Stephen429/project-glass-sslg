/* ==========================================================================
   SSLG · home.js     (needs main.js loaded first)

   WHAT EACH SHEET TAB SHOULD CONTAIN  (row 1 = headers, order doesn't matter,
   capitalisation doesn't matter, extra columns are ignored)

   NEWS    date | title | body | link (optional) | published (optional)
   DOCS    id | title | type | date | file_url | short_title | featured | preview | published
             type      resolutions / proposals / minutes / reports
             file_url  the Google Drive link. The "Newly released" card shows a thumbnail
                       of this file automatically (share it as "Anyone with the link").
             date      the NEWEST date is the "Newly released" document
                       (no dates at all? the last row is used)
             featured  optional: tick TRUE to force a specific document into that card
             preview   optional: your own image link instead of the Drive thumbnail
   ROSTER  name | position | category | photo | room | order | active
             category  "Executive" or "Representative"; home shows Executives only
             order     1 = big card, 2 = wide card, 3 and 4 = small cards
   CONFIG  key | value | caption (optional)
             hero_text, hero_image, news_count, docs_label, school_year, footer_tagline
             header_image, header_logo, footer_logo, footer_logo_2   (see main.js)
             action_1, action_2 ...   one image link each for "SSLG in Action"
             placeholders             set to "off" to hide sample content when a tab is empty

   Preview with sample content any time:  index.html?demo=1
   ========================================================================== */
(function () {
  'use strict';

  const S = window.SSLG;
  const { qs, qsa, esc, safeUrl, imageUrl, driveId, formatDate, parseDate, truthy, pick, isPublished,
          state, fetchSheet, getConfig, DEMO, placeholder } = S;

  /* ---------- small utilities ---------- */
  const byDateDesc = (a, b) => {
    const da = parseDate(a.date), db = parseDate(b.date);
    if (da && db) return db - da;
    return da ? -1 : db ? 1 : 0;
  };
  const initials = (name) =>
    String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const cap = (s) => String(s || '').replace(/^./, (c) => c.toUpperCase());

  /** Should an empty tab show sample content? (always in ?demo=1) */
  const useSamples = (cfg) => DEMO || String(cfg.get('placeholders', 'auto')).toLowerCase() !== 'off';

  /** Runs a section; shows an error with "Try again" if anything fails. */
  async function run(container, job) {
    try {
      await job();
    } catch (err) {
      console.error(err);
      state.error(container, 'We couldn’t load this section. Check your connection and try again.', () => {
        state.loading(container);
        run(container, job);
      });
    }
  }

  /* ---------- 1. Hero ---------- */
  async function renderHero() {
    const cfg = await getConfig();
    const text = cfg.get('hero_text', '');
    if (text) qs('#hero-text').textContent = text;
    // Background photo: a real <img>, so paths from the sheet (assets/hero.jpg) resolve against the PAGE
    // and a broken link just hides it. A Google Drive link is requested at 1600px wide instead of full size.
    const bg = qs('#hero-bg');
    const raw = cfg.get('hero_image', '');
    const id = driveId(raw);
    const src = id ? 'https://lh3.googleusercontent.com/d/' + id + '=w1600' : imageUrl(raw);
    if (bg && src) {
      bg.hidden = false;
      bg.referrerPolicy = 'no-referrer';
      bg.onerror = () => { bg.hidden = true; };
      bg.src = src;
    }
    // keep the loading circle up until the photo is in, so it never pops in afterwards
    if (bg && !bg.hidden) {
      await new Promise((done) => {
        if (bg.complete) return done();
        bg.addEventListener('load', done, { once: true });
        bg.addEventListener('error', done, { once: true });
        setTimeout(done, 2500);
      });
    }
  }

  /* ---------- 2. Latest updates ---------- */

  /**
   * On phones the updates are a swipeable row. It moves to the next update by itself every
   * 5 seconds (loops back to the first), pauses while the visitor touches it, when the tab is hidden
   * or the row is off-screen, and does nothing for people who asked for reduced motion.
   */
  const AUTO_MS = 5000;
  const PAUSE_AFTER_TOUCH_MS = 9000;
  let newsTimer = null;

  function initNewsCarousel(list) {
    clearInterval(newsTimer);
    const dotsBox = qs('#news-dots');
    const cards = Array.from(list.children).filter((li) => li.tagName === 'LI' && !li.classList.contains('state'));
    dotsBox.innerHTML = '';
    if (cards.length < 2) return;

    const phone = window.matchMedia('(max-width: 899px)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const snapPad = () => parseFloat(getComputedStyle(list).scrollPaddingLeft) || 0;
    const leftOf = (card) => list.scrollLeft + card.getBoundingClientRect().left - list.getBoundingClientRect().left - snapPad();
    const current = () => {
      let best = 0, d = Infinity;
      cards.forEach((c, i) => { const x = Math.abs(leftOf(c) - list.scrollLeft); if (x < d) { d = x; best = i; } });
      return best;
    };
    const go = (i) => list.scrollTo({ left: leftOf(cards[i]), behavior: calm.matches ? 'auto' : 'smooth' });

    // dots
    dotsBox.innerHTML = cards.map((_, i) => '<button type="button" aria-label="Show update ' + (i + 1) + '"></button>').join('');
    const dots = Array.from(dotsBox.children);
    const mark = () => { const n = current(); dots.forEach((d, i) => (i === n ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current'))); };
    let raf = 0;
    list.addEventListener('scroll', () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(mark); }, { passive: true });
    dots.forEach((d, i) => d.addEventListener('click', () => { pausedUntil = Date.now() + PAUSE_AFTER_TOUCH_MS; go(i); }));
    mark();

    // auto-advance
    let pausedUntil = 0;
    let visible = true;
    const pause = () => { pausedUntil = Date.now() + PAUSE_AFTER_TOUCH_MS; };
    ['touchstart', 'pointerdown', 'wheel', 'keydown', 'focusin'].forEach((t) => list.addEventListener(t, pause, { passive: true }));
    if ('IntersectionObserver' in window) new IntersectionObserver((e) => { visible = e[0].isIntersecting; }, { threshold: 0.3 }).observe(list);

    newsTimer = setInterval(() => {
      if (!phone.matches || calm.matches || document.hidden || !visible || Date.now() < pausedUntil) return;
      go((current() + 1) % cards.length);
    }, AUTO_MS);
  }

  async function renderNews() {
    const box = qs('#updates-list');
    const cfg = await getConfig();
    const limit = parseInt(cfg.get('news_count', '4'), 10) || 4;

    let items = DEMO ? [] : (await fetchSheet('NEWS'))
      .filter((r) => pick(r, 'title', 'headline') && isPublished(r))
      .sort(byDateDesc)
      .slice(0, limit)
      .map((r) => ({
        date: formatDate(r.date),
        title: pick(r, 'title', 'headline'),
        body: pick(r, 'body', 'summary', 'description'),
        link: safeUrl(pick(r, 'link', 'url')),
      }));

    if (!items.length) {
      if (!useSamples(cfg)) return state.empty(box, 'No updates yet. Check back soon.');
      items = Array.from({ length: limit }, () => ({
        date: 'January 00, 2027',
        title: 'Lorem ipsum dolor sit amet consectetur',
        body: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
        link: '',
      }));
    }

    box.innerHTML = items
      .map((n) => {
        const inner =
          '<time class="news__date">' + esc(n.date) + '</time>' +
          '<h3 class="news__title">' + esc(n.title) + '</h3>' +
          '<p class="news__body">' + esc(n.body) + '</p>';
        return n.link
          ? '<li><a class="news news--link" href="' + esc(n.link) + '" target="_blank" rel="noopener">' + inner + '</a></li>'
          : '<li><article class="news">' + inner + '</article></li>';
      })
      .join('');

    initNewsCarousel(box);
  }

  /* ---------- 3. Official documents ---------- */
  function latestDoc(rows) {
    const featured = rows.find((r) => truthy(r.featured));
    const dated = rows.filter((r) => parseDate(r.date)).sort(byDateDesc);
    return featured || dated[0] || rows[rows.length - 1];
  }

  function fillTileCounts(rows, sample) {
    const fake = [12, 5, 9, 3];
    qsa('.tile[data-match]').forEach((tile, i) => {
      const n = rows.filter((r) => String(r.type || '').toLowerCase().includes(tile.dataset.match)).length;
      const out = sample ? fake[i % fake.length] : n;
      qs('.tile__count', tile).textContent = out ? out + (out === 1 ? ' document' : ' documents') : 'No documents yet';
    });
  }

  async function renderDocs() {
    const box = qs('#doc-spotlight');
    const cfg = await getConfig();
    const rows = DEMO ? [] : (await fetchSheet('DOCS')).filter((r) => r.title && isPublished(r));

    let doc = rows.length ? latestDoc(rows) : null;
    let sample = false;
    if (!doc) {
      fillTileCounts([], useSamples(cfg));
      if (!useSamples(cfg)) return state.empty(box, 'No documents have been published yet.');
      sample = true;
      doc = {
        title: 'A resolution officially scheduling the 5th simultaneous club elections and mandating all co-curricular organizations to comply with the synchronized election timeline.',
        short_title: 'SSLG Resolution No. 1',
        type: 'Resolution',
        date: 'January 00, 2027',
      };
    } else {
      fillTileCounts(rows, false);
    }

    const file = sample ? '' : safeUrl(pick(doc, 'file_url', 'link', 'url'));
    const id = driveId(file);
    // thumbnail: your own preview image, else a thumbnail of the Google Drive file itself
    const thumb = sample ? '' : imageUrl(doc.preview) || (id ? 'https://drive.google.com/thumbnail?id=' + id + '&sz=w1000' : '');
    const when = sample ? doc.date : formatDate(doc.date);

    box.innerHTML =
      '<a class="spot" href="' + esc(file || 'documents.html') + '"' + (file ? ' target="_blank" rel="noopener"' : '') + '>' +
        '<span class="spot__media">' +
          '<span class="spot__paper" aria-hidden="true">' + esc(doc.title) + '</span>' +
          (thumb ? '<img class="spot__img" src="' + esc(thumb) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') +
          '<span class="spot__label">' + esc(cfg.get('docs_label', 'Newly released')) + '</span>' +
          '<span class="spot__title">' + esc(pick(doc, 'short_title', 'title')) + '</span>' +
        '</span>' +
        '<span class="spot__bar">' +
          '<span class="spot__meta">' +
            (doc.type ? '<span>' + esc(cap(doc.type)) + '</span>' : '') +
            (when ? '<span>' + esc(when) + '</span>' : '') +
          '</span>' +
          '<span class="spot__cta">View document<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></span>' +
        '</span>' +
      '</a>';
  }

  /* ---------- 4. Elected officials ---------- */
  async function renderOfficials() {
    const box = qs('#officials-grid');
    const cfg = await getConfig();

    let rows = DEMO ? [] : (await fetchSheet('ROSTER')).filter((r) => pick(r, 'name', 'full_name') && isPublished(r));
    const execs = rows.filter((r) => /exec/i.test(pick(r, 'category', 'group', 'type')));
    rows = (execs.length ? execs : rows)
      .map((r, i) => Object.assign({ _i: i }, r))
      .sort((a, b) => (parseFloat(a.order) || 1e3) - (parseFloat(b.order) || 1e3) || a._i - b._i)
      .slice(0, 4);

    let sample = false;
    if (!rows.length) {
      if (!useSamples(cfg)) return state.empty(box, 'Officer profiles will appear here.');
      sample = true;
      rows = ['SSLG President', 'SSLG Vice President', 'SSLG Secretary', 'SSLG Treasurer']
        .map((p) => ({ name: 'Officer Name', position: p }));
    }

    const size = ['big', 'wide', 'small', 'small'];
    const card = (r, i) => {
      const name = pick(r, 'name', 'full_name');
      const photo = sample ? placeholder.photo() : imageUrl(r.photo);
      return (
        '<article class="ocard ocard--' + size[i] + '">' +
          '<span class="ocard__photo">' +
            (photo
              ? '<img src="' + esc(photo) + '" alt="' + (sample ? '' : esc(name)) + '" data-i="' + esc(initials(name)) + '" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement(\'b\'),{textContent:this.dataset.i}))">'
              : '<b>' + esc(initials(name)) + '</b>') +
          '</span>' +
          '<span class="ocard__info">' +
            '<span class="ocard__role">' + esc(pick(r, 'position', 'role', 'title')) + '</span>' +
            '<h3 class="ocard__name">' + esc(name) + '</h3>' +
          '</span>' +
        '</article>'
      );
    };

    const [first, ...rest] = rows;
    box.innerHTML = card(first, 0) + '<div class="officials__side">' + rest.map((r, i) => card(r, i + 1)).join('') + '</div>';
  }

  /* ---------- 5. SSLG in Action (scrolling images) ---------- */
  async function renderAction() {
    const track = qs('#action-track');
    const cfg = await getConfig();

    let shots = DEMO ? [] : cfg.rows
      .filter((r) => /^action_/.test(r.key) && r.value)
      .sort((a, b) => a.key.localeCompare(b.key, undefined, { numeric: true }))
      .map((r) => ({ src: imageUrl(r.value), caption: r.caption || r.note || '' }))
      .filter((s) => s.src);

    if (!shots.length) {
      if (!useSamples(cfg)) return state.empty(track, 'Photos of our projects will appear here.');
      shots = Array.from({ length: 6 }, () => ({ src: placeholder.shot(), caption: '', sample: true }));
    }

    let items = shots;
    while (items.length < 5) items = items.concat(shots); // keep the loop wide enough to scroll seamlessly

    const set = (hidden) =>
      '<div class="marquee__set"' + (hidden ? ' aria-hidden="true"' : '') + '>' +
      items
        .map((s) =>
          '<figure class="shot"><img src="' + esc(s.src) + '" alt="' + (hidden || s.sample ? '' : esc(s.caption || 'SSLG activity')) + '" loading="lazy" draggable="false">' +
          (s.caption ? '<figcaption>' + esc(s.caption) + '</figcaption>' : '') + '</figure>'
        )
        .join('') +
      '</div>';

    track.innerHTML = set(false) + set(true);
    track.style.setProperty('--marquee-duration', items.length * 7 + 's');
  }

  /* ---------- go ---------- */
  const jobs = [
    [qs('#hero-text'), renderHero],
    [qs('#updates-list'), renderNews],
    [qs('#doc-spotlight'), renderDocs],
    [qs('#officials-grid'), renderOfficials],
    [qs('#action-track'), renderAction],
  ];

  Promise.allSettled(jobs.map(([el, job]) => run(el, job))).then(() => S.loader.hide());
})();
