/* Steadfeed Compliance Suite — Illinois EPRC Report Builder UI & License Gate */
(function () {
  'use strict';
  const E = window.ILEPRC;
  const CFG = window.STEADFEED_IL_STORE || {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = {
    rawHeaders: [],
    rawRows: [],
    colMap: {},
    titleClassOverrides: {},
    demographicOverrides: {},
    statementChecks: {},
    statementText5: '',
    statementText6: '',
    result: null,
    tier: 'free', // 'free' | 'il' | 'suite'
    licenseKey: ''
  };

  // ---------- Step Navigation ----------
  function showStep(name) {
    document.querySelectorAll('.step').forEach(s => s.classList.toggle('active', s.id === 'step-' + name));
    document.querySelectorAll('#stepNav button').forEach(b => b.classList.toggle('active', b.dataset.step === name));
    window.scrollTo({ top: Math.max(0, $('stepNav').offsetTop - 10), behavior: 'smooth' });
  }

  document.querySelectorAll('#stepNav button').forEach(btn => {
    btn.addEventListener('click', () => showStep(btn.dataset.step));
  });

  // ---------- File Parsing (CSV + XLS/XLSX via SheetJS) ----------
  function readUploadedFile(file) {
    return new Promise((resolve, reject) => {
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.csv') || name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = E.parseCSVRaw(reader.result);
          resolve({ headers: parsed.headers, rows: parsed.rows });
        };
        reader.onerror = () => reject(new Error('Could not read CSV file.'));
        reader.readAsText(file);
      } else if (window.XLSX) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const wb = window.XLSX.read(new Uint8Array(reader.result), { type: 'array', raw: false });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const aoa = window.XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
            const nonEmpty = aoa.filter(r => r.some(c => String(c ?? '').trim() !== ''));
            const headers = (nonEmpty.shift() || []).map(h => String(h ?? ''));
            const rows = nonEmpty.map(r => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? '')])));
            resolve({ headers, rows });
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = () => reject(new Error('Could not read spreadsheet file.'));
        reader.readAsArrayBuffer(file);
      } else {
        reject(new Error('Spreadsheet reader not available. Please upload a .csv file.'));
      }
    });
  }

  function loadDataset(headers, rows, label) {
    state.rawHeaders = headers;
    state.rawRows = rows;
    state.colMap = E.autoMap(headers);
    state.titleClassOverrides = {};
    state.demographicOverrides = {};
    renderMapGrid();
    recompute();
    $('loadStatus').className = 'status ok';
    $('loadStatus').textContent = 'Loaded ' + rows.length + ' rows from ' + label + ' (100% in your browser).';
    $('loadSummaryWrap').hidden = false;
  }

  async function loadSampleDataset() {
    $('loadStatus').className = 'status';
    $('loadStatus').textContent = 'Loading Sample Illinois Dataset…';
    try {
      const resp = await fetch('data/demo-illinois-payroll.csv');
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const txt = await resp.text();
      const parsed = E.parseCSVRaw(txt);
      loadDataset(parsed.headers, parsed.rows, 'Sample Illinois Employer Dataset (synthetic)');
    } catch (err) {
      $('loadStatus').className = 'status bad';
      $('loadStatus').textContent = 'Could not load sample dataset: ' + err.message;
    }
  }

  // ---------- Column Mapping UI ----------
  function renderMapGrid() {
    const grid = $('mapGrid');
    grid.innerHTML = '';
    for (const f of E.FIELDS) {
      const lbl = document.createElement('label');
      lbl.innerHTML = '<span>' + esc(f.label) + (f.req ? ' <span class="req">*</span>' : '') + '</span>';
      const sel = document.createElement('select');
      sel.dataset.field = f.key;
      const optBlank = document.createElement('option');
      optBlank.value = '';
      optBlank.textContent = '— Not mapped —';
      sel.appendChild(optBlank);
      for (const h of state.rawHeaders) {
        const o = document.createElement('option');
        o.value = h;
        o.textContent = h;
        if (state.colMap[f.key] === h) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => {
        state.colMap[f.key] = sel.value;
      });
      lbl.appendChild(sel);
      grid.appendChild(lbl);
    }
  }

  // ---------- Recompute Engine & Render All Views ----------
  function recompute() {
    if (!state.rawRows.length) return;
    const opts = {
      reportingYear: Number($('optYear').value) || 2026,
      salariedRateMode: $('optSalariedRate').value,
      fillSalariedHours: $('optFillSalaried').value === 'yes',
      fullYearHours: Number($('optFullHours').value) || 2080,
      titleClassOverrides: state.titleClassOverrides,
      demographicOverrides: state.demographicOverrides
    };
    const res = E.prepareIllinoisRows(state.rawRows, state.colMap, opts);
    state.result = res;

    renderLoadSummary(res);
    renderDemographics(res);
    renderTitles(res);
    renderStatement(res);
    renderExport(res);
  }

  function renderLoadSummary(res) {
    const st = res.stats;
    const kpis = [
      { num: st.totalRows, lbl: 'Position Rows Processed', cls: '' },
      { num: st.uniqueEmployees, lbl: 'Unique Illinois Employees', cls: '' },
      { num: res.blockers.length, lbl: 'Upload Blockers Remaining', cls: res.blockers.length ? 'is-bad' : 'is-ok' },
      { num: res.demographicsToResolve.length, lbl: 'Jan 1, 2027 Demographic Blockers', cls: res.demographicsToResolve.length ? 'is-bad' : 'is-ok' },
      { num: res.warnings.length, lbl: 'Warnings to Review', cls: res.warnings.length ? 'is-warn' : 'is-ok' }
    ];
    $('loadKpis').innerHTML = kpis.map(k =>
      '<div class="kpi-card ' + k.cls + '"><div class="kpi-num">' + k.num + '</div><div class="kpi-lbl">' + esc(k.lbl) + '</div></div>'
    ).join('');

    const pills = [
      st.paddedSsnCount + ' leading-zero SSNs preserved',
      st.scrubbedSpacesCount + ' stray spaces auto-scrubbed',
      st.roundedWagesCount + ' wages rounded to nearest $100',
      st.roundedHoursCount + ' hours rounded to whole hour',
      st.normalizedCountyCount + ' county spellings standardized',
      st.estimatedSalariedHoursCount + ' salaried hours estimated (assumption)'
    ];
    $('fixPills').innerHTML = pills.map(p => '<span class="fix-pill">✓ ' + esc(p) + '</span>').join('');

    if (res.multiRowEmployees.length) {
      $('multiRowNotice').innerHTML = '<div class="alert-box ok"><strong>Multi-row employee history supported:</strong> Detected ' +
        res.multiRowEmployees.length + ' employee(s) with multiple position rows (promotions/transfers/rehires). Each position exports on its own IDOL row.</div>';
    } else {
      $('multiRowNotice').innerHTML = '';
    }
  }

  function renderDemographics(res) {
    const count = res.demographicsToResolve.length;
    const badge = $('badgeDemo');
    badge.textContent = String(count);
    badge.className = 'step-badge' + (count === 0 ? ' ok' : '');

    if (count === 0) {
      $('demoAlert').innerHTML = '<div class="alert-box ok"><strong>All clear for Jan 1, 2027!</strong> Zero blank or "Prefer not to identify" Gender, Race, or Ethnicity rows remain.</div>';
      $('demoTableWrap').hidden = true;
      return;
    }

    $('demoAlert').innerHTML = '<div class="alert-box bad"><strong>' + count + ' row(s) will be rejected by IDOL starting Jan 1, 2027.</strong> Resolve each flagged employee below using employment records or observer identification (IDOL FAQ 21). Steadfeed never guesses demographics.</div>';
    $('demoTableWrap').hidden = false;

    const tbody = $('demoTable').querySelector('tbody');
    tbody.innerHTML = '';
    for (const item of res.demographicsToResolve) {
      const tr = document.createElement('tr');
      const flaggedDesc = item.fields.map(f => esc(f.field) + ': "' + esc(f.original || 'blank') + '"').join('<br>');
      const controlsCell = document.createElement('td');

      for (const f of item.fields) {
        const wrap = document.createElement('div');
        wrap.className = 'demo-resolve-item';
        const sel = document.createElement('select');
        sel.setAttribute('aria-label', 'Resolve ' + f.field + ' for ' + item.name);
        const defOpt = document.createElement('option');
        defOpt.value = '';
        defOpt.textContent = 'Select ' + f.field + '…';
        sel.appendChild(defOpt);
        const choices = f.field === 'Gender' ? E.GENDERS : f.field === 'Race' ? E.RACES : E.ETHNICITIES;
        for (const c of choices) {
          const o = document.createElement('option');
          o.value = c;
          o.textContent = c;
          sel.appendChild(o);
        }
        sel.addEventListener('change', () => {
          if (!sel.value) return;
          if (!state.demographicOverrides[item.row]) state.demographicOverrides[item.row] = {};
          state.demographicOverrides[item.row][f.field] = sel.value;
          recompute();
        });
        wrap.appendChild(sel);
        controlsCell.appendChild(wrap);
      }

      tr.innerHTML = '<td>' + item.row + '</td><td><strong>' + esc(item.name) + '</strong></td><td class="mono">' + esc(item.ssn) + '</td><td>' + esc(item.jobTitle) + '</td><td class="bad">' + flaggedDesc + '</td>';
      tr.appendChild(controlsCell);
      tbody.appendChild(tr);
    }
  }

  function renderTitles(res) {
    const conflicts = res.titleConflicts.length;
    const badge = $('badgeTitles');
    badge.textContent = conflicts ? (conflicts + ' conflict') : String(res.titleSummary.length);
    badge.className = 'step-badge' + (conflicts ? '' : ' ok');

    $('titleAlert').innerHTML = conflicts
      ? '<div class="alert-box bad"><strong>' + conflicts + ' Job Title conflict(s) found!</strong> IDOL rejects files where the same JobTitle appears under two different JobClassifications. Pick one classification below to fix all rows automatically.</div>'
      : '<div class="alert-box ok"><strong>One-title-one-category verified:</strong> All ' + res.titleSummary.length + ' unique job titles map consistently to a single exact IDOL JobClassification.</div>';

    const tbody = $('titleTable').querySelector('tbody');
    tbody.innerHTML = '';
    for (const t of res.titleSummary) {
      const tr = document.createElement('tr');
      const sel = document.createElement('select');
      sel.setAttribute('aria-label', 'Classification for ' + t.title);
      for (const c of E.JOB_CLASSIFICATIONS) {
        const o = document.createElement('option');
        o.value = c;
        o.textContent = c;
        if (t.classification === c) o.selected = true;
        sel.appendChild(o);
      }
      sel.addEventListener('change', () => {
        state.titleClassOverrides[t.title] = sel.value;
        recompute();
      });
      const tdSel = document.createElement('td');
      tdSel.appendChild(sel);
      const statusHtml = t.conflict ? '<span class="bad">Conflict (' + t.classes.length + ')</span>' : '<span class="ok">Consistent</span>';
      tr.innerHTML = '<td><strong>' + esc(t.title) + '</strong></td><td>' + t.count + '</td><td>' + statusHtml + '</td>';
      tr.appendChild(tdSel);
      tbody.appendChild(tr);
    }
  }

  function renderStatement(res) {
    // Gap table
    const gaps = E.computeCategoryGaps(res.rows);
    const tbody = $('gapTable').querySelector('tbody');
    tbody.innerHTML = gaps.map(g => {
      const fmtMoney = (n, cnt) => cnt ? ('$' + n.toLocaleString('en-US') + ' (' + cnt + ')') : '—';
      const fmtGap = (p) => p === null ? '—' : ((p > 0 ? '+' : '') + p.toFixed(1) + '%');
      const flag = g.flagReview ? '<span class="warn">Review factors</span>' : '<span class="ok">Aligned</span>';
      return '<tr><td><strong>' + esc(g.classification) + '</strong></td><td>' + g.count + '</td><td>' +
        fmtMoney(g.maleMean, g.maleCount) + '</td><td>' + fmtMoney(g.femaleMean, g.femaleCount) + '</td><td>' + fmtGap(g.genderGapPct) + '</td><td>' +
        fmtMoney(g.whiteNonHispMean, g.whiteNonHispCount) + '</td><td>' + fmtMoney(g.minorityMean, g.minorityCount) + '</td><td>' + fmtGap(g.minorityGapPct) + '</td><td>' + flag + '</td></tr>';
    }).join('');

    // 6-point checklist (render once or preserve edits)
    const list = $('statementList');
    if (!list.dataset.rendered) {
      list.dataset.rendered = '1';
      list.innerHTML = E.COMPLIANCE_STATEMENT_ITEMS.map(item => {
        const extra = item.freeText
          ? '<textarea id="stmtText' + item.num + '" placeholder="' + esc(item.placeholder) + '"></textarea>'
          : '';
        return '<div class="stmt-card"><label class="stmt-check"><input type="checkbox" id="stmtChk' + item.num + '"> <span>' +
          item.num + '. ' + esc(item.title) + '</span></label><p class="muted small stmt-prompt">' + esc(item.prompt) + '</p>' + extra + '</div>';
      }).join('');
      const t5 = $('stmtText5'), t6 = $('stmtText6');
      if (t5) t5.addEventListener('input', () => { state.statementText5 = t5.value; });
      if (t6) t6.addEventListener('input', () => { state.statementText6 = t6.value; });
    }
  }

  function buildStatementText() {
    const lines = [
      'ILLINOIS EQUAL PAY COMPLIANCE STATEMENT — OFFICER PREP SHEET (IDOL FAQ 17)',
      'Prepared with Steadfeed Compliance Suite (formatting aid, not legal advice)',
      'Reporting Year: ' + ($('optYear').value || '2026'),
      ''
    ];
    for (const item of E.COMPLIANCE_STATEMENT_ITEMS) {
      const checked = $('stmtChk' + item.num) && $('stmtChk' + item.num).checked ? '[x]' : '[ ]';
      lines.push(checked + ' ' + item.num + '. ' + item.title);
      lines.push('    ' + item.prompt);
      if (item.freeText) {
        const val = ($('stmtText' + item.num) ? $('stmtText' + item.num).value.trim() : '') || '(Draft answer here before portal submission)';
        lines.push('    Draft Answer: ' + val);
      }
      lines.push('');
    }
    return lines.join('\n');
  }

  function renderExport(res) {
    if (res.blockers.length) {
      $('exportAlert').innerHTML = '<div class="alert-box bad"><strong>' + res.blockers.length + ' upload blocker(s) must be resolved before uploading to IDOL:</strong><ul>' +
        res.blockers.slice(0, 8).map(b => '<li>Row ' + esc(b.row) + ' (' + esc(b.col) + '): ' + esc(b.msg) + '</li>').join('') +
        (res.blockers.length > 8 ? '<li>…and ' + (res.blockers.length - 8) + ' more.</li>' : '') + '</ul></div>';
    } else {
      $('exportAlert').innerHTML = '<div class="alert-box ok"><strong>Ready for IDOL upload!</strong> 0 blockers across ' + res.rows.length + ' rows. All 16 headers, leading-zero SSNs, $100 wage rounding, and Jan 1, 2027 demographic rules pass.</div>';
    }

    const thead = $('previewTable').querySelector('thead');
    const tbody = $('previewTable').querySelector('tbody');
    thead.innerHTML = '<tr>' + E.IDOL_HEADERS.map(h => '<th class="mono">' + esc(h) + '</th>').join('') + '</tr>';
    tbody.innerHTML = res.rows.slice(0, 15).map(r =>
      '<tr>' + E.IDOL_HEADERS.map(h => '<td class="' + (h === 'SSN' || h === 'Wages' || h === 'BaseHourlyRate' ? 'mono' : '') + '">' + esc(r[h]) + '</td>').join('') + '</tr>'
    ).join('');
  }

  // ---------- Downloads & License Gate ----------
  function isUnlocked() {
    return state.tier === 'il' || state.tier === 'suite';
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportCsv() {
    if (!state.result) { $('exportStatus').textContent = 'Load payroll data first.'; return; }
    if (!isUnlocked()) {
      $('exportStatus').className = 'status warn';
      $('exportStatus').textContent = 'Locked in Demo / Free Preview mode. Unlock with an Illinois EPRC Pass ($149) or Steadfeed Compliance Suite ($249) key below.';
      return;
    }
    const csv = E.exportIdolCSV(state.result.rows);
    const yr = $('optYear').value || '2026';
    triggerDownload('illinois-eprc-' + yr + '-idol-upload.csv', csv, 'text/csv;charset=utf-8');
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded exact 16-column IDOL CSV (' + state.result.rows.length + ' rows).';
  }

  function exportXlsx() {
    if (!state.result) { $('exportStatus').textContent = 'Load payroll data first.'; return; }
    if (!isUnlocked()) {
      $('exportStatus').className = 'status warn';
      $('exportStatus').textContent = 'Locked in Demo / Free Preview mode. Unlock with an Illinois EPRC Pass ($149) or Steadfeed Compliance Suite ($249) key below.';
      return;
    }
    if (!window.XLSX) { $('exportStatus').textContent = 'Excel library unavailable.'; return; }
    const wb = window.XLSX.utils.book_new();
    const aoa = [E.IDOL_HEADERS, ...state.result.rows.map(r => E.IDOL_HEADERS.map(h => r[h] ?? ''))];
    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    window.XLSX.utils.book_append_sheet(wb, ws, 'IDOL_EPRC_16Col');
    const yr = $('optYear').value || '2026';
    window.XLSX.writeFile(wb, 'illinois-eprc-' + yr + '-audit.xlsx');
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded Excel audit workbook.';
  }

  function runSelfPreflight() {
    if (!state.result) { $('exportStatus').textContent = 'Load payroll data first.'; return; }
    const csv = E.exportIdolCSV(state.result.rows);
    const parsed = E.parseCSVRaw(csv);
    const pf = E.preflightCheck(parsed.headers, parsed.rawRows);
    if (pf.verdict === 'PASS') {
      $('exportStatus').className = 'status ok';
      $('exportStatus').textContent = 'Pre-Flight Verification PASSED: 0 errors, ' + pf.warningCount + ' warning(s) across ' + pf.inspectedDataRows + ' rows.';
    } else {
      $('exportStatus').className = 'status bad';
      $('exportStatus').textContent = 'Pre-Flight Verification caught ' + pf.errorCount + ' blocker(s) remaining (resolve Step 3/4 first).';
    }
  }

  // ---------- Ed25519 License Verification ----------
  function b64uToBytes(s) {
    if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('bad base64url');
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  async function verifyKey(rawKey) {
    const raw = String(rawKey || '').replace(/\s+/g, '');
    if (!raw) return { ok: false, message: 'Paste your license key from your receipt email.' };
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== 'SFPD1') return { ok: false, message: 'That does not look like a Steadfeed license key.' };
    if (!window.crypto || !crypto.subtle) return { ok: false, message: 'Browser Web Crypto unavailable.' };
    let payload, sig, pub;
    try {
      payload = JSON.parse(new TextDecoder().decode(b64uToBytes(parts[1])));
      sig = b64uToBytes(parts[2]);
      pub = b64uToBytes(CFG.licensePublicKey || '');
    } catch (e) {
      return { ok: false, message: 'License key is incomplete or damaged.' };
    }
    let valid = false;
    try {
      const k = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
      valid = await crypto.subtle.verify({ name: 'Ed25519' }, k, sig, new TextEncoder().encode(parts[1]));
    } catch (e) {
      return { ok: false, message: 'This browser cannot verify Ed25519 license keys.' };
    }
    if (!valid) return { ok: false, message: 'License key signature is not valid.' };
    if (!payload || payload.v !== 1 || payload.p !== 'pay-data') {
      return { ok: false, message: 'That license key isn\u2019t for a Steadfeed Compliance Suite product.' };
    }
    if (payload.tier === 'ca' || payload.tier === 'bundle') {
      return { ok: false, message: 'This is a ' + (payload.tier === 'ca' ? 'California Pay Data Pass' : 'California + EU Bundle') + ' key, which does not include Illinois EPRC. To unlock Illinois, get the Illinois EPRC Pass ($149 early bird) or upgrade to the Steadfeed Compliance Suite (CA + IL + EU, $249 early bird) \u2014 see pricing below, or email hello@getsteadfeed.com.' };
    }
    if (payload.tier === 'eu') {
      return { ok: false, message: 'This is an EU Pay Transparency Pass key, which does not include Illinois EPRC. To unlock Illinois, get the Illinois EPRC Pass ($149 early bird) or the Steadfeed Compliance Suite ($249 early bird), or email hello@getsteadfeed.com.' };
    }
    if (payload.tier !== 'il' && payload.tier !== 'suite') {
      return { ok: false, message: 'This license key is not valid for Illinois EPRC (requires Illinois Pass or Compliance Suite).' };
    }
    if (payload.year && Number(payload.year) !== Number(CFG.reportingYear || 2026)) {
      return { ok: false, message: 'That license key is for Reporting Year ' + payload.year + ', not ' + (CFG.reportingYear || 2026) + '.' };
    }
    return { ok: true, tier: payload.tier, year: payload.year, key: raw };
  }

  function applyTier(tier, key) {
    state.tier = tier;
    state.licenseKey = key || '';
    document.body.dataset.tier = tier;
    const badge = $('tierBadge');
    const gate = $('exportGate');
    if (tier === 'il' || tier === 'suite') {
      const label = tier === 'suite' ? 'Steadfeed Compliance Suite · Unlocked' : 'Illinois EPRC Pass · Unlocked';
      badge.textContent = label;
      gate.hidden = true;
      $('btnClearLicense').hidden = false;
    } else {
      badge.textContent = 'Demo / Free Preview · browser-only';
      gate.hidden = false;
      $('btnClearLicense').hidden = true;
    }
  }

  // ---------- Event Wiring ----------
  $('btnHeroDemo').addEventListener('click', () => { loadSampleDataset(); showStep('load'); });
  $('btnLoadDemo').addEventListener('click', loadSampleDataset);
  $('btnHeroDrop').addEventListener('click', () => { showStep('load'); $('fileInput').click(); });
  $('fileInput').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      const parsed = await readUploadedFile(file);
      loadDataset(parsed.headers, parsed.rows, file.name);
    } catch (err) {
      $('loadStatus').className = 'status bad';
      $('loadStatus').textContent = 'Error reading file: ' + err.message;
    }
  });

  $('btnGoMap').addEventListener('click', () => showStep('map'));
  $('btnGoDemoFromLoad').addEventListener('click', () => showStep('demo'));
  $('btnApplyMap').addEventListener('click', recompute);
  $('btnGoDemo').addEventListener('click', () => { recompute(); showStep('demo'); });
  $('btnGoTitles').addEventListener('click', () => showStep('titles'));
  $('btnGoStatement').addEventListener('click', () => showStep('statement'));
  $('btnGoExport').addEventListener('click', () => showStep('export'));

  ['optYear', 'optSalariedRate', 'optFillSalaried', 'optFullHours'].forEach(id => {
    $(id).addEventListener('change', recompute);
  });

  $('btnCopyStatement').addEventListener('click', async () => {
    const txt = buildStatementText();
    try {
      await navigator.clipboard.writeText(txt);
      $('stmtStatus').className = 'status ok';
      $('stmtStatus').textContent = 'Copied 6-point Equal Pay Compliance Statement prep sheet to clipboard.';
    } catch (e) {
      $('stmtStatus').className = 'status warn';
      $('stmtStatus').textContent = 'Clipboard unavailable — use Print Officer Packet instead.';
    }
  });
  $('btnPrintStatement').addEventListener('click', () => window.print());

  $('btnExportCsv').addEventListener('click', exportCsv);
  $('btnExportXlsx').addEventListener('click', exportXlsx);
  $('btnRunSelfPreflight').addEventListener('click', runSelfPreflight);

  // Live Stripe Payment Link wiring
  [['buyIl', CFG.STRIPE_LINK_IL_EARLY], ['buySuite', CFG.STRIPE_LINK_SUITE_EARLY]].forEach(([id, url]) => {
    const el = $(id);
    if (!el) return;
    if (typeof url === 'string' && /^https:\/\/buy\.stripe\.com\//.test(url)) {
      el.href = url; el.rel = 'noopener';
    } else {
      el.href = '#pricing';
      el.addEventListener('click', (ev) => ev.preventDefault());
    }
  });
  function saveLicense(key, tier) {
    try {
      localStorage.setItem(CFG.licenseStorageKey || 'steadfeed.ileprc.license', key);
      if (tier === 'suite') localStorage.setItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license', key);
    } catch (e) {}
  }

  $('btnUnlock').addEventListener('click', async () => {
    const res = await verifyKey($('licenseInput').value);
    if (res.ok) {
      applyTier(res.tier, res.key);
      saveLicense(res.key, res.tier);
      $('licenseStatus').className = 'status ok';
      $('licenseStatus').textContent = 'Unlocked! Full 16-column IDOL CSV & Excel audit exports are now enabled.';
    } else {
      applyTier('free', '');
      $('licenseStatus').className = 'status bad';
      $('licenseStatus').textContent = res.message;
    }
  });

  $('btnClearLicense').addEventListener('click', () => {
    try {
      localStorage.removeItem(CFG.licenseStorageKey || 'steadfeed.ileprc.license');
      const shared = localStorage.getItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license');
      if (shared && shared === state.licenseKey) localStorage.removeItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license');
    } catch (e) {}
    $('licenseInput').value = '';
    applyTier('free', '');
    $('licenseStatus').className = 'status';
    $('licenseStatus').textContent = 'License cleared.';
  });

  // Restore saved license if valid
  (async function restoreLicense() {
    try {
      const saved = localStorage.getItem(CFG.licenseStorageKey || 'steadfeed.ileprc.license')
        || localStorage.getItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license');
      if (saved) {
        const res = await verifyKey(saved);
        if (res.ok) applyTier(res.tier, res.key);
      }
    } catch (e) {}
  })();
})();
