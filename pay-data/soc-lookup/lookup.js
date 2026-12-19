/* Free Job Title → California SB 464 SOC job category lookup. Client-side only; loads ../data/soc-titles.json from this site. */
(function () {
  'use strict';
  const P = window.PDR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX = 10;
  let matcher = null;
  const status = (t) => { $('lookupStatus').textContent = t; };

  $('catTable').innerHTML = '<thead><tr><th>#</th><th>Code</th><th>Job category</th></tr></thead><tbody>' +
    P.CA_JOB_CATEGORIES.map(([c, n], i) => '<tr><td>' + (i + 1) + '</td><td><code>' + c + '</code></td><td>' + esc(n) + '</td></tr>').join('') + '</tbody>';

  fetch('../data/soc-titles.json').then(r => r.json()).then(d => {
    matcher = new P.SocMatcher(d);
    status('Ready · ' + d.titles.length.toLocaleString() + ' O*NET titles loaded.');
    if ($('titles').value.trim()) lookup();
  }).catch(() => status('Could not load the title list. Refresh to try again.'));

  function confClass(c) { return c >= 0.85 ? 'hi' : c >= 0.6 ? 'mid' : 'lo'; }
  function lookup() {
    let list = $('titles').value.split(/\r?\n|;|\t/).map(s => s.trim()).filter(Boolean);
    if (!list.length) { $('results').innerHTML = ''; status('Type a job title first.'); return; }
    let note = '';
    if (list.length > MAX) { note = ' Showing the first ' + MAX + ' of ' + list.length + ' titles. For a whole payroll file, use the Pay Data Report Builder.'; list = list.slice(0, MAX); }
    if (!matcher) { status('Still loading the title list…'); return; }
    $('results').innerHTML = list.map(t => {
      const s = matcher.suggest(t);
      if (!s.category) return '<article class="result-card" data-title="' + esc(t) + '"><div class="rt">' + esc(t) + '</div><div><span class="bad">No confident match</span><div class="meta">Try a more common form of the title, or map it by hand in the Pay Data Report Builder.</div></div></article>';
      const alts = (s.alternatives || []).filter(c => P.CA_JOB_CATEGORY_NAME[c]).map(c => c + ' ' + esc(P.CA_JOB_CATEGORY_NAME[c]));
      return '<article class="result-card" data-title="' + esc(t) + '" data-category="' + esc(s.category) + '">' +
        '<div class="rt">' + esc(t) + '</div><div>' +
        '<div><span class="code">' + esc(s.category) + '</span> <span class="cat-name">' + esc(P.CA_JOB_CATEGORY_NAME[s.category] || '') + '</span></div>' +
        '<div class="meta">Detailed SOC: <code>' + esc(s.soc || 'n/a') + '</code> ' + esc(s.soc ? (matcher.occupations[s.soc] || '') : '') + (s.matchedTitle ? ' · closest O*NET title: “' + esc(s.matchedTitle) + '”' : '') + '</div>' +
        '<div class="meta"><span class="conf ' + confClass(s.confidence) + '">' + Math.round(s.confidence * 100) + '% confidence</span> · ' + esc(s.method) + (alts.length ? ' · other possibilities: ' + alts.join('; ') : '') + '</div>' +
        '</div></article>';
    }).join('');
    status(list.length + ' title' + (list.length === 1 ? '' : 's') + ' matched.' + note);
  }
  $('btnLookup').addEventListener('click', lookup);
  let timer = null;
  $('titles').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(lookup, 200); });
  $('btnSample').addEventListener('click', () => { $('titles').value = ['Line Cook', 'Shift Supervisor', 'Registered Nurse', 'Delivery Driver', 'Chief Executive Officer', 'Software Developer', 'Housekeeper', 'Cashier'].join('\n'); lookup(); });
  $('btnClearLookup').addEventListener('click', () => { $('titles').value = ''; $('results').innerHTML = ''; status('Cleared.'); $('titles').focus(); });
})();
