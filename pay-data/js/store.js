/* Storefront, pricing links, and license-gated exports. Runs after app.js.
 * Gates intercept clicks in the capture phase, so locked buttons never reach the export handlers. */
(function () {
  'use strict';
  const CFG = window.STEADFEED_STORE || {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const LS = CFG.licenseStorageKey || 'steadfeed.paydata.license';
  const IL_LS = CFG.ilLicenseStorageKey || 'steadfeed.ileprc.license';
  const YEAR = CFG.reportingYear || 2026;
  const TIER_NAME = { free: 'Free', ca: 'California Pay Data Pass', bundle: 'California + EU Bundle Pass', eu: 'EU Pay Transparency Pass', suite: 'Steadfeed Compliance Suite (CA + IL + MA + EU)' };

  const L = { tier: 'free', year: null, ref: '', key: '' };
  // California exports: ca, bundle, suite. EU Article 9 exports: eu, bundle, suite (the standalone EU Pass never unlocks US state exports).
  const allows = (need) => need === 'ca' ? (L.tier === 'ca' || L.tier === 'bundle' || L.tier === 'suite') : (L.tier === 'eu' || L.tier === 'bundle' || L.tier === 'suite');

  // ---------- pricing links ----------
  function wireBuy(id, noteId, url, label) {
    const a = $(id), note = $(noteId); if (!a) return;
    const live = typeof url === 'string' && /^https:\/\/buy\.stripe\.com\//.test(url);
    if (live) { a.href = url; a.rel = 'noopener'; a.removeAttribute('data-placeholder'); if (note) note.textContent = 'Secure checkout by Stripe.'; }
    else { a.href = '#pricing'; a.dataset.placeholder = 'true'; a.addEventListener('click', (e) => e.preventDefault()); if (note) note.textContent = 'Staging preview — checkout opens at launch.'; }
    a.textContent = label;
  }
  const P = CFG.prices || { ca: { early: 149 }, bundle: { early: 199 } };
  wireBuy('buyCa', 'buyCaNote', CFG.STRIPE_LINK_CA_EARLY, 'Buy California Pass — $' + P.ca.early);
  wireBuy('buyBundle', 'buyBundleNote', CFG.STRIPE_LINK_BUNDLE_EARLY, 'Buy CA + EU Bundle — $' + P.bundle.early);
  if (P.il) wireBuy('buyIl', 'buyIlNote', CFG.STRIPE_LINK_IL_EARLY, 'Buy Illinois EPRC Pass — $' + P.il.early);
  if (P.suite) wireBuy('buySuite', 'buySuiteNote', CFG.STRIPE_LINK_SUITE_EARLY, 'Buy Compliance Suite — $' + P.suite.early);

  // ---------- hero buttons ----------
  if ($('btnHeroDemo')) $('btnHeroDemo').addEventListener('click', () => $('btnDemo').click());
  if ($('btnHeroDrop')) $('btnHeroDrop').addEventListener('click', () => { window.PDRApp.go('load'); $('fileEmployees').click(); });

  // ---------- gates ----------
  const GATED = {
    btnCaCsv: 'ca', btnCaXlsx: 'ca', btnExportMapping: 'ca', btnAuditJson: 'ca', btnAuditPrint: 'ca',
    btnEuCsv: 'bundle', btnEuPrint: 'bundle'
  };
  function gateHtml(need) {
    if (allows(need)) return '';
    const what = need === 'ca' ? 'California workbook and SOC audit trail exports' : 'EU Article 9 export and printable report';
    const plan = need === 'ca' ? 'a California Pass or the CA + EU Bundle' : 'the EU Pay Transparency Pass or the CA + EU Bundle';
    const upsell = L.tier === 'ca' && need === 'bundle' ? ' Your California Pass does not include the EU export; the Bundle does.'
      : L.tier === 'eu' && need === 'ca' ? ' Your EU Pay Transparency Pass covers the EU Article 9 export only; California exports need a California Pass, the CA + EU Bundle or the Compliance Suite.' : '';
    return '<div class="gate-box" data-gate="' + need + '"><strong>' + (L.tier === 'free' ? 'Locked in free mode.' : 'Locked with your current pass.') + '</strong> ' + what.charAt(0).toUpperCase() + what.slice(1) +
      ' unlock with ' + plan + '.' + upsell + ' <a href="#pricing">See pricing</a> · <a href="#licenseBox">Have a license key?</a></div>';
  }
  function renderGates() {
    if ($('caGate')) $('caGate').innerHTML = gateHtml('ca');
    if ($('socGate')) $('socGate').innerHTML = gateHtml('ca');
    if ($('euGate')) $('euGate').innerHTML = gateHtml('bundle');
    for (const [id, need] of Object.entries(GATED)) {
      const b = $(id); if (!b) continue;
      const locked = !allows(need);
      b.classList.toggle('locked', locked);
      b.dataset.locked = locked ? 'true' : 'false';
      if (locked) { if (!b.dataset.label) b.dataset.label = b.textContent; b.textContent = '🔒 ' + b.dataset.label; }
      else if (b.dataset.label) { b.textContent = b.dataset.label; }
    }
    const badge = $('tierBadge');
    if (badge) badge.textContent = L.tier === 'free' ? 'Free · browser-only' : 'Unlocked · ' + TIER_NAME[L.tier];
    document.body.dataset.tier = L.tier;
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('button'); if (!b) return;
    const need = GATED[b.id]; if (!need || allows(need)) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    window.dispatchEvent(new CustomEvent('pdr:blocked', { detail: { button: b.id, need } }));
    const st = $('licenseStatus');
    if (st) { st.className = 'license-status warn'; st.textContent = (need === 'ca' ? 'That export needs a California Pass, the CA + EU Bundle or the Compliance Suite.' : 'The EU Article 9 export needs the EU Pay Transparency Pass, the CA + EU Bundle or the Compliance Suite.') + ' Paste your license key here, or see pricing above.'; }
    const box = $('licenseBox'); if (box) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, true);

  // ---------- license ----------
  function setStatus(msg, cls) { const st = $('licenseStatus'); if (st) { st.className = 'license-status ' + (cls || ''); st.textContent = msg; } }
  function unlockedMsg() {
    return L.tier === 'suite'
      ? 'Unlocked: Steadfeed Compliance Suite (Reporting Year ' + L.year + '). California workbook, SOC audit trail, and EU Article 9 export are available. The same key also unlocks the Illinois EPRC Report Builder at /pay-data/illinois/.'
      : L.tier === 'bundle'
      ? 'Unlocked: California + EU Bundle Pass (Reporting Year ' + L.year + '). California workbook, SOC audit trail, and EU Article 9 export are available.'
      : L.tier === 'eu'
      ? 'Unlocked: EU Pay Transparency Pass (Reporting Year ' + L.year + '). The EU Article 9 export and printable report are available. California exports are not included in this pass.'
      : 'Unlocked: California Pay Data Pass (Reporting Year ' + L.year + '). California workbook and SOC audit trail are available. The EU Article 9 export needs the CA + EU Bundle.';
  }
  async function applyKey(key, persist) {
    const res = await window.SteadfeedLicense.verify(key, CFG.licensePublicKey, { year: YEAR });
    if (!res.ok) { setStatus(res.message, 'bad'); return res; }
    L.tier = res.tier; L.year = res.year; L.ref = res.ref; L.key = res.key;
    if (persist) { try { localStorage.setItem(LS, res.key); if (res.tier === 'suite') localStorage.setItem(IL_LS, res.key); } catch (e) { /* private mode */ } }
    if ($('licenseInput')) $('licenseInput').value = res.key;
    setStatus(unlockedMsg(), 'ok'); renderGates();
    return res;
  }
  function clearKey() {
    try { localStorage.removeItem(LS); if (localStorage.getItem(IL_LS) === L.key) localStorage.removeItem(IL_LS); } catch (e) { /* ignore */ }
    L.tier = 'free'; L.year = null; L.ref = ''; L.key = '';
    if ($('licenseInput')) $('licenseInput').value = '';
    setStatus('License cleared. Free mode: readiness check, SOC preview and validation. Exports unlock with a license key.', '');
    renderGates();
  }
  if ($('btnUnlock')) $('btnUnlock').addEventListener('click', () => applyKey($('licenseInput').value, true));
  if ($('licenseInput')) $('licenseInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); applyKey($('licenseInput').value, true); } });
  if ($('btnClearLicense')) $('btnClearLicense').addEventListener('click', clearKey);

  // ---------- SOC audit trail (paid, California tier) ----------
  function auditRows() {
    const S = window.PDRApp.state;
    return Object.values(S.socMap).sort((a, b) => a.title.localeCompare(b.title)).map(d => ({
      job_title: d.title, headcount: d.headcount, suggested_category: d.suggestedCategory || '',
      suggested_category_name: window.PDR.CA_JOB_CATEGORY_NAME[d.suggestedCategory] || '', suggested_soc_detailed: d.suggestedSoc || '',
      closest_onet_title: d.matchedTitle || '', confidence: d.confidence, match_method: d.method,
      final_category: d.final || '', final_category_name: window.PDR.CA_JOB_CATEGORY_NAME[d.final] || '',
      status: d.status, decided_how: d.decidedHow || '', decided_at: d.decidedAt || '', note: d.note || ''
    }));
  }
  function auditDoc() {
    const S = window.PDRApp.state; const rows = auditRows();
    const c = { pending: 0, confirmed: 0, overridden: 0 }; rows.forEach(r => c[r.status] = (c[r.status] || 0) + 1);
    return {
      document: 'Steadfeed Pay Data Report Builder — SOC job category mapping audit trail',
      reporting_year: YEAR, generated_at: new Date().toISOString(), source_file: S.loadedName || '',
      license: { tier: L.tier, ref: L.ref },
      category_basis: 'California CRD Nov 16, 2026 preliminary Job Category Mapping Table (23 categories). Preliminary planning format.',
      title_source: 'O*NET 30.0 Database (USDOL/ETA), CC BY 4.0, modified by Steadfeed',
      summary: { unique_titles: rows.length, ...c },
      decisions: rows,
      notice: 'Analysis and formatting aid, not legal advice; you upload to CRD yourself.'
    };
  }
  if ($('btnAuditJson')) $('btnAuditJson').addEventListener('click', () => {
    if (!Object.keys(window.PDRApp.state.socMap).length) return alert('Load data first.');
    window.PDRApp.download('soc-mapping-audit-trail.json', JSON.stringify(auditDoc(), null, 2), 'application/json');
  });
  if ($('btnAuditPrint')) $('btnAuditPrint').addEventListener('click', () => {
    const S = window.PDRApp.state; if (!Object.keys(S.socMap).length) return alert('Load data first.');
    const d = auditDoc();
    window.PDRApp.printHtml('<h1>SOC job category mapping audit trail</h1><p>Reporting Year ' + YEAR + ' · Prepared ' + esc(new Date().toLocaleString()) +
      ' · Source file: ' + esc(d.source_file || 'n/a') + ' · License: ' + esc(TIER_NAME[L.tier]) + (L.ref ? ' (' + esc(L.ref) + ')' : '') + '</p>' +
      '<p>' + esc(d.category_basis) + '</p><p>' + d.summary.unique_titles + ' unique titles · ' + d.summary.confirmed + ' confirmed · ' + d.summary.overridden + ' changed by reviewer · ' + d.summary.pending + ' still pending</p>' +
      '<table class="data small"><thead><tr><th>Job title</th><th>People</th><th>Suggested</th><th>Closest O*NET title</th><th>Confidence</th><th>Final category</th><th>Status</th><th>Decided</th><th>Note</th></tr></thead><tbody>' +
      d.decisions.map(r => '<tr><td>' + esc(r.job_title) + '</td><td>' + r.headcount + '</td><td>' + esc(r.suggested_category) + '</td><td>' + esc(r.closest_onet_title) + '</td><td>' + Math.round((r.confidence || 0) * 100) + '%</td><td>' + esc(r.final_category ? r.final_category + ' ' + r.final_category_name : '') + '</td><td>' + esc(r.status) + '</td><td>' + esc((r.decided_at || '').replace('T', ' ').slice(0, 16)) + (r.decided_how ? ' · ' + esc(r.decided_how) : '') + '</td><td>' + esc(r.note) + '</td></tr>').join('') +
      '</tbody></table><p><strong>' + esc(d.notice) + '</strong></p>');
  });

  // ---------- restore saved license ----------
  (async function init() {
    renderGates();
    let saved = null; try { saved = localStorage.getItem(LS) || localStorage.getItem(IL_LS); } catch (e) { /* ignore */ }
    if (saved) {
      const res = await applyKey(saved, false);
      if (!res.ok) { try { localStorage.removeItem(LS); } catch (e) { /* ignore */ } setStatus('Your saved license key could not be verified. Paste it again from your receipt email.', 'bad'); }
    }
    window.SteadfeedStore = { state: L, allows };
    window.dispatchEvent(new CustomEvent('pdr:store-ready'));
  })();
})();
