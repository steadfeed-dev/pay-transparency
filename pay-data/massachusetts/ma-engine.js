/* Steadfeed Compliance Suite — Massachusetts Workforce Data Report rules layer.
 * Sits on top of the shared EEO-1 matrix engine (../shared/eeo1/eeo1-matrix.js).
 * Adds Massachusetts-specific readiness checks, coverage helper and the Mass.gov portal file rules.
 * 100% client-side. Formatting and checking aid, not legal advice. */
(function (root) {
  'use strict';
  const E = (typeof module !== 'undefined' && module.exports) ? require('../shared/eeo1/eeo1-matrix.js') : root.EEO1;

  const MA_DEADLINE = 'Monday, February 1, 2027';
  const PORTAL_PAGE = 'https://www.sec.state.ma.us/divisions/corporations/eeo-data-reports.htm';
  const FAQ_PAGE = 'https://www.mass.gov/info-details/workforce-data-reporting-faqs';

  function issue(sev, code, row, col, category, val, msg, fix) {
    return { sev, code, row: row === undefined ? '' : row, col: col || '', category, val: val === undefined ? '' : val, msg, fix: fix || '' };
  }

  function coverage(prepared, jurisdiction) {
    const st = jurisdiction || 'MA';
    const ids = new Set();
    let rowsInState = 0;
    prepared.forEach(r => { if (r.primaryWorkState === st) { rowsInState++; ids.add(r.employeeId || ('row' + r.rowNumber)); } });
    const n = ids.size;
    return {
      state: st,
      employeesPrimaryInState: n,
      rows: rowsInState,
      totalRows: prepared.length,
      threshold: 100,
      belowThreshold: n < 100,
      note: n < 100
        ? n + ' employee(s) in this file have ' + st + ' as their primary place of work, which is under 100. Coverage depends on your ' + st + ' headcount across the prior calendar year (the statute says 100+ at any time; the AG FAQ describes an average over pay periods) and on being subject to federal EEO-1 filing. Confirm with your HR lead or counsel.'
        : n + ' employee(s) in this file have ' + st + ' as their primary place of work (100 or more in this snapshot). Coverage also requires being subject to federal EEO-1 filing. This is informational, not a legal determination.'
    };
  }

  /* Mode A: raw payroll/HRIS rows. headers, rows (objects), optional colMap. */
  function preflightPayroll(headers, rows, colMap, opts) {
    opts = opts || {};
    const map = colMap || E.autoMap(headers);
    const prepared = E.prepareRows(rows, map, opts.prepareOpts || {});
    const issues = [];
    const jurisdiction = opts.jurisdiction || 'MA';

    // 1. Required columns
    const missing = [];
    if (!map.sex) missing.push('Sex / Gender');
    if (!map.race_ethnicity && !map.race) missing.push('Race/Ethnicity');
    if (!map.eeo1_category && !map.job_title) missing.push('EEO-1 Job Category or Job Title');
    missing.forEach(m => issues.push(issue('fail', 'missing_column', '', '', 'Columns', m, 'Required column not found: ' + m + '.', 'Add the column or rename it so it can be mapped.')));
    if (!map.employee_id) issues.push(issue('warn', 'missing_id_column', '', '', 'Columns', 'Employee ID', 'No Employee ID column found, so duplicate employees cannot be checked.', 'Include a unique employee ID if available.'));
    if (!map.establishment) issues.push(issue('warn', 'missing_establishment_column', '', '', 'Columns', 'Establishment', 'No establishment/location column found. The file is treated as one establishment.', 'Add an establishment column for multi-establishment employers.'));
    if (!map.establishment_state && !map.primary_work_state) issues.push(issue('warn', 'missing_state_column', '', '', 'Columns', 'State', 'No establishment state or primary work state column found, so the Massachusetts headcount cannot be estimated.', 'Add a state column.'));
    const mapped = new Set(Object.values(map).filter(Boolean));
    const unmapped = headers.filter(h => !mapped.has(h) && String(h).trim() !== '');

    // Row-level checks
    const idSeen = new Map();
    const idEst = new Map();
    prepared.forEach(r => {
      const rn = r.rowNumber;
      // whitespace / formatting
      ['employee_id', 'job_title', 'eeo1_category', 'sex', 'race_ethnicity', 'race', 'ethnicity', 'establishment'].forEach(k => {
        if (!map[k]) return;
        const raw = E.val(r && rows[rn - 2] ? rows[rn - 2] : {}, map, k);
        if (raw !== raw.trim() && raw.trim() !== '') issues.push(issue('warn', 'stray_spaces', rn, map[k], 'Formatting', JSON.stringify(raw), 'Leading or trailing spaces in this value.', 'Trim spaces so values group consistently.'));
      });
      // job category
      if (r.category < 0) {
        const sugg = r.suggestion >= 0 ? ' Suggested from the job title: ' + (r.suggestion + 1) + ' - ' + E.JOB_CATEGORIES[r.suggestion] + ' (confirm before use).' : '';
        if (r.categoryStatus === 'invalid') issues.push(issue('fail', 'bad_job_category', rn, map.eeo1_category, 'Job Category', r.categoryRaw, 'Job category is not one of the 10 EEO-1 categories (1-10).' + sugg, 'Enter the correct EEO-1 job category 1-10.'));
        else issues.push(issue('fail', 'missing_job_category', rn, map.eeo1_category || map.job_title, 'Job Category', r.categoryRaw, 'Job category is missing, so this employee cannot be placed in the matrix.' + sugg, 'Assign one of the 10 EEO-1 job categories.'));
      }
      // sex
      if (!r.sex) {
        if (r.sexStatus === 'nonbinary') issues.push(issue('warn', 'nonbinary_sex', rn, map.sex, 'Sex', r.sexRaw, 'The EEO-1 matrix has only male and female columns. This value needs the employer\'s own decision; the tool never assigns one.', 'Decide how to report this employee using your records and EEO-1 instructions, or document the exclusion.'));
        else if (r.sexStatus === 'invalid') issues.push(issue('fail', 'bad_sex', rn, map.sex, 'Sex', r.sexRaw, 'Sex value is not recognized.', 'Correct the value (Male/Female) using your records.'));
        else issues.push(issue('fail', 'missing_sex', rn, map.sex, 'Sex', r.sexRaw, r.sexStatus === 'declined' ? 'Sex was declined or marked unknown.' : 'Sex is blank.', 'Complete from employment records (the EEO-1 instructions allow records or observer identification when self-identification is declined).'));
      }
      // race/ethnicity
      if (!r.race) {
        const col = map.race_ethnicity || map.race || map.ethnicity || '';
        if (r.raceStatus === 'invalid') issues.push(issue('fail', 'bad_race', rn, col, 'Race/Ethnicity', r.raceRaw, 'Race/ethnicity value does not match the 7 EEO-1 categories.', 'Correct the value using your records.'));
        else if (r.raceStatus === 'needs_decision') issues.push(issue('warn', 'race_needs_decision', rn, col, 'Race/Ethnicity', r.raceRaw, 'This value is not one of the 7 EEO-1 race/ethnicity categories and needs the employer\'s own decision.', 'Map it using your records and the EEO-1 instructions.'));
        else if (r.raceStatus === 'conflict') issues.push(issue('fail', 'race_conflict', rn, col, 'Race/Ethnicity', r.raceRaw, 'Race says Hispanic or Latino but ethnicity says Not Hispanic or Latino.', 'Check the employee\'s records.'));
        else if (r.raceStatus === 'ethnicity_missing') issues.push(issue('warn', 'ethnicity_missing', rn, map.ethnicity || '', 'Race/Ethnicity', r.raceRaw, 'Ethnicity (Hispanic or Latino?) is missing, so the EEO-1 category cannot be determined.', 'Add the ethnicity answer from your records.'));
        else if (r.raceStatus === 'no_column') { /* reported as missing column */ }
        else issues.push(issue('fail', 'missing_race', rn, col, 'Race/Ethnicity', r.raceRaw, r.raceStatus === 'declined' ? 'Race/ethnicity was declined or marked unknown.' : 'Race/ethnicity is blank.', 'Complete from employment records (the EEO-1 instructions allow records or observer identification when self-identification is declined).'));
      }
      // duplicates
      if (r.employeeId) {
        if (idSeen.has(r.employeeId)) {
          const prevEst = idEst.get(r.employeeId);
          if (prevEst !== r.establishment) issues.push(issue('warn', 'multi_establishment', rn, map.employee_id, 'Duplicates', r.employeeId, 'Employee ID also appears at establishment "' + prevEst + '". Each employee is counted once, at one establishment.', 'Keep the employee at the establishment where they worked during the snapshot.'));
          else issues.push(issue('fail', 'duplicate_id', rn, map.employee_id, 'Duplicates', r.employeeId, 'Duplicate employee ID (first seen on row ' + idSeen.get(r.employeeId) + ').', 'Remove the duplicate row so the employee is counted once.'));
        } else { idSeen.set(r.employeeId, rn); idEst.set(r.employeeId, r.establishment); }
      }
      // establishment state
      if (map.establishment && map.establishment_state && !r.establishmentState) issues.push(issue('warn', 'establishment_no_state', rn, map.establishment_state, 'Establishments', r.establishment, 'Establishment has no state.', 'Add the establishment state.'));
      // snapshot period
      const pd = r.periodEnd || r.periodStart;
      if (pd) {
        const m = pd.getUTCMonth();
        if (m < 9 || m > 11) issues.push(issue('warn', 'snapshot_outside_q4', rn, map.pay_period_end || map.pay_period_start, 'Snapshot', (r.periodStart ? r.periodStart.toISOString().slice(0, 10) + ' to ' : '') + (r.periodEnd ? r.periodEnd.toISOString().slice(0, 10) : ''), 'Pay period is outside the fourth quarter (October 1 - December 31) snapshot window.', 'Use an employer-selected pay period in Q4 of the reporting year.'));
      }
      // terminated before snapshot
      if (r.termDate && r.periodStart && r.termDate < r.periodStart) issues.push(issue('warn', 'terminated_before_snapshot', rn, map.termination_date, 'Snapshot', r.termDate.toISOString().slice(0, 10), 'Employee terminated before the snapshot pay period.', 'Include only employees employed during the snapshot pay period.'));
    });

    // coverage
    const cov = coverage(prepared, jurisdiction);
    if (map.establishment_state || map.primary_work_state) {
      issues.push(issue(cov.belowThreshold ? 'warn' : 'info', 'coverage', '', '', jurisdiction + ' Coverage', cov.employeesPrimaryInState, cov.note, 'Confirm coverage with your HR lead or counsel.'));
    }

    // establishments
    const ests = E.listEstablishments(prepared);
    const reports = E.buildReports(prepared, { jurisdiction });
    const matrix = E.buildMatrix(prepared);

    const errors = issues.filter(i => i.sev === 'fail');
    const warnings = issues.filter(i => i.sev === 'warn');
    const infos = issues.filter(i => i.sev === 'info');
    return {
      mode: 'payroll', colMap: map, rowCount: prepared.length, prepared,
      issues, errors, warnings, infos,
      errorCount: errors.length, warningCount: warnings.length,
      verdict: errors.length ? 'FIX' : (warnings.length ? 'REVIEW' : 'PASS'),
      coverage: cov, establishments: ests, unmapped,
      matrix, reports,
      counts: {
        jobCategory: issues.filter(i => i.category === 'Job Category').length,
        sex: issues.filter(i => i.category === 'Sex').length,
        race: issues.filter(i => i.category === 'Race/Ethnicity').length,
        duplicates: issues.filter(i => i.category === 'Duplicates').length,
        formatting: issues.filter(i => i.category === 'Formatting').length,
        snapshot: issues.filter(i => i.category === 'Snapshot').length,
        establishments: issues.filter(i => i.category === 'Establishments' || i.code === 'missing_establishment_column').length,
        columns: issues.filter(i => i.category === 'Columns').length
      }
    };
  }

  /* Mode B: the file the employer plans to upload. meta: {name, size, type}; extra: {legalName, pdfPages, pdfHasText, imgWidth, imgHeight} */
  function preflightUploadFile(meta, extra) {
    extra = extra || {};
    const issues = [];
    const ft = E.checkFileType(meta.name);
    if (!ft.ok) issues.push(issue('fail', 'file_type', '', '', 'File Type', '.' + ft.ext, ft.msg + ' Spreadsheet exports (CSV, XLS, XLSX), Word files and HEIC photos cannot be uploaded.', 'Save or print the EEO-1 report as a PDF (or export a clear JPEG/PNG).'));
    else issues.push(issue('pass', 'file_type', '', '', 'File Type', '.' + ft.ext, ft.msg, ''));
    const fn = E.checkFileName(meta.name, extra.legalName);
    fn.issues.forEach(i => issues.push(issue('warn', i.code, '', '', 'File Name', meta.name, i.msg + ' The Secretary of the Commonwealth requires the file name to clearly identify the legal name of the filing entity and the type of report.', 'Rename it, for example ' + E.buildFileName(extra.legalName || 'Legal Entity Name', 'consolidated', extra.year || 2026) + '.')));
    if (fn.ok) issues.push(issue('pass', 'file_name', '', '', 'File Name', meta.name, 'File name includes the legal name and a report type.', ''));
    if (meta.size !== undefined && meta.size < 5000 && ft.ok) issues.push(issue('warn', 'file_small', '', '', 'Legibility', meta.size + ' bytes', 'The file is very small, which can mean a low-resolution or incomplete image.', 'Check that the report is complete and legible.'));
    if (extra.imgWidth) {
      if (extra.imgWidth < 1200) issues.push(issue('warn', 'image_low_res', '', '', 'Legibility', extra.imgWidth + ' x ' + extra.imgHeight + ' px', 'Image is under about 1200 px wide and may be hard to read. Mass.gov reported submissions that could not be processed because they were illegible.', 'Use a higher-resolution export or a PDF.'));
      else issues.push(issue('pass', 'image_res', '', '', 'Legibility', extra.imgWidth + ' x ' + extra.imgHeight + ' px', 'Image resolution looks adequate.', ''));
    }
    if (extra.pdfPages !== undefined) {
      issues.push(issue('info', 'pdf_pages', '', '', 'Legibility', extra.pdfPages + ' page(s)', 'PDF has ' + extra.pdfPages + ' page(s).', ''));
      if (extra.pdfHasText === false) issues.push(issue('warn', 'pdf_scanned', '', '', 'Legibility', 'no text layer', 'This PDF appears to be a scanned image with no text layer. Make sure every number is legible.', 'Prefer a PDF exported directly from the source rather than a scan or photo.'));
    }
    const errors = issues.filter(i => i.sev === 'fail');
    const warnings = issues.filter(i => i.sev === 'warn');
    return { mode: 'file', issues, errors, warnings, errorCount: errors.length, warningCount: warnings.length, verdict: errors.length ? 'FIX' : (warnings.length ? 'REVIEW' : 'PASS') };
  }

  function issuesToCSV(issues) {
    const aoa = [['Severity', 'Row', 'Column', 'Category', 'Found Value', 'Issue', 'Suggested Fix']];
    issues.forEach(i => aoa.push([i.sev, i.row, i.col, i.category, i.val, i.msg, i.fix]));
    return E.toCSV(aoa);
  }

  function checklistItems(ids, reports, fileNames) {
    ids = ids || {};
    return [
      { text: 'Deadline: ' + MA_DEADLINE + '. February 1 falls on a Monday in 2027, so it does not move. Mass.gov states the February 1, 2027 requirement remains in effect for this cycle.' },
      { text: 'Confirm coverage: 100 or more employees in Massachusetts and subject to federal EEO-1 filing. This checklist does not decide coverage.' },
      { text: 'Choose the report copy: the most recent EEO-1 report. Multi-state employers may submit the Consolidated, Headquarters or Establishment report, as long as it covers all Massachusetts establishments.' },
      { text: 'Check the matrix: 10 job categories, 7 race/ethnicity groups by male/female, row and column totals, and (for multi-establishment employers) Headquarters + Establishment reports = Consolidated.' },
      { text: 'Identifiers on the report: legal name ' + (ids.legalName || '________') + ', EIN ' + (ids.ein || '________') + ', NAICS ' + (ids.naics || '________') + '.' },
      { text: 'File format: PDF, JPEG or PNG only. Do not upload CSV, Excel or Word files.' },
      { text: 'File name: must clearly identify the legal name of the filing entity and the type of report. Prepared file name(s): ' + ((fileNames && fileNames.length) ? fileNames.join('; ') : '________') },
      { text: 'Legibility: open the PDF and confirm every number, label and identifier is readable (no photos of screens, blurry scans or cut-off tables).' },
      { text: 'Upload through the Secretary of the Commonwealth EEO Wage and Workforce Data Reports page: ' + PORTAL_PAGE },
      { text: 'Save the upload confirmation and keep a copy of the submitted report with your records. Individual reports are not public records.' },
      { text: 'Watch for updated EOLWD guidance on future cycles after the federal EEO-1 change takes effect on February 9, 2027.' }
    ];
  }

  const api = { MA_DEADLINE, PORTAL_PAGE, FAQ_PAGE, coverage, preflightPayroll, preflightUploadFile, issuesToCSV, checklistItems, EEO1: E };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MAWDR = api;
})(typeof window !== 'undefined' ? window : globalThis);
