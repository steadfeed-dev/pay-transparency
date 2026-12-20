/* Steadfeed Compliance Suite — Free Illinois EPRC CSV Pre-Flight Checker UI */
(function () {
  'use strict';
  const E = window.ILEPRC;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function parseUploadedFile(file) {
    return new Promise((resolve, reject) => {
      const name = (file.name || '').toLowerCase();
      if (name.endsWith('.csv') || name.endsWith('.txt')) {
        const reader = new FileReader();
        reader.onload = () => {
          const parsed = E.parseCSVRaw(reader.result);
          resolve({ headers: parsed.headers, rawRows: parsed.rawRows });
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
            const rawRows = nonEmpty.map(r => r.map(c => String(c ?? '')));
            resolve({ headers, rawRows });
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = () => reject(new Error('Could not read spreadsheet file.'));
        reader.readAsArrayBuffer(file);
      } else {
        reject(new Error('Spreadsheet reader unavailable. Please upload a .csv file.'));
      }
    });
  }

  function renderResults(res, label) {
    $('pfStatus').className = 'status ok';
    $('pfStatus').textContent = 'Checked ' + res.inspectedDataRows + ' employee row(s) from ' + label + ' — 100% locally in your browser.';
    $('pfResultsWrap').hidden = false;

    const verdictEl = $('pfVerdict');
    if (res.verdict === 'PASS') {
      verdictEl.className = 'pf-verdict pass';
      verdictEl.innerHTML = '<h2>PASS — Ready for IDOL Portal Upload</h2><p>0 upload blockers found across ' +
        res.inspectedDataRows + ' employee rows (' + res.warningCount + ' advisory warning(s)). Exact 16-column headers, SSNs, $100 rounding, and Jan 1, 2027 demographic rules all pass.</p>';
    } else {
      verdictEl.className = 'pf-verdict fail';
      verdictEl.innerHTML = '<h2>FIX BEFORE UPLOAD — ' + res.errorCount + ' Rejection Blocker(s) Caught</h2><p>IDOL’s Jan 2027 portal would reject this file (' +
        res.errorCount + ' blocker(s) and ' + res.warningCount + ' warning(s) across ' + res.inspectedDataRows + ' data rows). Review each row below or open the Illinois EPRC Report Builder to auto-clean it in one pass.</p>';
    }

    const sc = res.summaryCounts;
    const cats = [
      { lbl: 'Jan 1, 2027 Demographics', n: sc.jan2027DemoBlockers + sc.demographicMismatch },
      { lbl: 'Stray Spaces', n: sc.straySpaces },
      { lbl: 'SSN Leading Zero / Format', n: sc.ssnIssues },
      { lbl: 'Wages & Hours Rounding', n: sc.wageIssues + sc.hourIssues },
      { lbl: 'Job Class / Title Conflict', n: sc.jobClassIssues + sc.titleClassConflicts },
      { lbl: 'Illinois Counties', n: sc.countyIssues },
      { lbl: 'PaidHS / Rate / CBA', n: sc.paidRateCbaIssues },
      { lbl: 'Header / Template Notes', n: sc.headerIssues + sc.templateNoteRows }
    ];
    $('pfCatGrid').innerHTML = cats.map(c =>
      '<div class="pf-cat' + (c.n > 0 ? ' hit' : '') + '"><div class="num">' + c.n + '</div><div class="lbl">' + esc(c.lbl) + '</div></div>'
    ).join('');

    const allIssues = [
      ...res.errors.map(e => Object.assign({ sev: 'Blocker' }, e)),
      ...res.warnings.map(w => Object.assign({ sev: 'Warning' }, w))
    ];
    const tbody = $('pfTable').querySelector('tbody');
    if (!allIssues.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="ok">Zero errors or warnings found. Your CSV matches the Oct 6, 2026 IDOL specification!</td></tr>';
    } else {
      tbody.innerHTML = allIssues.map(item => {
        const pill = item.sev === 'Blocker'
          ? '<span class="sev-pill err">Blocker</span>'
          : '<span class="sev-pill warn">Warning</span>';
        return '<tr><td>' + pill + '</td><td>' + esc(item.row) + '</td><td class="mono">' + esc(item.col) + '</td><td>' +
          esc(item.category) + '</td><td class="mono">' + esc(item.val === '' ? '(blank)' : item.val) + '</td><td>' +
          esc(item.msg) + '</td><td>' + esc(item.fix) + '</td></tr>';
      }).join('');
    }
  }

  $('pfFileInput').addEventListener('change', async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    if (!file) return;
    try {
      const parsed = await parseUploadedFile(file);
      const res = E.preflightCheck(parsed.headers, parsed.rawRows);
      renderResults(res, file.name);
    } catch (err) {
      $('pfStatus').className = 'status bad';
      $('pfStatus').textContent = 'Error reading file: ' + err.message;
    }
  });

  $('btnLoadBroken').addEventListener('click', async () => {
    $('pfStatus').className = 'status';
    $('pfStatus').textContent = 'Loading sample broken IDOL CSV…';
    try {
      const resp = await fetch('demo-broken-eprc.csv');
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const txt = await resp.text();
      const parsed = E.parseCSVRaw(txt);
      const res = E.preflightCheck(parsed.headers, parsed.rawRows);
      renderResults(res, 'Sample Broken IDOL CSV (classic upload traps)');
    } catch (err) {
      $('pfStatus').className = 'status bad';
      $('pfStatus').textContent = 'Could not load sample file: ' + err.message;
    }
  });
})();
