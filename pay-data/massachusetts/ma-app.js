/* Steadfeed Compliance Suite — Massachusetts Workforce Data Report Builder UI & License Gate */
(function () {
  'use strict';
  const E = window.EEO1;
  const M = window.MAWDR;
  const CFG = window.STEADFEED_MA_STORE || {};
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const state = {
    rawHeaders: [], rawRows: [], colMap: {},
    categoryOverrides: {},   // title -> index (confirmed)
    rowOverrides: {},        // rowNumber -> {category, sex, race, exclude}
    establishments: [], selected: null, hqName: '', maNames: null,
    prepared: [], reportSet: null,
    tier: 'free', licenseKey: ''
  };

  function showStep(name) {
    document.querySelectorAll('.step').forEach(s => s.classList.toggle('active', s.id === 'step-' + name));
    document.querySelectorAll('#stepNav button').forEach(b => b.classList.toggle('active', b.dataset.step === name));
    window.scrollTo({ top: Math.max(0, $('stepNav').offsetTop - 10), behavior: 'smooth' });
  }
  document.querySelectorAll('#stepNav button').forEach(btn => btn.addEventListener('click', () => showStep(btn.dataset.step)));

  function readUploadedFile(file) {
    return new Promise((resolve, reject) => {
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.csv') || name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = () => { const p = E.parseCSVRaw(reader.result); resolve({ headers: p.headers, rows: p.rows }); };
        reader.onerror = () => reject(new Error('Could not read CSV file.'));
        reader.readAsText(file);
      } else if (window.XLSX && /\.(xlsx|xls)$/.test(name)) {
        const reader = new FileReader();
        reader.onload = () => {
          try {
            const wb = window.XLSX.read(new Uint8Array(reader.result), { type: 'array', raw: false });
            const aoa = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
            const nonEmpty = aoa.filter(r => r.some(c => String(c ?? '').trim() !== ''));
            const headers = (nonEmpty.shift() || []).map(h => String(h ?? ''));
            resolve({ headers, rows: nonEmpty.map(r => Object.fromEntries(headers.map((h, i) => [h, String(r[i] ?? '')]))) });
          } catch (err) { reject(err); }
        };
        reader.onerror = () => reject(new Error('Could not read spreadsheet file.'));
        reader.readAsArrayBuffer(file);
      } else reject(new Error('Please upload a .csv, .xls or .xlsx file.'));
    });
  }

  function triggerDownload(filename, content, mime) {
    const blob = content instanceof Uint8Array ? new Blob([content], { type: mime }) : new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return filename;
  }

  // ---------- Load ----------
  function loadDataset(headers, rows, label, keepState) {
    state.rawHeaders = headers;
    state.rawRows = rows;
    if (!keepState) {
      state.colMap = E.autoMap(headers);
      state.categoryOverrides = {};
      state.rowOverrides = {};
      state.selected = null; state.hqName = ''; state.maNames = null;
    }
    renderMapGrid();
    recompute();
    $('loadStatus').className = 'status ok';
    $('loadStatus').textContent = 'Loaded ' + rows.length + ' rows from ' + label + ' (100% in your browser).';
    $('loadSummaryWrap').hidden = false;
  }

  async function loadSampleDataset() {
    $('loadStatus').className = 'status';
    $('loadStatus').textContent = 'Loading Sample Massachusetts Dataset…';
    try {
      const resp = await fetch('data/demo-massachusetts-payroll.csv');
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const p = E.parseCSVRaw(await resp.text());
      loadDataset(p.headers, p.rows, 'Sample Massachusetts Employer Dataset (synthetic)');
      if (!$('idLegalName').value) $('idLegalName').value = 'Northshore Components, Inc.';
      if (!$('snapStart').value) { $('snapStart').value = '2026-11-01'; $('snapEnd').value = '2026-11-14'; }
      recompute();
    } catch (err) {
      $('loadStatus').className = 'status bad';
      $('loadStatus').textContent = 'Could not load sample dataset: ' + err.message;
    }
  }

  // ---------- Mapping ----------
  function renderMapGrid() {
    const opts = (sel) => '<option value="">— not in file —</option>' + state.rawHeaders.map(h => '<option value="' + esc(h) + '"' + (h === sel ? ' selected' : '') + '>' + esc(h) + '</option>').join('');
    $('mapGrid').innerHTML = E.FIELDS.map(f => {
      const v = state.colMap[f.key] || '';
      return '<div class="map-item' + (v ? '' : ' missing') + '" data-field="' + f.key + '"><label>' + esc(f.label) + '</label><select data-field="' + f.key + '">' + opts(v) + '</select></div>';
    }).join('');
    $('mapGrid').querySelectorAll('select').forEach(s => s.addEventListener('change', () => { state.colMap[s.dataset.field] = s.value; }));
  }

  // ---------- Compute ----------
  function prepOpts() { return { categoryOverrides: state.categoryOverrides, rowOverrides: state.rowOverrides }; }

  function recompute() {
    if (!state.rawRows.length) return;
    state.prepared = E.prepareRows(state.rawRows, state.colMap, prepOpts());
    const ests = E.listEstablishments(state.prepared);
    state.establishments = ests;
    if (!state.selected) state.selected = ests.map(e => e.name);
    if (!state.hqName) state.hqName = (ests.find(e => e.isHQ) || ests[0] || {}).name || '';
    if (!state.maNames) state.maNames = ests.filter(e => e.state === 'MA').map(e => e.name);
    state.reportSet = E.buildReports(state.prepared, { selected: state.selected, hqName: state.hqName, maStates: state.maNames });
    renderLoadSummary();
    renderMapAlert();
    renderScope();
    renderReview();
    renderMatrix();
    renderExport();
  }

  function unresolvedRows() {
    const sel = new Set(state.selected || []);
    return state.prepared.filter(r => sel.has(r.establishment) && !r.excluded && (r.category < 0 || !r.sex || !r.race));
  }
  function pendingTitles() {
    const sel = new Set(state.selected || []);
    const map = new Map();
    state.prepared.forEach(r => {
      if (!sel.has(r.establishment) || r.excluded) return;
      if (r.category < 0 && r.categoryStatus !== 'invalid') {
        const k = r.title || '(blank title)';
        if (!map.has(k)) map.set(k, { title: k, count: 0, suggestion: r.suggestion });
        map.get(k).count++;
      }
    });
    return [...map.values()];
  }

  function renderLoadSummary() {
    const cov = M.coverage(state.prepared, 'MA');
    const unresolved = unresolvedRows().length;
    const k = [
      [state.rawRows.length, 'Employee rows loaded', ''],
      [state.establishments.length, 'Establishments', ''],
      [cov.employeesPrimaryInState, 'Employees with MA primary work state', cov.belowThreshold ? 'is-warn' : 'is-ok'],
      [unresolved, 'Rows needing review', unresolved ? 'is-bad' : 'is-ok']
    ];
    $('loadKpis').innerHTML = k.map(([n, l, c]) => '<div class="kpi-card ' + c + '"><div class="kpi-num">' + esc(n) + '</div><div class="kpi-lbl">' + esc(l) + '</div></div>').join('');
    $('coverageBox').innerHTML = '<div class="alert-box ' + (cov.belowThreshold ? 'warn' : 'info') + '"><strong>Massachusetts coverage helper:</strong> ' + esc(cov.note) + '</div>';
  }

  function renderMapAlert() {
    const m = state.colMap;
    const miss = [];
    if (!m.sex) miss.push('Sex / Gender');
    if (!m.race_ethnicity && !m.race) miss.push('Race/Ethnicity');
    if (!m.eeo1_category && !m.job_title) miss.push('EEO-1 Job Category or Job Title');
    $('mapAlert').innerHTML = miss.length
      ? '<div class="alert-box bad"><strong>Missing required columns:</strong> ' + esc(miss.join(', ')) + '. Map them above.</div>'
      : '<div class="alert-box ok"><strong>Required columns mapped.</strong> ' + (m.race_ethnicity ? 'Using combined Race/Ethnicity column.' : 'Using separate Race and Ethnicity columns.') + '</div>';
  }

  // ---------- Scope ----------
  function renderScope() {
    const tb = $('estTable').querySelector('tbody');
    tb.innerHTML = state.establishments.map(e => {
      const inc = state.selected.includes(e.name);
      return '<tr><td><input type="checkbox" data-est="' + esc(e.name) + '" class="est-inc"' + (inc ? ' checked' : '') + '></td><td>' + esc(e.name) + (e.address ? '<div class="muted small">' + esc(e.address) + '</div>' : '') + '</td><td>' + esc(e.state || '(none)') + '</td><td>' + e.count + '</td>' +
        '<td><input type="radio" name="hqPick" class="est-hq" data-est="' + esc(e.name) + '"' + (state.hqName === e.name ? ' checked' : '') + '></td>' +
        '<td><input type="checkbox" class="est-ma" data-est="' + esc(e.name) + '"' + (state.maNames.includes(e.name) ? ' checked' : '') + '></td></tr>';
    }).join('');
    tb.querySelectorAll('.est-inc').forEach(c => c.addEventListener('change', () => {
      const n = c.dataset.est;
      state.selected = c.checked ? [...new Set([...state.selected, n])] : state.selected.filter(x => x !== n);
      recompute();
    }));
    tb.querySelectorAll('.est-hq').forEach(c => c.addEventListener('change', () => { state.hqName = c.dataset.est; recompute(); }));
    tb.querySelectorAll('.est-ma').forEach(c => c.addEventListener('change', () => {
      const n = c.dataset.est;
      state.maNames = c.checked ? [...new Set([...state.maNames, n])] : state.maNames.filter(x => x !== n);
      recompute();
    }));
    checkSnapshot();
  }
  function checkSnapshot() {
    const s = $('snapStart').value, e = $('snapEnd').value;
    const el = $('snapAlert');
    if (!s && !e) { el.innerHTML = '<div class="alert-box warn">Enter the Q4 pay period used for the snapshot.</div>'; return; }
    const bad = [s, e].filter(Boolean).some(d => { const m = Number(d.slice(5, 7)); return m < 10 || m > 12; });
    el.innerHTML = bad ? '<div class="alert-box warn"><strong>Outside Q4:</strong> the EEO-1 snapshot is a pay period between October 1 and December 31.</div>'
      : '<div class="alert-box ok">Snapshot pay period is within the fourth quarter.</div>';
  }
  ['snapStart', 'snapEnd'].forEach(id => $(id).addEventListener('change', () => { checkSnapshot(); renderMatrix(); renderExport(); }));

  // ---------- Review ----------
  function catSelect(cls, dataAttr, current, suggestion) {
    let h = '<select class="' + cls + '" ' + dataAttr + '><option value="">— choose —</option>';
    E.JOB_CATEGORIES.forEach((c, i) => { h += '<option value="' + i + '"' + (current === i ? ' selected' : '') + '>' + (i + 1) + '. ' + esc(c) + (suggestion === i ? ' (suggested)' : '') + '</option>'; });
    return h + '</select>';
  }

  function renderReview() {
    const titles = pendingTitles();
    const tb = $('titleTable').querySelector('tbody');
    tb.innerHTML = titles.map(t => '<tr><td>' + esc(t.title) + '</td><td>' + t.count + '</td><td>' + (t.suggestion >= 0 ? (t.suggestion + 1) + '. ' + esc(E.JOB_CATEGORIES[t.suggestion]) : '<span class="muted">No suggestion</span>') + '</td><td>' + catSelect('title-cat', 'data-title="' + esc(t.title) + '"', -1, t.suggestion) + '</td></tr>').join('');
    $('titleTableWrap').hidden = !titles.length;
    $('btnAcceptSuggestions').hidden = !titles.some(t => t.suggestion >= 0);
    $('titleAlert').innerHTML = titles.length
      ? '<div class="alert-box warn"><strong>' + titles.length + ' job title(s) need an EEO-1 category.</strong> Review each suggestion and confirm it.</div>'
      : '<div class="alert-box ok"><strong>All job titles have an EEO-1 category.</strong></div>';
    tb.querySelectorAll('.title-cat').forEach(s => s.addEventListener('change', () => {
      if (s.value === '') return;
      state.categoryOverrides[s.dataset.title] = Number(s.value);
      recompute();
    }));

    const un = unresolvedRows().filter(r => !r.sex || !r.race || r.categoryStatus === 'invalid' || (r.category < 0 && r.categoryStatus === 'invalid'));
    const demoRows = unresolvedRows().filter(r => !r.sex || !r.race || r.categoryStatus === 'invalid');
    const dt = $('demoTable').querySelector('tbody');
    $('demoTableWrap').hidden = !demoRows.length;
    $('demoAlert').innerHTML = demoRows.length
      ? '<div class="alert-box bad"><strong>' + demoRows.length + ' row(s) need a decision</strong> before they can be placed in the matrix.</div>'
      : '<div class="alert-box ok"><strong>No unresolved race/ethnicity, sex or invalid category rows.</strong></div>';
    dt.innerHTML = demoRows.map(r => {
      const flags = [];
      if (!r.sex) flags.push('Sex: ' + (r.sexRaw || '(blank)') + (r.sexStatus === 'nonbinary' ? ' (non-binary/other)' : ''));
      if (!r.race) flags.push('Race/Ethnicity: ' + (r.raceRaw || '(blank)') + (r.raceStatus === 'needs_decision' ? ' (needs decision)' : ''));
      if (r.categoryStatus === 'invalid') flags.push('Job category: ' + r.categoryRaw);
      let ctl = '';
      if (!r.sex) ctl += '<select class="rv-sex" data-row="' + r.rowNumber + '"><option value="">Sex…</option><option value="M">Male</option><option value="F">Female</option></select> ';
      if (!r.race) ctl += '<select class="rv-race" data-row="' + r.rowNumber + '"><option value="">Race/ethnicity…</option>' + E.RACE_ETHNICITY.map(x => '<option value="' + x.key + '">' + esc(x.label) + (x.notHispanic ? ' (Not Hispanic or Latino)' : '') + '</option>').join('') + '</select> ';
      if (r.categoryStatus === 'invalid') ctl += catSelect('rv-cat', 'data-row="' + r.rowNumber + '"', -1, r.suggestion) + ' ';
      ctl += '<label class="small"><input type="checkbox" class="rv-ex" data-row="' + r.rowNumber + '"> Exclude</label>';
      return '<tr><td>' + r.rowNumber + '</td><td>' + esc(r.employeeId) + '</td><td>' + esc(r.title) + '</td><td>' + esc(r.establishment) + '</td><td>' + esc(flags.join('; ')) + '</td><td>' + ctl + '</td></tr>';
    }).join('');
    const setOv = (row, k, v) => { state.rowOverrides[row] = Object.assign({}, state.rowOverrides[row]); if (v === '' || v === false) delete state.rowOverrides[row][k]; else state.rowOverrides[row][k] = v; recompute(); };
    dt.querySelectorAll('.rv-sex').forEach(s => s.addEventListener('change', () => setOv(s.dataset.row, 'sex', s.value)));
    dt.querySelectorAll('.rv-race').forEach(s => s.addEventListener('change', () => setOv(s.dataset.row, 'race', s.value)));
    dt.querySelectorAll('.rv-cat').forEach(s => s.addEventListener('change', () => setOv(s.dataset.row, 'category', s.value)));
    dt.querySelectorAll('.rv-ex').forEach(s => s.addEventListener('change', () => setOv(s.dataset.row, 'exclude', s.checked)));

    $('badgeReview').textContent = String(unresolvedRows().length);
  }

  $('btnAcceptSuggestions').addEventListener('click', () => {
    pendingTitles().forEach(t => { if (t.suggestion >= 0) state.categoryOverrides[t.title] = t.suggestion; });
    recompute();
  });

  // ---------- Matrix ----------
  function allReports() {
    if (!state.reportSet) return [];
    return [...state.reportSet.reports, state.reportSet.maReport];
  }
  function matrixHTML(matrix) {
    const t = E.matrixTotals(matrix);
    let h = '<table class="data matrix"><thead><tr><th rowspan="2">Job Categories</th>';
    E.RACE_ETHNICITY.forEach(r => { h += '<th colspan="2" class="grp">' + esc(r.label) + (r.notHispanic ? '<br><span class="sub">(Not Hispanic or Latino)</span>' : '') + '</th>'; });
    h += '<th rowspan="2">Total</th></tr><tr>';
    E.RACE_ETHNICITY.forEach(() => { h += '<th>Male</th><th>Female</th>'; });
    h += '</tr></thead><tbody>';
    E.JOB_CATEGORIES.forEach((name, i) => {
      h += '<tr><td>' + (i + 1) + '. ' + esc(name) + '</td>' + matrix.counts[i].map(v => '<td class="num">' + v + '</td>').join('') + '<td class="num total">' + t.rowTotals[i] + '</td></tr>';
    });
    h += '<tr class="total-row"><td>Total</td>' + t.colTotals.map(v => '<td class="num">' + v + '</td>').join('') + '<td class="num total">' + t.grand + '</td></tr></tbody></table>';
    return h;
  }

  function identifiers() {
    const s = $('snapStart').value, e = $('snapEnd').value;
    return {
      legalName: $('idLegalName').value.trim(),
      address: $('idAddress').value.trim(),
      ein: $('idEin').value.trim(),
      naics: $('idNaics').value.trim(),
      unitNumber: $('idUnit').value.trim(),
      certifier: $('idCertifier').value.trim(),
      year: $('optYear').value || '2026',
      snapshot: (s || e) ? (s || '?') + ' to ' + (e || '?') : ''
    };
  }

  function renderMatrix() {
    if (!state.reportSet) return;
    const reps = allReports();
    const un = unresolvedRows().length;
    const cc = state.reportSet.crossCheck;
    let html = '';
    if (un) html += '<div class="alert-box bad"><strong>' + un + ' row(s) are not yet placed in the matrix.</strong> Resolve or exclude them in Step 4.</div>';
    else html += '<div class="alert-box ok"><strong>All in-scope employees are placed in the matrix.</strong></div>';
    if (cc) html += '<div class="alert-box ' + (cc.ok ? 'ok' : 'bad') + '"><strong>Consolidated cross-check:</strong> Headquarters + Establishment-Level reports = ' + cc.sum + '; Consolidated = ' + cc.consolidated + (cc.ok ? ' — matches.' : ' — does not match.') + '</div>';
    const excluded = state.prepared.filter(r => r.excluded).length;
    if (excluded) html += '<div class="alert-box warn">' + excluded + ' row(s) excluded by employer decision.</div>';
    $('matrixAlert').innerHTML = html;
    $('matrixReports').innerHTML = reps.map((r, i) => '<div class="report-block" data-report="' + i + '"><h3>' + esc(r.label) + '</h3><div class="muted small">Total employees: ' + r.matrix.totals.grand + (r.matrix.unplaced.length ? ' · not placed: ' + r.matrix.unplaced.length : '') + '</div><div class="table-wrap">' + matrixHTML(r.matrix) + '</div></div>').join('');
    checkIds();
  }
  function checkIds() {
    const ids = identifiers();
    const probs = [];
    if (!ids.legalName) probs.push('legal name of the filing entity');
    if (ids.ein && ids.ein.replace(/\D/g, '').length !== 9) probs.push('EIN should be 9 digits');
    if (ids.naics && !/^\d{2,6}$/.test(ids.naics)) probs.push('NAICS should be 2–6 digits');
    const missingSoft = [];
    if (!ids.ein) missingSoft.push('EIN');
    if (!ids.naics) missingSoft.push('NAICS');
    $('idAlert').innerHTML = probs.length
      ? '<div class="alert-box warn">Check: ' + esc(probs.join('; ')) + '.</div>'
      : (missingSoft.length ? '<div class="alert-box warn">Optional but recommended on the report: ' + missingSoft.join(', ') + '.</div>' : '<div class="alert-box ok">Identifiers look complete.</div>');
  }
  ['idLegalName', 'idAddress', 'idEin', 'idNaics', 'idUnit', 'idCertifier', 'optYear'].forEach(id => $(id).addEventListener('input', () => { checkIds(); renderExport(); }));

  // ---------- Export ----------
  function reportKey(r) { return r.type + '|' + (r.establishment || ''); }
  function fileNameFor(r, ext) {
    const ids = identifiers();
    return E.buildFileName(ids.legalName || 'LegalEntityName', r.type, ids.year, r.establishment, ext || 'pdf');
  }
  let pdfChoice = {};
  function renderExport() {
    if (!state.reportSet) return;
    const reps = allReports();
    const un = unresolvedRows().length;
    $('exportAlert').innerHTML = un
      ? '<div class="alert-box bad"><strong>' + un + ' row(s) still need a decision in Step 4.</strong> The PDF will flag them until resolved.</div>'
      : '<div class="alert-box ok"><strong>Matrix complete.</strong> ' + reps.length + ' report view(s) ready.</div>';
    $('fileNameList').innerHTML = reps.map(r => '<div><span class="filename-pill">' + esc(fileNameFor(r)) + '</span> <span class="muted small">' + esc(r.label) + '</span></div>').join('');
    const prev = pdfChoice;
    $('pdfChoices').innerHTML = reps.map((r, i) => {
      const key = reportKey(r);
      const def = r.type !== 'ma_establishments';
      const checked = key in prev ? prev[key] : def;
      return '<label class="pdf-choice-label"><input type="checkbox" class="pdf-choice" data-key="' + esc(key) + '"' + (checked ? ' checked' : '') + '> ' + esc(r.label) + (r.type === 'ma_establishments' ? ' <span class="muted small">(working view; include only if you decide to submit it)</span>' : '') + '</label>';
    }).join('');
    $('pdfChoices').querySelectorAll('.pdf-choice').forEach(c => c.addEventListener('change', () => { pdfChoice[c.dataset.key] = c.checked; }));
    const ids = identifiers();
    $('checklistView').innerHTML = M.checklistItems(ids, reps, chosenReports().map(r => fileNameFor(r))).map(it => '<li>' + esc(it.text) + '</li>').join('');
  }
  function chosenReports() {
    const reps = allReports();
    const boxes = [...$('pdfChoices').querySelectorAll('.pdf-choice')];
    if (!boxes.length) return reps.filter(r => r.type !== 'ma_establishments');
    const keys = new Set(boxes.filter(b => b.checked).map(b => b.dataset.key));
    return reps.filter(r => keys.has(reportKey(r)));
  }

  function isUnlocked() { return state.tier === 'ma' || state.tier === 'suite'; }
  function lockedMsg() {
    $('exportStatus').className = 'status warn';
    $('exportStatus').textContent = 'Locked in Demo / Free Preview mode. Unlock with a Massachusetts Workforce Data Pass ($149) or Steadfeed Compliance Suite ($249) key below.';
  }
  function guard() {
    if (!state.reportSet) { $('exportStatus').className = 'status bad'; $('exportStatus').textContent = 'Load payroll data first.'; return false; }
    if (!isUnlocked()) { lockedMsg(); return false; }
    return true;
  }

  function exportPdf() {
    if (!guard()) return;
    const ids = identifiers();
    if (!ids.legalName) { $('exportStatus').className = 'status warn'; $('exportStatus').textContent = 'Enter the legal name of the filing entity in Step 5 so the file name meets the naming rule.'; return; }
    const chosen = chosenReports();
    if (!chosen.length) { $('exportStatus').className = 'status warn'; $('exportStatus').textContent = 'Select at least one report for the PDF packet.'; return; }
    const bytes = E.buildReportPdf(chosen, ids, { jurisdictionLine: 'Prepared for Massachusetts Workforce Data Reporting' });
    const name = chosen.length === 1 ? fileNameFor(chosen[0]) : E.buildFileName(ids.legalName, chosen.some(r => r.type === 'consolidated') ? 'consolidated' : chosen[0].type, ids.year, chosen.length === 1 ? chosen[0].establishment : '', 'pdf').replace(/\.pdf$/, '_Packet.pdf');
    triggerDownload(name, bytes, 'application/pdf');
    window.__maLastPdf = { name, size: bytes.length };
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded ' + name + ' (' + chosen.length + ' report page(s), ' + bytes.length + ' bytes).';
  }

  function workbookAOA() { return null; }

  function exportXlsx() {
    if (!guard()) return;
    if (!window.XLSX) { $('exportStatus').textContent = 'Excel library unavailable.'; return; }
    const ids = identifiers();
    const wb = window.XLSX.utils.book_new();
    allReports().forEach(r => {
      const aoa = [[r.label], ['Legal entity', ids.legalName], ['Reporting year', ids.year], [], ...E.matrixToAOA(r.matrix)];
      const ws = window.XLSX.utils.aoa_to_sheet(aoa);
      let nm = (r.type === 'establishment' ? 'Est_' + r.establishment : r.type).replace(/[\\\/\?\*\[\]:]/g, '_').slice(0, 31);
      window.XLSX.utils.book_append_sheet(wb, ws, nm);
    });
    const emp = [['row', 'employee_id', 'job_title', 'establishment', 'establishment_state', 'primary_work_state', 'eeo1_category', 'sex_column', 'race_ethnicity_column', 'excluded', 'placed']];
    const sel = new Set(state.selected);
    state.prepared.filter(r => sel.has(r.establishment)).forEach(r => {
      const placed = !r.excluded && r.category >= 0 && r.sex && r.race;
      emp.push([r.rowNumber, r.employeeId, r.title, r.establishment, r.establishmentState, r.primaryWorkState, r.category >= 0 ? (r.category + 1) + '. ' + E.JOB_CATEGORIES[r.category] : '', r.sex === 'M' ? 'Male' : r.sex === 'F' ? 'Female' : '', r.race ? (E.RACE_ETHNICITY.find(x => x.key === r.race) || {}).label : '', r.excluded ? 'yes' : '', placed ? 'yes' : 'no']);
    });
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(emp), 'Employee_Audit');
    const chk = [['Step', 'Checklist item']];
    M.checklistItems(ids, allReports(), chosenReports().map(r => fileNameFor(r))).forEach((it, i) => chk.push([i + 1, it.text]));
    window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.aoa_to_sheet(chk), 'Submission_Checklist');
    const name = E.buildFileName(ids.legalName || 'LegalEntityName', 'single', ids.year, '', 'xlsx').replace('_EEO1_Single_Establishment_Report_', '_EEO1_Report_Audit_');
    window.XLSX.writeFile(wb, name);
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded Excel audit workbook ' + name + '.';
  }

  function exportCsv() {
    if (!guard()) return;
    const ids = identifiers();
    let out = '';
    allReports().forEach(r => {
      out += E.toCSV([[r.label], ['Legal entity', ids.legalName], ['Reporting year', ids.year]]) + E.toCSV(E.matrixToAOA(r.matrix)) + '\r\n';
    });
    const name = E.buildFileName(ids.legalName || 'LegalEntityName', 'single', ids.year, '', 'csv').replace('_EEO1_Single_Establishment_Report_', '_EEO1_Report_Matrix_');
    triggerDownload(name, out, 'text/csv;charset=utf-8');
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded matrix working copy ' + name + '.';
  }

  function exportChecklist() {
    if (!guard()) return;
    const ids = identifiers();
    const bytes = E.buildChecklistPdf(ids, M.checklistItems(ids, allReports(), chosenReports().map(r => fileNameFor(r))));
    const name = E.sanitizeLegalName(ids.legalName || 'LegalEntityName') + '_Massachusetts_Portal_Submission_Checklist_' + ids.year + '.pdf';
    triggerDownload(name, bytes, 'application/pdf');
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded submission checklist ' + name + '.';
  }

  function mappingRecord() {
    return {
      product: 'Steadfeed Massachusetts Workforce Data Report Builder', version: 1,
      savedAt: new Date().toISOString(),
      colMap: state.colMap, categoryOverrides: state.categoryOverrides, rowOverrides: state.rowOverrides,
      selected: state.selected, hqName: state.hqName, maNames: state.maNames,
      snapshot: { start: $('snapStart').value, end: $('snapEnd').value },
      identifiers: identifiers()
    };
  }
  function exportMapping() {
    if (!guard()) return;
    const ids = identifiers();
    const name = E.sanitizeLegalName(ids.legalName || 'LegalEntityName') + '_EEO1_Mapping_Record_' + ids.year + '.json';
    triggerDownload(name, JSON.stringify(mappingRecord(), null, 2), 'application/json');
    $('exportStatus').className = 'status ok';
    $('exportStatus').textContent = 'Downloaded mapping record ' + name + '.';
  }

  $('btnExportPdf').addEventListener('click', exportPdf);
  $('btnExportXlsx').addEventListener('click', exportXlsx);
  $('btnExportCsv').addEventListener('click', exportCsv);
  $('btnExportChecklist').addEventListener('click', exportChecklist);
  $('btnExportMapping').addEventListener('click', exportMapping);

  $('mappingInput').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    try {
      const rec = JSON.parse(await f.text());
      if (!state.rawRows.length) throw new Error('Load the payroll file first, then re-import the mapping record.');
      state.colMap = Object.assign(E.autoMap(state.rawHeaders), rec.colMap || {});
      state.categoryOverrides = rec.categoryOverrides || {};
      state.rowOverrides = rec.rowOverrides || {};
      if (rec.selected) state.selected = rec.selected;
      if (rec.hqName) state.hqName = rec.hqName;
      if (rec.maNames) state.maNames = rec.maNames;
      if (rec.snapshot) { $('snapStart').value = rec.snapshot.start || ''; $('snapEnd').value = rec.snapshot.end || ''; }
      const ids = rec.identifiers || {};
      if (ids.legalName) $('idLegalName').value = ids.legalName;
      if (ids.address) $('idAddress').value = ids.address;
      if (ids.ein) $('idEin').value = ids.ein;
      if (ids.naics) $('idNaics').value = ids.naics;
      renderMapGrid();
      recompute();
      $('loadStatus').className = 'status ok';
      $('loadStatus').textContent = 'Mapping record re-imported.';
    } catch (err) {
      $('loadStatus').className = 'status bad';
      $('loadStatus').textContent = 'Could not re-import mapping record: ' + err.message;
    }
  });

  // ---------- Wiring ----------
  $('btnHeroDemo').addEventListener('click', () => { loadSampleDataset(); showStep('load'); });
  $('btnLoadDemo').addEventListener('click', loadSampleDataset);
  $('btnHeroDrop').addEventListener('click', () => { showStep('load'); $('fileInput').click(); });
  $('fileInput').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try { const p = await readUploadedFile(file); loadDataset(p.headers, p.rows, file.name); }
    catch (err) { $('loadStatus').className = 'status bad'; $('loadStatus').textContent = 'Error reading file: ' + err.message; }
  });
  $('btnGoMap').addEventListener('click', () => showStep('map'));
  $('btnApplyMap').addEventListener('click', recompute);
  $('btnGoScope').addEventListener('click', () => { recompute(); showStep('scope'); });
  $('btnGoReview').addEventListener('click', () => showStep('review'));
  $('btnGoMatrix').addEventListener('click', () => { recompute(); showStep('matrix'); });
  $('btnGoExport').addEventListener('click', () => { recompute(); showStep('export'); });

  // ---------- Ed25519 License Verification (same pattern as the Illinois builder) ----------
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
    } catch (e) { return { ok: false, message: 'License key is incomplete or damaged.' }; }
    let valid = false;
    try {
      const k = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
      valid = await crypto.subtle.verify({ name: 'Ed25519' }, k, sig, new TextEncoder().encode(parts[1]));
    } catch (e) { return { ok: false, message: 'This browser cannot verify Ed25519 license keys.' }; }
    if (!valid) return { ok: false, message: 'License key signature is not valid.' };
    if (!payload || payload.v !== 1 || payload.p !== 'pay-data') return { ok: false, message: 'That license key isn\u2019t for a Steadfeed Compliance Suite product.' };
    if (payload.tier !== 'ma' && payload.tier !== 'suite') {
      const names = { ca: 'California Pay Data Pass', bundle: 'California + EU Bundle', il: 'Illinois EPRC Pass', eu: 'EU Pay Transparency Pass' };
      return { ok: false, message: 'This is ' + (/^[aeiou]/i.test(names[payload.tier] || payload.tier) ? 'an ' : 'a ') + (names[payload.tier] || payload.tier) + ' key, which does not include Massachusetts. To unlock Massachusetts, get the Massachusetts Workforce Data Pass ($149 early bird) or the Steadfeed Compliance Suite (CA + IL + MA + EU, $249 early bird).' };
    }
    if (payload.year && Number(payload.year) !== Number(CFG.reportingYear || 2026)) return { ok: false, message: 'That license key is for Reporting Year ' + payload.year + ', not ' + (CFG.reportingYear || 2026) + '.' };
    return { ok: true, tier: payload.tier, year: payload.year, key: raw };
  }

  function applyTier(tier, key) {
    state.tier = tier;
    state.licenseKey = key || '';
    document.body.dataset.tier = tier;
    const unlocked = tier === 'ma' || tier === 'suite';
    $('tierBadge').textContent = unlocked ? (tier === 'suite' ? 'Steadfeed Compliance Suite · Unlocked' : 'Massachusetts Workforce Data Pass · Unlocked') : 'Demo / Free Preview · browser-only';
    $('exportGate').hidden = unlocked;
    $('btnClearLicense').hidden = !unlocked;
  }

  function saveLicense(key, tier) {
    try {
      localStorage.setItem(CFG.licenseStorageKey || 'steadfeed.mawdr.license', key);
      if (tier === 'suite') localStorage.setItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license', key);
    } catch (e) {}
  }

  $('btnUnlock').addEventListener('click', async () => {
    const res = await verifyKey($('licenseInput').value);
    if (res.ok) {
      applyTier(res.tier, res.key);
      saveLicense(res.key, res.tier);
      $('licenseStatus').className = 'status ok';
      $('licenseStatus').textContent = 'Unlocked! PDF, Excel/CSV, checklist and mapping record exports are now enabled.';
    } else {
      applyTier('free', '');
      $('licenseStatus').className = 'status bad';
      $('licenseStatus').textContent = res.message;
    }
  });

  $('btnClearLicense').addEventListener('click', () => {
    try {
      localStorage.removeItem(CFG.licenseStorageKey || 'steadfeed.mawdr.license');
      const shared = localStorage.getItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license');
      if (shared && shared === state.licenseKey) localStorage.removeItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license');
    } catch (e) {}
    $('licenseInput').value = '';
    applyTier('free', '');
    $('licenseStatus').className = 'status';
    $('licenseStatus').textContent = 'License cleared.';
  });

  (async function restoreLicense() {
    try {
      const saved = localStorage.getItem(CFG.licenseStorageKey || 'steadfeed.mawdr.license')
        || localStorage.getItem(CFG.suiteSharedStorageKey || 'steadfeed.paydata.license');
      if (saved) { const res = await verifyKey(saved); if (res.ok) applyTier(res.tier, res.key); }
    } catch (e) {}
  })();

  // Debug/testing hook (read-only state snapshot)
  window.__maState = state;
})();
