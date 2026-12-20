/* Steadfeed Compliance Suite — Free Massachusetts Workforce Data Pre-Flight Checker UI */
(function () {
  'use strict';
  const E = window.EEO1;
  const M = window.MAWDR;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let lastIssues = [];

  function readTable(file) {
    return new Promise((resolve, reject) => {
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.csv') || name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = () => { const p = E.parseCSVRaw(reader.result); resolve({ headers: p.headers, rawRows: p.rawRows, rows: p.rows }); };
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
            const rawRows = nonEmpty.map(r => headers.map((_, i) => String(r[i] ?? '')));
            resolve({ headers, rawRows, rows: rawRows.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i]]))) });
          } catch (err) { reject(err); }
        };
        reader.onerror = () => reject(new Error('Could not read spreadsheet file.'));
        reader.readAsArrayBuffer(file);
      } else reject(new Error('Please upload a .csv, .xls or .xlsx file.'));
    });
  }

  function matrixHTML(matrix) {
    const aoa = E.matrixToAOA(matrix);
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
  window.MAMatrixHTML = matrixHTML;

  function sevPill(sev) {
    if (sev === 'fail') return '<span class="sev-pill err">Fix</span>';
    if (sev === 'warn') return '<span class="sev-pill warn">Review</span>';
    if (sev === 'pass') return '<span class="sev-pill ok">Pass</span>';
    return '<span class="sev-pill info">Info</span>';
  }

  function renderPayroll(res, label) {
    $('pfStatus').className = 'status ok';
    $('pfStatus').textContent = 'Checked ' + res.rowCount + ' employee row(s) from ' + label + ' — 100% locally in your browser.';
    $('pfResultsWrap').hidden = false;
    const v = $('pfVerdict');
    if (res.verdict === 'PASS') {
      v.className = 'pf-verdict pass';
      v.innerHTML = '<h2>PASS — Data looks ready to build the EEO-1 matrix</h2><p>0 problems found across ' + res.rowCount + ' rows.</p>';
    } else if (res.verdict === 'REVIEW') {
      v.className = 'pf-verdict review';
      v.innerHTML = '<h2>REVIEW — ' + res.warningCount + ' item(s) to review</h2><p>No blockers, but ' + res.warningCount + ' item(s) need a look before you prepare the report.</p>';
    } else {
      v.className = 'pf-verdict fail';
      v.innerHTML = '<h2>FIX BEFORE BUILDING — ' + res.errorCount + ' blocker(s) found</h2><p>' + res.errorCount + ' blocker(s) and ' + res.warningCount + ' item(s) to review across ' + res.rowCount + ' rows. Employees with blockers cannot be placed in the EEO-1 matrix until resolved.</p>';
    }
    const cov = $('pfCoverage');
    cov.className = 'alert-box ' + (res.coverage.belowThreshold ? 'warn' : 'ok');
    cov.innerHTML = '<strong>Massachusetts coverage helper:</strong> ' + esc(res.coverage.note);

    const c = res.counts;
    const cats = [
      ['Job Category', c.jobCategory], ['Sex', c.sex], ['Race/Ethnicity', c.race], ['Duplicates', c.duplicates],
      ['Formatting', c.formatting], ['Snapshot Period', c.snapshot], ['Establishments', c.establishments], ['Columns', c.columns]
    ];
    $('pfCatGrid').innerHTML = cats.map(([l, n]) => '<div class="pf-cat' + (n > 0 ? ' hit' : '') + '"><div class="num">' + n + '</div><div class="lbl">' + esc(l) + '</div></div>').join('');

    lastIssues = [...res.errors, ...res.warnings, ...res.infos];
    const tbody = $('pfTable').querySelector('tbody');
    const shown = [...res.errors, ...res.warnings];
    tbody.innerHTML = shown.length ? shown.map(it => '<tr><td>' + sevPill(it.sev) + '</td><td>' + esc(it.row) + '</td><td class="mono">' + esc(it.col) + '</td><td>' + esc(it.category) + '</td><td class="mono">' + esc(it.val === '' ? '(blank)' : it.val) + '</td><td>' + esc(it.msg) + '</td><td>' + esc(it.fix) + '</td></tr>').join('')
      : '<tr><td colspan="7" class="ok">No blockers or review items found.</td></tr>';

    $('pfMatrixWrap').innerHTML = matrixHTML(res.matrix);
    const un = res.matrix.unplaced.length;
    $('pfMatrixNote').className = 'status' + (un ? ' warn' : ' ok');
    $('pfMatrixNote').textContent = 'Matrix total: ' + res.matrix.totals.grand + ' employee(s) placed' + (un ? '; ' + un + ' row(s) not placed.' : '.') +
      ' Row totals sum to ' + res.matrix.totals.rowTotals.reduce((a, b) => a + b, 0) + '; column totals sum to ' + res.matrix.totals.colTotals.reduce((a, b) => a + b, 0) + '.';
    $('pfUnmapped').textContent = res.unmapped.length ? 'Columns not used by the checker: ' + res.unmapped.join(', ') : '';
  }

  async function runPayrollFile(file) {
    try {
      const p = await readTable(file);
      renderPayroll(M.preflightPayroll(p.headers, p.rows), file.name);
    } catch (err) {
      $('pfStatus').className = 'status bad';
      $('pfStatus').textContent = 'Error reading file: ' + err.message;
    }
  }
  async function loadSample(path, label) {
    $('pfStatus').className = 'status';
    $('pfStatus').textContent = 'Loading ' + label + '…';
    try {
      const resp = await fetch(path);
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const p = E.parseCSVRaw(await resp.text());
      renderPayroll(M.preflightPayroll(p.headers, p.rows), label);
    } catch (err) {
      $('pfStatus').className = 'status bad';
      $('pfStatus').textContent = 'Could not load sample: ' + err.message;
    }
  }

  $('pfFileInput').addEventListener('change', (ev) => { const f = ev.target.files && ev.target.files[0]; if (f) runPayrollFile(f); });
  $('btnLoadSample').addEventListener('click', () => loadSample('../data/demo-massachusetts-payroll.csv', 'Sample Massachusetts Payroll (synthetic, 172 rows)'));
  $('btnLoadBroken').addEventListener('click', () => loadSample('demo-broken-ma.csv', 'Sample With Problems (synthetic)'));

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('btnIssuesCsv').addEventListener('click', () => triggerDownload('massachusetts-preflight-issues.csv', M.issuesToCSV(lastIssues), 'text/csv;charset=utf-8'));

  // ---------- Tabs ----------
  document.querySelectorAll('.pf-tab').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.pf-tab').forEach(x => { x.classList.toggle('active', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
    $('modePayroll').hidden = b.dataset.mode !== 'payroll';
    $('modeFile').hidden = b.dataset.mode !== 'file';
  }));

  // ---------- Mode B ----------
  let fileIssues = [];
  function renderFile(res, label) {
    $('fileResultsWrap').hidden = false;
    const v = $('fileVerdict');
    v.className = 'pf-verdict ' + (res.verdict === 'PASS' ? 'pass' : res.verdict === 'REVIEW' ? 'review' : 'fail');
    v.innerHTML = res.verdict === 'PASS' ? '<h2>PASS — ' + esc(label) + '</h2><p>File type and file name meet the published submission rules. Still open the file and confirm it is legible.</p>'
      : res.verdict === 'REVIEW' ? '<h2>REVIEW — ' + esc(label) + '</h2><p>' + res.warningCount + ' item(s) to review before uploading.</p>'
      : '<h2>CANNOT BE UPLOADED AS IS — ' + esc(label) + '</h2><p>' + res.errorCount + ' blocker(s). The Secretary accepts PDF, JPEG or PNG only.</p>';
    $('fileTable').querySelector('tbody').innerHTML = res.issues.map(it => '<tr><td>' + sevPill(it.sev) + '</td><td>' + esc(it.category) + '</td><td class="mono">' + esc(it.val) + '</td><td>' + esc(it.msg) + '</td><td>' + esc(it.fix) + '</td></tr>').join('');
  }

  function inspectPdf(file) {
    return new Promise((resolve) => {
      const r = new FileReader();
      r.onload = () => {
        const bytes = new Uint8Array(r.result);
        let s = '';
        for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
        const pages = (s.match(/\/Type\s*\/Page[^s]/g) || []).length;
        const countM = s.match(/\/Count\s+(\d+)/);
        const hasText = /\/Font/.test(s) && /(Tj|TJ)\b/.test(s);
        resolve({ pdfPages: pages || (countM ? Number(countM[1]) : 0), pdfHasText: hasText });
      };
      r.onerror = () => resolve({});
      r.readAsArrayBuffer(file);
    });
  }
  function inspectImage(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => { resolve({ imgWidth: img.naturalWidth, imgHeight: img.naturalHeight }); URL.revokeObjectURL(url); };
      img.onerror = () => { resolve({}); URL.revokeObjectURL(url); };
      img.src = url;
    });
  }

  async function runFileCheck(file) {
    $('fileStatus').className = 'status';
    $('fileStatus').textContent = 'Checking ' + file.name + '…';
    const extra = { legalName: $('fileLegalName').value.trim(), year: $('fileYear').value || 2026 };
    const n = file.name.toLowerCase();
    if (n.endsWith('.pdf')) Object.assign(extra, await inspectPdf(file));
    else if (/\.(jpe?g|png)$/.test(n)) Object.assign(extra, await inspectImage(file));
    const res = M.preflightUploadFile({ name: file.name, size: file.size, type: file.type }, extra);
    fileIssues = res.issues;
    renderFile(res, file.name);
    $('fileStatus').className = 'status ok';
    $('fileStatus').textContent = 'Checked ' + file.name + ' — 100% locally in your browser.';
  }
  $('uploadFileInput').addEventListener('change', (ev) => { const f = ev.target.files && ev.target.files[0]; if (f) runFileCheck(f); });
  $('fileLegalName').addEventListener('change', () => { const f = $('uploadFileInput').files && $('uploadFileInput').files[0]; if (f) runFileCheck(f); });

  function renderMatrixCheck(aoa, label) {
    const res = E.checkMatrixAOA(aoa);
    $('matrixResultsWrap').hidden = false;
    const v = $('matrixVerdict');
    v.className = 'pf-verdict ' + (res.ok ? 'pass' : 'fail');
    v.innerHTML = res.ok ? '<h2>PASS — Matrix file ' + esc(label) + '</h2><p>10 job categories found; totals add up (grand total ' + res.grandTotal + ').</p>'
      : '<h2>FIX — Matrix file ' + esc(label) + '</h2><p>' + res.issues.length + ' problem(s) found.</p>';
    $('matrixIssues').innerHTML = res.issues.map(i => '<li>' + esc(i.msg) + '</li>').join('');
  }
  $('matrixFileInput').addEventListener('change', async (ev) => {
    const f = ev.target.files && ev.target.files[0];
    if (!f) return;
    try { const p = await readTable(f); renderMatrixCheck([p.headers, ...p.rawRows], f.name); }
    catch (err) { $('fileStatus').className = 'status bad'; $('fileStatus').textContent = 'Error reading matrix file: ' + err.message; }
  });
  $('btnLoadBrokenMatrix').addEventListener('click', async () => {
    try { const resp = await fetch('demo-broken-matrix.csv'); const p = E.parseCSVRaw(await resp.text()); renderMatrixCheck([p.headers, ...p.rawRows], 'Sample Matrix With a Totals Error'); }
    catch (err) { $('fileStatus').className = 'status bad'; $('fileStatus').textContent = 'Could not load sample matrix: ' + err.message; }
  });
})();
