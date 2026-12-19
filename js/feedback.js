/* ==========================================================================
   SSLG · feedback.js     (needs main.js loaded first)

   The whole page points at one Google Form. Change it from the CONFIG tab:
     feedback_url    link to the form (default: the SSLG form)
     feedback_lede   the line beside the page title
     email           optional "prefer email?" address (shared with the About page)
   ========================================================================== */
(function () {
  'use strict';

  const S = window.SSLG;
  const { qs, esc, safeUrl, getConfig } = S;

  const DEFAULT_URL = 'https://forms.gle/Wm6TVNKstSuJEFLV7';
  const DEFAULT_EMAIL = 'ldvtsslg@gmail.com';
  const DEFAULT_LEDE = 'Your voice shapes what we do. Send us your feedback, requests, and concerns.';

  const KINDS = [
    { title: 'Feedback', text: 'Tell us what is working and what is not, about our programs, services, and projects.',
      icon: '<path d="M4 5h16v11H9l-5 4z"/>' },
    { title: 'Requests', text: 'Ask the SSLG for support, a project, or an action on something that affects learners.',
      icon: '<path d="M7 3h8l4 4v14H7z"/><path d="M15 3v4h4"/><path d="M10 13h6M10 17h4"/>' },
    { title: 'Suggestions', text: 'Share ideas for activities, improvements, or ways to make student government better.',
      icon: '<path d="M9 18h6"/><path d="M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/>' },
    { title: 'Concerns', text: 'Raise an issue that you want the learner government to know about.',
      icon: '<path d="M12 3l9 16H3z"/><path d="M12 10v4"/><path d="M12 17v.5"/>' },
  ];
  const STEPS = ['Open the form', 'Choose what you are sending and add the details', 'Submit it to the SSLG'];

  getConfig().then((cfg) => {
    qs('#fb-lede').textContent = cfg.get('feedback_lede', DEFAULT_LEDE);

    const url = safeUrl(cfg.get('feedback_url', DEFAULT_URL)) || DEFAULT_URL;
    qs('#fb-panel').innerHTML =
      '<div class="fb__panel">' +
        '<div><h2 class="fb__title">Share your feedback or request</h2>' +
          '<p class="fb__text">Use our online form to reach the Supreme Secondary Learner Government. It takes a few minutes and works on any phone or computer.</p>' +
          '<div class="fb__cta"><a class="btn btn--lg" href="' + esc(url) + '" target="_blank" rel="noopener">Open the form' +
            '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5H5V6h5"/></svg></a>' +
          '<span class="fb__hint">Opens Google Forms in a new tab.</span></div></div>' +
        '<ol class="fb__steps">' + STEPS.map((t, i) => '<li><b aria-hidden="true">' + (i + 1) + '</b><span>' + esc(t) + '</span></li>').join('') + '</ol>' +
      '</div>';

    qs('#fb-kinds').innerHTML = KINDS.map((k) =>
      '<article class="kind"><span class="kind__icon"><svg viewBox="0 0 24 24" aria-hidden="true">' + k.icon + '</svg></span><h3>' + esc(k.title) + '</h3><p>' + esc(k.text) + '</p></article>').join('');

    const mail = cfg.get('email', DEFAULT_EMAIL).trim();
    if (mail) {
      qs('#fb-alt').innerHTML = '<article class="info"><h2 class="info__title">Prefer email?</h2><p>You can also write to us at <strong><a href="mailto:' + esc(mail) + '">' + esc(mail) + '</a></strong>.</p></article>';
    }
  }).finally(() => S.loader.hide());
})();
