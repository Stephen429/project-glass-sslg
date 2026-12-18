/* ==========================================================================
   SSLG · about.js     (needs main.js loaded first)

   Every piece of text on this page can be changed from the CONFIG tab
   (key | value). Anything you leave out falls back to the default in DEFAULTS below.

     about_lede          the line beside the page title
     preamble            the preamble (quotation marks are added for you if missing)
     vision, mission
     core_values         one per line:  Name: short meaning      (lines or | between items)
     glass_title, glass_text      Project GLASS panel. Put **double asterisks** around words to bold them.
     disclaimer
     facebook_url, facebook_label, email, instagram_url, instagram_label
     campus_address      shown as text
     campus_map_query    what Google Maps searches for (school name + town works best)
     campus_image        optional photo shown instead of the live map
     placeholders        "off" hides sample content in empty sections

   METRICS tab (optional):   label | value | note
       value may carry a symbol, e.g. 1,200  /  95%  /  12+     (leave the tab empty to
       auto-count officers, documents and organizations instead)
   CLUBS tab (optional):     name | acronym | logo | description | category | published

   Preview with sample content:  about.html?demo=1
   ========================================================================== */
(function () {
  'use strict';

  const S = window.SSLG;
  const { qs, esc, safeUrl, imageUrl, pick, isPublished, state, fetchSheet, getConfig, DEMO, useSamples } = S;

  const DEFAULTS = {
    about_lede: 'Dedicated to serving the student body of Lydia D. Villangca Trade School through transparent leadership, accountable governance, and meaningful student participation.',
    preamble: 'We, the learners of Lydia D. Villangca Trade School, imploring the aid of Divine Providence, believing in the need for a better organized Supreme Secondary Learner Government (SSLG) and in the development of the learners as future leaders of the nation, do hereby promulgate and adopt this Constitution and By-Laws of the Supreme Secondary Learner Government for Secondary Schools that shall advance, implement, and maintain our goals and aspirations, embody the ideals and principles of freedom, equality, justice, and democracy, and promote the welfare of all students and the academic standards of our Alma Mater.',
    vision: 'To be a proactive and transparent student government that empowers every learner to achieve their full potential while fostering integrity, participation, and excellence.',
    mission: 'To uphold student welfare through responsible leadership, innovative programs, collaborative initiatives, and governance that positively impacts every Lydian.',
    core_values:
      'Maka-Diyos: Faith, integrity, and reverence in everything we do.\n' +
      'Makatao: Respect, empathy, and care for every learner.\n' +
      'Makakalikasan: Responsibility for our school and our environment.\n' +
      'Makabansa: Pride in our community and service to the nation.',
    glass_title: 'About Project GLASS',
    glass_text:
      '**Project GLASS** (Governance, Leadership, Accountability & Student Services) is the official digital transparency initiative of the LDVTS Supreme Secondary Learner Government.\n' +
      'The platform centralizes public documents, student-led initiatives, officer information, reports, and other governance resources in one accessible location, strengthening transparency, accountability, and community engagement throughout the school.',
    disclaimer:
      'Project GLASS is an independent digital initiative of the **LDVTS Supreme Secondary Learner Government.** Information published through this platform is intended to promote transparency, accountability, and student access to public organizational records.\n' +
      'Unless otherwise stated, opinions expressed by contributors do not necessarily reflect the official position of the school administration.',
    facebook_url: 'https://www.facebook.com/ldvtsslg',
    facebook_label: '@ldvtsslg',
    email: 'ldvtsslg@gmail.com',
    campus_address: 'Brgy. Ulingao, San Rafael, Bulacan',
    campus_map_query: 'Lydia D. Villangca Trade School, Ulingao, San Rafael, Bulacan',
  };
  const GLASS_WORDS = ['Governance', 'Leadership', 'Accountability', 'Student', 'Services'];

  const ICON = {
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
    fb: '<path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
    ig: '<rect x="4" y="4" width="16" height="16" rx="5"/><circle cx="12" cy="12" r="3.6"/><circle cx="17" cy="7" r=".6"/>',
    pin: '<path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  };
  const icon = (name, cls) => '<svg class="' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICON[name] + '</svg>';

  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  /** text -> paragraphs (one per line); **word** becomes bold */
  const rich = (text) =>
    String(text).split(/\r?\n/).filter((l) => l.trim())
      .map((l) => '<p>' + esc(l.trim()).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>') + '</p>').join('');

  async function run(container, job) {
    try { await job(); }
    catch (err) {
      console.error(err);
      state.error(container, 'We couldn’t load this section. Check your connection and try again.', () => { state.loading(container); run(container, job); });
    }
  }
  const text = (cfg, key) => cfg.get(key, DEFAULTS[key]);

  /* ---------- Intro ---------- */
  async function renderIntro() {
    const cfg = await getConfig();
    qs('#about-lede').textContent = text(cfg, 'about_lede');
  }

  /* ---------- Preamble + vision / mission / values ---------- */
  async function renderCore() {
    const cfg = await getConfig();
    let pre = text(cfg, 'preamble').trim();
    if (!/^["“]/.test(pre)) pre = '“' + pre + '”';
    qs('#about-preamble').innerHTML = '<h2 class="preamble__title">The Preamble</h2><blockquote class="preamble__quote">' + esc(pre) + '</blockquote>';

    const values = text(cfg, 'core_values').split(/\r?\n|\|/).map((l) => l.trim()).filter(Boolean).map((l) => {
      const i = l.indexOf(':');
      return i > 0 ? { name: l.slice(0, i).trim(), meaning: l.slice(i + 1).trim() } : { name: l, meaning: '' };
    });

    qs('#about-pillars').innerHTML =
      '<article class="pillar pillar--vision"><span class="pillar__icon">' + icon('eye') + '</span><h2 class="pillar__title">Vision</h2><p>' + esc(text(cfg, 'vision')) + '</p></article>' +
      '<article class="pillar"><span class="pillar__icon">' + icon('flag') + '</span><h2 class="pillar__title">Mission</h2><p>' + esc(text(cfg, 'mission')) + '</p></article>' +
      '<article class="pillar pillar--values"><span class="pillar__icon">' + icon('heart') + '</span><h2 class="pillar__title">Core Values</h2>' +
        '<ul class="values">' + values.map((v) => '<li class="value"><b>' + esc(v.name) + '</b>' + (v.meaning ? '<span>' + esc(v.meaning) + '</span>' : '') + '</li>').join('') + '</ul></article>';
  }

  /* ---------- Numbers ---------- */
  function animateCount(el) {
    const m = el.dataset.value.match(/^(\D*?)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!m || matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window)) return;
    const [, pre, num, post] = m;
    const target = parseFloat(num.replace(/,/g, ''));
    const decimals = (num.split('.')[1] || '').length;
    const commas = num.includes(',');
    const fmt = (n) => (commas ? n.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : n.toFixed(decimals));
    el.textContent = pre + fmt(0) + post;
    new IntersectionObserver((entries, obs) => {
      if (!entries[0].isIntersecting) return;
      obs.disconnect();
      const t0 = performance.now(), dur = 1100;
      (function tick(t) {
        const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
        el.textContent = pre + fmt(target * e) + post;
        if (k < 1) requestAnimationFrame(tick); else el.textContent = el.dataset.value;
      })(t0);
    }, { threshold: 0.4 }).observe(el);
  }

  async function renderNumbers() {
    const box = qs('#about-numbers');
    const section = qs('#about-numbers-section');
    const cfg = await getConfig();

    let items = DEMO ? [] : (await fetchSheet('METRICS'))
      .filter((r) => pick(r, 'label', 'name', 'metric') && pick(r, 'value', 'number', 'count') !== '' && isPublished(r))
      .map((r) => ({ label: pick(r, 'label', 'name', 'metric'), value: pick(r, 'value', 'number', 'count'), note: pick(r, 'note', 'description', 'caption') }));

    if (!items.length && !DEMO) { // nothing in METRICS: count what the other tabs already hold
      const [roster, docs, clubs] = await Promise.allSettled([fetchSheet('ROSTER'), fetchSheet('DOCS'), fetchSheet('CLUBS')]);
      const n = (r, key) => (r.status === 'fulfilled' ? r.value.filter((x) => pick(x, key, 'title', 'name') && isPublished(x)).length : 0);
      items = [
        { label: 'Student leaders', value: String(n(roster, 'name')), note: 'Executives and representatives' },
        { label: 'Documents published', value: String(n(docs, 'title')), note: 'Resolutions, proposals, minutes and reports' },
        { label: 'Organizations', value: String(n(clubs, 'name')), note: 'Student clubs in the school' },
      ].filter((i) => i.value !== '0');
    }

    if (!items.length) {
      if (!useSamples(cfg)) { section.hidden = true; return; }
      items = [
        { label: 'Student leaders', value: '00', note: 'Lorem ipsum dolor sit' },
        { label: 'Documents published', value: '00', note: 'Lorem ipsum dolor sit' },
        { label: 'Organizations', value: '00', note: 'Lorem ipsum dolor sit' },
        { label: 'Projects completed', value: '00', note: 'Lorem ipsum dolor sit' },
      ];
    }

    box.innerHTML = items.map((i) =>
      '<div class="number"><span class="number__value" data-value="' + esc(i.value) + '">' + esc(i.value) + '</span>' +
      '<span class="number__label">' + esc(i.label) + '</span>' + (i.note ? '<span class="number__note">' + esc(i.note) + '</span>' : '') + '</div>'
    ).join('');
    box.querySelectorAll('.number__value').forEach(animateCount);
  }

  /* ---------- Project GLASS ---------- */
  async function renderGlass() {
    const cfg = await getConfig();
    qs('#about-glass').innerHTML =
      '<div class="glass__panel">' +
        '<div class="glass__copy"><h2 class="glass__title">' + esc(text(cfg, 'glass_title')) + '</h2>' + rich(text(cfg, 'glass_text')) + '</div>' +
        '<ol class="glass__letters" aria-label="What GLASS stands for">' +
          GLASS_WORDS.map((w) => '<li><b aria-hidden="true">' + w[0] + '</b><span>' + w + '</span></li>').join('') +
        '</ol>' +
      '</div>';
  }

  /* ---------- Organizations ---------- */
  async function renderOrgs() {
    const box = qs('#about-orgs');
    const section = qs('#about-orgs-section');
    const cfg = await getConfig();

    let clubs = DEMO ? [] : (await fetchSheet('CLUBS')).filter((r) => pick(r, 'name', 'club', 'organization') && isPublished(r));
    let sample = false;
    if (!clubs.length) {
      if (!useSamples(cfg)) { section.hidden = true; return; }
      sample = true;
      clubs = Array.from({ length: 6 }, () => ({ name: 'Organization Name', description: 'Lorem ipsum dolor sit amet, consectetur adipiscing elit.' }));
    }

    box.innerHTML = clubs.map((c) => {
      const name = pick(c, 'name', 'club', 'organization');
      const logo = sample ? '' : imageUrl(pick(c, 'logo', 'photo', 'image'));
      const short = pick(c, 'acronym', 'short_name', 'abbreviation');
      const desc = pick(c, 'description', 'tagline', 'category');
      return '<li class="org">' +
        '<span class="org__logo">' + (logo
          ? '<img src="' + esc(logo) + '" alt="" loading="lazy" data-i="' + esc(initials(short || name)) + '" onerror="this.replaceWith(Object.assign(document.createElement(\'b\'),{textContent:this.dataset.i}))">'
          : '<b>' + esc(initials(short || name)) + '</b>') + '</span>' +
        '<span class="org__text"><span class="org__name">' + esc(name) + '</span>' + (desc ? '<span class="org__desc">' + esc(desc) + '</span>' : '') + '</span></li>';
    }).join('');
  }

  /* ---------- Disclaimer · contact · campus ---------- */
  async function renderContact() {
    const cfg = await getConfig();
    const fb = safeUrl(text(cfg, 'facebook_url'));
    const mail = text(cfg, 'email').trim();
    const ig = safeUrl(cfg.get('instagram_url', ''));

    const link = (href, ic, title, sub, external) =>
      '<li><a class="link" href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener"' : '') + '>' +
      '<span class="link__icon">' + icon(ic) + '</span><span class="link__text"><b>' + esc(title) + '</b><span>' + esc(sub) + '</span></span></a></li>';

    const links =
      (fb ? link(fb, 'fb', 'Facebook', text(cfg, 'facebook_label'), true) : '') +
      (mail ? link('mailto:' + mail, 'mail', 'Email', mail, false) : '') +
      (ig ? link(ig, 'ig', 'Instagram', cfg.get('instagram_label', 'Follow us'), true) : '');

    qs('#about-contact').innerHTML =
      '<article class="info"><h2 class="info__title">' + icon('shield') + 'Disclaimer</h2>' + rich(text(cfg, 'disclaimer')) + '</article>' +
      '<article class="info"><h2 class="info__title">' + icon('pin').replace('pin', 'pin') + 'Connect with us</h2><ul class="links">' + links + '</ul></article>';

    const query = text(cfg, 'campus_map_query');
    const photo = imageUrl(cfg.get('campus_image', ''));
    const mapsLink = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(query);
    qs('#about-campus').innerHTML =
      '<div class="campus__info"><h2 class="campus__title">Campus location</h2>' +
        '<p class="campus__name">Lydia D. Villangca Trade School</p>' +
        '<p class="campus__addr">' + esc(text(cfg, 'campus_address')) + '</p>' +
        '<a class="btn" href="' + esc(mapsLink) + '" target="_blank" rel="noopener">Open in Google Maps</a></div>' +
      '<div class="campus__map">' + (photo
        ? '<img src="' + esc(photo) + '" alt="Aerial view of the campus" loading="lazy">'
        : '<iframe title="Map of the campus" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="https://www.google.com/maps?q=' + encodeURIComponent(query) + '&z=17&t=k&output=embed"></iframe>') +
      '</div>';
  }

  const jobs = [
    [qs('#about-lede'), renderIntro],
    [qs('#about-pillars'), renderCore],
    [qs('#about-numbers'), renderNumbers],
    [qs('#about-glass'), renderGlass],
    [qs('#about-orgs'), renderOrgs],
    [qs('#about-contact'), renderContact],
  ];
  Promise.allSettled(jobs.map(([el, job]) => run(el, job))).then(() => S.loader.hide());
})();
