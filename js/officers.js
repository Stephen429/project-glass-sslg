/* ==========================================================================
   SSLG · officers.js     (needs main.js and duties-data.js loaded first)

   Everything about people comes from the ROSTER tab (the "Officers" sheet):
     name | position | category | photo | room | order | active | committee_positions

     category              Executive  or  Representative
     position              e.g. President, Vice President, Secretary, Treasurer, Auditor,
                           Public Information Officer, Protocol Officer,
                           Grade 7 Representative ... Grade 12 Representative
     room                  shown under the name, e.g. "12-Uranus, SHS Bldg., 4th Floor"
     order (optional)      1, 2, 3 ... to override the default order
                           (default: President to Protocol Officer, Grade 7 to Grade 12)
     committee_positions   one or more entries separated by ;   Example:
                             Communications Committee Chairperson
                             Finance Committee Co-Chairperson; Welfare Committee Member
                           Everyone with the same committee name is grouped together
                           automatically. Committee-only members (no executive/representative
                           role) can have their own rows, with a blank category.

   The "Duties and functions" text lives in js/duties-data.js.
   Preview with sample content:  officers.html?demo=1
   ========================================================================== */
(function () {
  'use strict';

  const S = window.SSLG;
  const { qs, qsa, esc, imageUrl, pick, isPublished, state, fetchSheet, getConfig, DEMO, placeholder, useSamples } = S;
  const DUTIES = window.SSLG_DUTIES;

  const PANELS = [
    { id: 'executives', label: 'Executives', icon: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-6.5 7-6.5s7 2.6 7 6.5"/>' },
    { id: 'representatives', label: 'Representatives', icon: '<circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2.4"/><path d="M3 19c0-3.2 2.7-5.2 6-5.2s6 2 6 5.2"/><path d="M16 14.2c2.6 0 5 1.5 5 4.3"/>' },
    { id: 'duties', label: 'Duties & functions', icon: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/><path d="M10 12h6M10 16h6"/>' },
    { id: 'committees', label: 'Committees', icon: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>' },
  ];
  const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';

  /* ---------- helpers ---------- */
  const initials = (n) => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
  const tidy = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s:,\-–—]+|[\s:,\-–—]+$/g, '');
  const titleCase = (s) => (s === s.toLowerCase() ? s.replace(/\b\w/g, (c) => c.toUpperCase()) : s);

  function photoHtml(src, name, cls) {
    return src
      ? '<img src="' + esc(src) + '" alt="' + esc(cls === 'lazy-alt' ? '' : name) + '" data-i="' + esc(initials(name)) + '" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement(\'b\'),{textContent:this.dataset.i}))">'
      : '<b>' + esc(initials(name)) + '</b>';
  }

  const EXEC_RANK = [[/vice/i, 2], [/president/i, 1], [/secretary/i, 3], [/treasurer/i, 4], [/auditor/i, 5], [/public information|\bpio\b/i, 6], [/protocol/i, 7]];
  const execRank = (pos) => { for (const [re, n] of EXEC_RANK) if (re.test(pos)) return n; return 99; };

  function kindOf(r, position) {
    const cat = String(pick(r, 'category', 'group', 'type')).toLowerCase();
    if (/exec/.test(cat)) return 'exec';
    if (/rep/.test(cat)) return 'rep';
    if (cat) return 'other';
    if (/representative/i.test(position)) return 'rep';
    if (execRank(position) < 99) return 'exec';
    return 'other';
  }
  const gradeOf = (r, position) => {
    const m = String(pick(r, 'grade', 'grade_level') || position).match(/(?:grade\s*)?\b(7|8|9|10|11|12)\b/i);
    return m ? parseInt(m[1], 10) : 0;
  };

  /** "Communications Committee Co-Chairperson" -> { committee: "Communications Committee", role: "Co-Chairperson" } */
  function parseCommittee(entry) {
    let m = entry.match(/^(.*?\bCommittee)\b[\s:,\-–—]*(.*)$/i);
    if (m) return { committee: tidy(m[1]), role: titleCase(tidy(m[2])) || 'Member' };
    m = entry.match(/^(.*?)[\s:,\-–—]+(Co-?\s?Chair(?:person|man|woman)?|Vice[- ]Chair(?:person|man|woman)?|Chair(?:person|man|woman)?|Head|Secretary|Members?)$/i);
    if (m) return { committee: tidy(m[1]) + ' Committee', role: titleCase(tidy(m[2])) };
    return { committee: tidy(entry) + ' Committee', role: 'Member' };
  }
  const committeeKey = (name) => name.toLowerCase().replace(/\bcommittee\b/g, '').replace(/\s+/g, ' ').trim();
  const roleRank = (role) => (/co-?\s?chair|vice/i.test(role) ? 1 : /chair|head/i.test(role) ? 0 : /secretary/i.test(role) ? 2 : 3);
  const roleClass = (role) => (roleRank(role) === 0 ? ' role--chair' : roleRank(role) === 1 ? ' role--co' : '');

  /* ---------- data ---------- */
  function sampleRoster() {
    const ex = ['President', 'Vice President', 'Secretary', 'Treasurer', 'Auditor', 'Public Information Officer', 'Protocol Officer'];
    const rows = ex.map((position, i) => ({ name: 'Officer Name', position, category: 'Executive', room: '12-Section, SHS Bldg., 3rd Floor', _sample: true, i }));
    [7, 8, 9, 10, 11, 12].forEach((g) => [1, 2].forEach(() => rows.push({ name: 'Officer Name', position: 'Grade ' + g + ' Representative', category: 'Representative', room: g + '-Section, Building, Floor', _sample: true })));
    const comms = [['Communications Committee', 'Chairperson'], ['Communications Committee', 'Co-Chairperson'], ['Communications Committee', 'Member'], ['Finance Committee', 'Chairperson'], ['Finance Committee', 'Co-Chairperson'], ['Finance Committee', 'Member'], ['Learners’ Welfare Committee', 'Chairperson'], ['Learners’ Welfare Committee', 'Member']];
    comms.forEach(([c, r]) => rows.push({ name: 'Committee Member', position: '', category: '', committee_positions: c + ' ' + r, _sample: true }));
    return rows;
  }

  let people = [];
  let sample = false;

  async function loadPeople() {
    const cfg = await getConfig();
    let rows = DEMO ? [] : (await fetchSheet('ROSTER')).filter((r) => pick(r, 'name', 'full_name') && isPublished(r));
    sample = false;
    if (!rows.length && useSamples(cfg)) { rows = sampleRoster(); sample = true; }

    people = rows.map((r, i) => {
      const position = pick(r, 'position', 'role', 'title');
      const order = parseFloat(r.order);
      return {
        i,
        name: pick(r, 'name', 'full_name'),
        position,
        kind: kindOf(r, position),
        grade: gradeOf(r, position),
        order: isNaN(order) ? null : order,
        room: pick(r, 'room', 'location', 'section', 'classroom', 'room_location'),
        photo: r._sample ? placeholder.photo() : imageUrl(r.photo),
        committees: String(pick(r, 'committee_positions', 'committee_position', 'committees', 'committee'))
          .split(/[;|\n]+/).map(tidy).filter(Boolean).map(parseCommittee),
      };
    });
  }

  /* ---------- cards ---------- */
  function personCard(p) {
    return '<article class="pcard"><span class="pcard__photo">' + photoHtml(p.photo, p.name) + '</span>' +
      '<span class="pcard__info"><h3 class="pcard__name">' + esc(p.name) + '</h3>' +
      (p.position ? '<span class="pill">' + esc(p.position) + '</span>' : '') +
      (p.room ? '<span class="pcard__loc">' + PIN + '<span>' + esc(p.room) + '</span></span>' : '') +
      '</span></article>';
  }

  function sortBy(list, rankFn) {
    const hasOrder = list.some((p) => p.order !== null);
    return list.slice().sort((a, b) => (hasOrder ? (a.order ?? 1e3) - (b.order ?? 1e3) : 0) || rankFn(a) - rankFn(b) || a.i - b.i);
  }

  function renderExecutives() {
    const box = qs('#exec-grid');
    const list = sortBy(people.filter((p) => p.kind === 'exec'), (p) => execRank(p.position));
    box.innerHTML = list.length ? list.map(personCard).join('') : '<p class="state">Executive officers will appear here.</p>';
    return list.length;
  }

  function renderReps() {
    const box = qs('#rep-groups');
    const list = sortBy(people.filter((p) => p.kind === 'rep'), (p) => p.grade || 99);
    if (!list.length) { box.innerHTML = '<p class="state">Grade level representatives will appear here.</p>'; return 0; }
    const groups = new Map();
    list.sort((a, b) => (a.grade || 99) - (b.grade || 99)).forEach((p) => {
      const key = p.grade ? 'Grade ' + p.grade : 'Representatives';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });
    box.innerHTML = Array.from(groups, ([title, items]) =>
      '<section class="rgroup"><div class="rgroup__head"><h3 class="rgroup__title">' + esc(title) + '</h3><span class="rgroup__n">' +
      items.length + (items.length === 1 ? ' representative' : ' representatives') + '</span></div>' +
      '<div class="pgrid">' + items.map(personCard).join('') + '</div></section>').join('');
    return list.length;
  }

  /* ---------- duties ---------- */
  function holderChip(p) {
    return '<span class="holder"><span class="holder__ph">' + photoHtml(p.photo, p.name, 'lazy-alt') + '</span>' + esc(p.name) + '</span>';
  }

  function renderDuties() {
    qs('#duties-lede').textContent = DUTIES.article + ' · ' + DUTIES.title;
    qs('#duties-note').textContent = 'Taken from the ' + DUTIES.source + '. Each office shows who currently holds it.';

    qs('#duties-list').innerHTML = DUTIES.sections.map((sec, n) => {
      const inc = new RegExp(sec.match, 'i');
      const exc = sec.exclude ? new RegExp(sec.exclude, 'i') : null;
      const holders = people.filter((p) => (p.kind === 'exec' || p.kind === 'rep') && inc.test(p.position) && !(exc && exc.test(p.position)));
      return '<details class="duty"' + (n === 0 ? ' open' : '') + '>' +
        '<summary class="duty__head"><span class="duty__no">Section ' + (n + 1) + '</span><span class="duty__title">' + esc(sec.title) + '</span>' +
        '<svg class="duty__chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary>' +
        '<div class="duty__body">' +
          (holders.length ? '<div class="duty__holders" aria-label="Current officeholders">' + holders.map(holderChip).join('') + '</div>' : '') +
          '<p class="duty__intro">' + esc(sec.intro) + '</p>' +
          '<ol class="duty__list">' + sec.duties.map((d, k) => '<li><span class="duty__n">' + (n + 1) + '.' + (k + 1) + '</span><span>' + esc(d) + '</span></li>').join('') + '</ol>' +
        '</div></details>';
    }).join('');
  }

  const toggle = qs('#duties-toggle');
  toggle.addEventListener('click', () => {
    const open = toggle.getAttribute('aria-pressed') !== 'true';
    qsa('.duty').forEach((d) => { d.open = open; });
    toggle.setAttribute('aria-pressed', String(open));
    toggle.textContent = open ? 'Collapse all' : 'Expand all';
  });

  /* ---------- committees ---------- */
  function renderCommittees() {
    const box = qs('#committee-grid');
    const map = new Map();
    people.forEach((p) => p.committees.forEach((c) => {
      const key = committeeKey(c.committee);
      if (!key) return;
      if (!map.has(key)) map.set(key, { name: c.committee, members: [] });
      map.get(key).members.push({ p, role: c.role });
    }));

    if (!map.size) { box.innerHTML = '<p class="state">Committees will appear here once members are assigned in the “committee_positions” column.</p>'; return 0; }

    box.innerHTML = Array.from(map.values())
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => {
        const members = c.members.slice().sort((a, b) => roleRank(a.role) - roleRank(b.role) || a.p.i - b.p.i);
        return '<article class="committee"><header class="committee__head"><h3 class="committee__name">' + esc(c.name) + '</h3>' +
          '<span class="committee__n">' + members.length + (members.length === 1 ? ' member' : ' members') + '</span></header>' +
          '<ul class="members">' + members.map((m) =>
            '<li class="member"><span class="member__ph">' + photoHtml(m.p.photo, m.p.name, 'lazy-alt') + '</span>' +
            '<span class="member__txt"><span class="member__name">' + esc(m.p.name) + '</span><span class="role' + roleClass(m.role) + '">' + esc(m.role) + '</span></span></li>').join('') +
          '</ul></article>';
      }).join('');
    return map.size;
  }

  /* ---------- sub-page navigation (#hash) ---------- */
  function buildSubnav(counts) {
    qs('#subnav').innerHTML = PANELS.map((p) =>
      '<a class="subnav__link" href="#' + p.id + '" data-go="' + p.id + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + p.icon + '</svg>' +
      '<span>' + esc(p.label) + '</span>' + (counts[p.id] ? '<span class="subnav__n">' + counts[p.id] + '</span>' : '') + '</a>').join('');
  }

  function show(id, scroll) {
    if (!PANELS.some((p) => p.id === id)) id = 'executives';
    qsa('[data-panel]').forEach((el) => { el.hidden = el.dataset.panel !== id; });
    qsa('[data-go]').forEach((a) => {
      const on = a.dataset.go === id;
      if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      if (on && a.scrollIntoView && scroll === 'init') a.scrollIntoView({ inline: 'center', block: 'nearest' });
    });
    if (scroll === true) qs('.panel:not([hidden])').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  window.addEventListener('hashchange', () => show(location.hash.slice(1), true));

  /* ---------- go ---------- */
  async function start() {
    try {
      await loadPeople();
      const counts = { executives: renderExecutives(), representatives: renderReps(), committees: renderCommittees() };
      renderDuties();
      buildSubnav(counts);
      show(location.hash.slice(1), 'init');
    } catch (err) {
      console.error(err);
      ['#exec-grid', '#rep-groups', '#committee-grid'].forEach((sel) => {
        state.error(qs(sel), 'We couldn’t load the officers. Check your connection and try again.', () => { ['#exec-grid', '#rep-groups', '#committee-grid'].forEach((s) => state.loading(qs(s))); start(); });
      });
      buildSubnav({});
      show(location.hash.slice(1), 'init');
    } finally {
      S.loader.hide();
    }
  }
  start();
})();
