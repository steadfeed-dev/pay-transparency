/* Steadfeed Compliance Suite — Shared EEO-1 Component 1 matrix engine.
 * Reusable, 100% client-side (also runs in Node for tests). Builds the EEO-1 Component 1
 * workforce matrix (10 job categories x 7 race/ethnicity x 2 sexes) from raw payroll/HRIS rows.
 * Used by the Massachusetts Workforce Data Report Builder and Pre-Flight Checker (Feb 1, 2027);
 * designed to be reused by the Colorado EEO-1 add-on build (July 1, 2027).
 * The engine never assigns, guesses or suggests a race/ethnicity or sex value.
 * Formatting and checking aid, not legal advice. */
(function (root) {
  'use strict';

  const JOB_CATEGORIES = [
    'Executive/Senior Level Officials and Managers',
    'First/Mid-Level Officials and Managers',
    'Professionals',
    'Technicians',
    'Sales Workers',
    'Administrative Support Workers',
    'Craft Workers',
    'Operatives',
    'Laborers and Helpers',
    'Service Workers'
  ];

  // EEO-1 Component 1 column order: Hispanic or Latino (M/F), then the six non-Hispanic race groups (M/F).
  const RACE_ETHNICITY = [
    { key: 'H', label: 'Hispanic or Latino' },
    { key: 'W', label: 'White', notHispanic: true },
    { key: 'B', label: 'Black or African American', notHispanic: true },
    { key: 'P', label: 'Native Hawaiian or Other Pacific Islander', notHispanic: true },
    { key: 'A', label: 'Asian', notHispanic: true },
    { key: 'I', label: 'American Indian or Alaska Native', notHispanic: true },
    { key: 'T', label: 'Two or More Races', notHispanic: true }
  ];
  const SEXES = [{ key: 'M', label: 'Male' }, { key: 'F', label: 'Female' }];
  const COLUMNS = [];
  RACE_ETHNICITY.forEach(r => SEXES.forEach(s => COLUMNS.push({ key: r.key + s.key, race: r.key, sex: s.key, raceLabel: r.label + (r.notHispanic ? ' (Not Hispanic or Latino)' : ''), sexLabel: s.label })));

  const REPORT_TYPES = {
    single: { label: 'Single-Establishment Employer Report', fileToken: 'EEO1_Single_Establishment_Report' },
    headquarters: { label: 'Headquarters Report', fileToken: 'EEO1_Headquarters_Report' },
    establishment: { label: 'Establishment-Level Report', fileToken: 'EEO1_Establishment_Report' },
    consolidated: { label: 'Consolidated Report', fileToken: 'EEO1_Consolidated_Report' },
    ma_establishments: { label: 'Massachusetts Establishments Report', fileToken: 'EEO1_Report_Massachusetts_Establishments' }
  };

  // ---------- CSV ----------
  function parseCSVRaw(text) {
    const rows = [];
    let row = [], f = '', q = false;
    text = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
        else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); rows.push(row); row = []; f = '';
      } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(x => String(x).trim() !== ''));
    const headers = (nonEmpty.shift() || []).map(h => String(h));
    return { headers, rawRows: nonEmpty, rows: nonEmpty.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? '']))) };
  }

  function csvEscape(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(aoa) { return aoa.map(r => r.map(csvEscape).join(',')).join('\r\n') + '\r\n'; }

  // ---------- Column auto-mapping ----------
  const FIELDS = [
    { key: 'employee_id', label: 'Employee ID', syn: ['employeeid', 'empid', 'id', 'employeenumber', 'empno', 'workerid', 'associateid', 'filenumber'] },
    { key: 'job_title', label: 'Job Title', syn: ['jobtitle', 'title', 'position', 'positiontitle', 'job'] },
    { key: 'eeo1_category', label: 'EEO-1 Job Category', syn: ['eeo1category', 'eeocategory', 'eeo1jobcategory', 'jobcategory', 'eeo1', 'eeoclassification', 'jobclassification', 'eeo1class'] },
    { key: 'sex', label: 'Sex / Gender', syn: ['sex', 'gender', 'legalgender', 'legalsex'] },
    { key: 'race_ethnicity', label: 'Race/Ethnicity (combined)', syn: ['raceethnicity', 'ethnicityrace', 'raceandethnicity', 'ethnicgroup', 'eeorace', 'eeoraceethnicity'] },
    { key: 'race', label: 'Race', syn: ['race', 'races'] },
    { key: 'ethnicity', label: 'Ethnicity (Hispanic or Latino?)', syn: ['ethnicity', 'hispanic', 'hispanicorlatino', 'hispaniclatino', 'ethnic'] },
    { key: 'establishment', label: 'Establishment / Location', syn: ['establishment', 'location', 'worklocation', 'site', 'establishmentname', 'locationname', 'branch', 'facility'] },
    { key: 'establishment_state', label: 'Establishment State', syn: ['establishmentstate', 'locationstate', 'sitestate', 'state', 'workstate'] },
    { key: 'establishment_address', label: 'Establishment Address', syn: ['establishmentaddress', 'locationaddress', 'address', 'streetaddress'] },
    { key: 'primary_work_state', label: 'Primary Work State', syn: ['primaryworkstate', 'primarystate', 'homestate', 'remoteworkstate', 'residenceworkstate'] },
    { key: 'is_headquarters', label: 'Headquarters Flag', syn: ['isheadquarters', 'headquarters', 'hq', 'hqflag'] },
    { key: 'hire_date', label: 'Hire Date', syn: ['hiredate', 'datehired', 'startdate', 'originalhiredate'] },
    { key: 'termination_date', label: 'Termination Date', syn: ['terminationdate', 'termdate', 'enddate', 'separationdate'] },
    { key: 'pay_period_start', label: 'Pay Period Start', syn: ['payperiodstart', 'periodstart', 'payperiodstartdate', 'snapshotstart'] },
    { key: 'pay_period_end', label: 'Pay Period End', syn: ['payperiodend', 'periodend', 'payperiodenddate', 'snapshotend', 'payperiod', 'checkdate'] }
  ];

  function normHeader(h) { return String(h ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

  function autoMap(headers) {
    const map = {};
    const used = new Set();
    const normList = (headers || []).map(h => ({ raw: h, norm: normHeader(h) }));
    // Pass 1: exact synonym match
    for (const f of FIELDS) {
      const hit = normList.find(h => !used.has(h.raw) && f.syn.includes(h.norm));
      if (hit) { map[f.key] = hit.raw; used.add(hit.raw); }
    }
    // Pass 2: containment (longest header first), skipping very short synonyms
    for (const f of FIELDS) {
      if (map[f.key]) continue;
      const hit = normList.find(h => !used.has(h.raw) && f.syn.some(s => s.length >= 5 && h.norm.includes(s)));
      if (hit) { map[f.key] = hit.raw; used.add(hit.raw); } else map[f.key] = '';
    }
    for (const f of FIELDS) if (!(f.key in map)) map[f.key] = '';
    return map;
  }

  function val(row, colMap, key) {
    const col = colMap && colMap[key];
    if (!col) return '';
    return String(row[col] ?? '');
  }

  // ---------- Normalizers ----------
  const BLANKISH_RE = /^(prefer(s)?\s+not.*|decline.*|refuse.*|unknown|not\s+(disclosed|specified|provided|reported|available|known)|choose\s+not.*|opt\s*out.*|rather\s+not.*|n\/?a|none|--?|null|undisclosed)$/i;
  function isBlankish(raw) { const s = String(raw ?? '').trim(); return !s || BLANKISH_RE.test(s); }

  // Sex: EEO-1 Component 1 matrix is binary (male or female). Non-binary/other values are flagged, never mapped.
  function normSex(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { key: '', status: 'blank' };
    if (BLANKISH_RE.test(s)) return { key: '', status: 'declined', original: s };
    const l = s.toLowerCase().replace(/[\s_.]+/g, ' ').trim();
    if (/^(f|female|woman|women|fem)$/.test(l)) return { key: 'F', status: 'ok' };
    if (/^(m|male|man|men)$/.test(l)) return { key: 'M', status: 'ok' };
    if (/^(x|nb|non[ -]?binary|genderqueer|other|unspecified|u)$/.test(l)) return { key: '', status: 'nonbinary', original: s };
    return { key: '', status: 'invalid', original: s };
  }

  function raceFromText(l) {
    if (/two\s*or\s*more|multi\s*racial|multiracial|mixed|2\s*or\s*more|2\+|biracial/.test(l)) return 'T';
    if (/american\s*indian|alaska\s*native|native\s*american|indigenous|\baian\b/.test(l)) return 'I';
    if (/hawaiian|pacific\s*islander|\bnhpi\b|samoan|guamanian|chamorro/.test(l)) return 'P';
    if (/black|african\s*american/.test(l)) return 'B';
    if (/asian/.test(l)) return 'A';
    if (/white|caucasian/.test(l)) return 'W';
    return '';
  }

  // Combined race/ethnicity value (single column).
  function normCombined(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { key: '', status: 'blank' };
    if (BLANKISH_RE.test(s)) return { key: '', status: 'declined', original: s };
    const l = s.toLowerCase().replace(/\s+/g, ' ');
    if (/hispanic|latino|latina|latinx|latine/.test(l) && !/not\s+hispanic|non[\s-]*hispanic/.test(l)) return { key: 'H', status: 'ok' };
    // More than one race listed with a separator counts as Two or More Races
    const parts = l.split(/\s*[;\/|]\s*|\s+and\s+/).filter(Boolean);
    if (parts.length > 1) {
      const keys = new Set(parts.map(raceFromText).filter(Boolean));
      if (keys.size > 1) return { key: 'T', status: 'ok' };
    }
    const k = raceFromText(l);
    if (k) return { key: k, status: 'ok' };
    if (/middle\s*east|north\s*africa|\bmena\b|some\s*other|other\s*race|^other$/.test(l)) return { key: '', status: 'needs_decision', original: s };
    return { key: '', status: 'invalid', original: s };
  }

  function normEthnicity(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { key: '', status: 'blank' };
    if (BLANKISH_RE.test(s)) return { key: '', status: 'declined', original: s };
    const l = s.toLowerCase().replace(/\s+/g, ' ');
    if (/^(not|non)[\s-]*(hispanic|latino)|^no$|^n$|^false$|^0$/.test(l)) return { key: 'NH', status: 'ok' };
    if (/hispanic|latino|latina|latinx|latine|^yes$|^y$|^true$|^1$/.test(l)) return { key: 'H', status: 'ok' };
    return { key: '', status: 'invalid', original: s };
  }

  // Split race + ethnicity: Hispanic or Latino takes precedence (EEO-1 instruction booklet).
  function normSplit(raceRaw, ethRaw) {
    const e = normEthnicity(ethRaw);
    if (e.key === 'H') return { key: 'H', status: 'ok', hispanicPrecedence: !isBlankish(raceRaw) && raceFromText(String(raceRaw).toLowerCase()) !== '' };
    const r = normCombined(raceRaw);
    if (r.key === 'H' && e.key === 'NH') return { key: '', status: 'conflict', original: String(raceRaw) + ' / ' + String(ethRaw) };
    if (e.status === 'blank' || e.status === 'declined') {
      if (r.status === 'ok') return { key: '', status: 'ethnicity_missing', original: String(ethRaw ?? '') };
      return r;
    }
    if (e.status === 'invalid') return { key: '', status: 'invalid', original: String(ethRaw) };
    return r;
  }

  function normRaceEthnicity(row, colMap) {
    const combinedCol = colMap.race_ethnicity;
    const raceCol = colMap.race, ethCol = colMap.ethnicity;
    if (combinedCol && !(raceCol && ethCol)) return normCombined(val(row, colMap, 'race_ethnicity'));
    if (raceCol && ethCol) return normSplit(val(row, colMap, 'race'), val(row, colMap, 'ethnicity'));
    if (combinedCol) return normCombined(val(row, colMap, 'race_ethnicity'));
    if (raceCol) {
      const r = normCombined(val(row, colMap, 'race'));
      // A race-only column with no ethnicity column cannot tell Hispanic or Latino apart unless the value itself says so.
      if (r.status === 'ok' && r.key !== 'H') return { key: '', status: 'ethnicity_missing', original: val(row, colMap, 'race') };
      return r;
    }
    if (ethCol) return { key: '', status: 'race_missing', original: val(row, colMap, 'ethnicity') };
    return { key: '', status: 'no_column' };
  }

  // ---------- Job categories ----------
  function normJobCategory(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { index: -1, status: 'blank' };
    const m = s.match(/^\s*(?:category\s*)?(\d{1,2})(?:\.\d+)?\s*[-.:)]?\s*(.*)$/i);
    if (m) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 10) return { index: n - 1, status: 'ok' };
      return { index: -1, status: 'invalid', original: s };
    }
    const l = s.toLowerCase();
    const exact = JOB_CATEGORIES.findIndex(c => c.toLowerCase() === l);
    if (exact >= 0) return { index: exact, status: 'ok' };
    if (/exec|senior[\s-]*level|chief/.test(l)) return { index: 0, status: 'ok' };
    if (/first|mid[\s-]*level|^managers?$|officials?\s*(and|&)\s*managers?/.test(l)) return { index: 1, status: 'ok' };
    if (/professional/.test(l)) return { index: 2, status: 'ok' };
    if (/technician/.test(l)) return { index: 3, status: 'ok' };
    if (/sales/.test(l)) return { index: 4, status: 'ok' };
    if (/admin|clerical|office\s*(and|&)\s*clerical/.test(l)) return { index: 5, status: 'ok' };
    if (/craft|skilled/.test(l)) return { index: 6, status: 'ok' };
    if (/operative|semi[\s-]*skilled/.test(l)) return { index: 7, status: 'ok' };
    if (/laborer|helper|unskilled/.test(l)) return { index: 8, status: 'ok' };
    if (/service/.test(l)) return { index: 9, status: 'ok' };
    return { index: -1, status: 'invalid', original: s };
  }

  // Heuristic job title -> category SUGGESTION (same approach as the Illinois builder). Always confirmed by the user.
  function suggestJobCategory(title) {
    const t = ' ' + String(title || '').toLowerCase() + ' ';
    if (!t.trim()) return -1;
    if (/\b(ceo|cfo|coo|cto|cio|cmo|vp|vice president|chief|president|evp|svp|executive director|owner|partner|managing director)\b/.test(t)) return 0;
    if (/\b(director|manager|supervisor|superintendent|lead|foreman|controller|head of)\b/.test(t)) return 1;
    if (/\b(technician|tech|paralegal|drafter|inspector|quality|lab|sonographer|phlebotomist|paramedic|help desk|it support)\b/.test(t)) return 3;
    if (/\b(engineer|developer|software|architect|accountant|attorney|lawyer|counsel|analyst|scientist|nurse|rn|pharmacist|human resources|recruiter|designer|marketing|consultant|specialist|planner|auditor|teacher|writer|editor)\b/.test(t)) return 2;
    if (/\b(sales|account executive|bdr|sdr|cashier|merchandiser|retail associate|broker|realtor|business development)\b/.test(t)) return 4;
    if (/\b(admin|administrative|clerk|receptionist|coordinator|assistant|bookkeeper|payroll|billing|customer service|data entry|scheduler|office|dispatcher)\b/.test(t)) return 5;
    if (/\b(electrician|plumber|mechanic|machinist|carpenter|welder|millwright|hvac|maintenance|toolmaker|roofer|mason|painter|pipefitter)\b/.test(t)) return 6;
    if (/\b(operator|driver|truck|forklift|assembler|fabricator|packer|press|cnc|delivery|courier|machine)\b/.test(t)) return 7;
    if (/\b(laborer|helper|warehouse|handler|loader|unloader|groundskeeper|stocker|picker|general worker|material)\b/.test(t)) return 8;
    if (/\b(janitor|custodian|cleaner|housekeeper|security|guard|cook|chef|server|bartender|barista|dishwasher|dietary|aide|caregiver|food|hospitality|waiter|busser)\b/.test(t)) return 9;
    return -1;
  }

  // ---------- States / dates ----------
  const STATE_NAMES = { massachusetts: 'MA', 'new hampshire': 'NH', connecticut: 'CT', 'rhode island': 'RI', vermont: 'VT', maine: 'ME', 'new york': 'NY' };
  function normState(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
    return STATE_NAMES[s.toLowerCase()] || s.toUpperCase();
  }
  function parseDate(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return null;
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return new Date(Date.UTC(y, +m[1] - 1, +m[2])); }
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }

  // ---------- Row preparation ----------
  /* opts: { categoryOverrides: {title: index}, rowOverrides: {rowNumber: {category?, sex?, race?, exclude?}} } */
  function prepareRows(rows, colMap, opts) {
    opts = opts || {};
    const catOver = opts.categoryOverrides || {};
    const rowOver = opts.rowOverrides || {};
    return rows.map((row, i) => {
      const rowNumber = i + 2; // spreadsheet row (header = row 1)
      const ov = rowOver[rowNumber] || {};
      const title = val(row, colMap, 'job_title').trim();
      const catRaw = val(row, colMap, 'eeo1_category');
      const cat = normJobCategory(catRaw);
      let category = -1, categorySource = '';
      if (ov.category !== undefined && ov.category !== '' && ov.category !== null) { category = Number(ov.category); categorySource = 'user'; }
      else if (cat.status === 'ok') { category = cat.index; categorySource = 'column'; }
      else if (title && catOver[title] !== undefined && catOver[title] !== '' && catOver[title] !== null) { category = Number(catOver[title]); categorySource = 'user_title'; }
      const suggestion = category < 0 ? suggestJobCategory(title) : -1;
      const sex = normSex(val(row, colMap, 'sex'));
      let sexKey = sex.key;
      if (ov.sex === 'M' || ov.sex === 'F') sexKey = ov.sex;
      const re = normRaceEthnicity(row, colMap);
      let raceKey = re.key;
      if (ov.race && RACE_ETHNICITY.some(r => r.key === ov.race)) raceKey = ov.race;
      const estState = normState(val(row, colMap, 'establishment_state'));
      const pws = normState(val(row, colMap, 'primary_work_state')) || estState;
      return {
        rowNumber,
        employeeId: val(row, colMap, 'employee_id').trim(),
        title,
        categoryRaw: catRaw.trim(),
        categoryStatus: cat.status,
        category, categorySource, suggestion,
        sexRaw: val(row, colMap, 'sex').trim(),
        sexStatus: sex.status, sex: sexKey,
        sexResolvedByUser: !sex.key && !!sexKey,
        raceRaw: (colMap.race_ethnicity ? val(row, colMap, 'race_ethnicity') : [val(row, colMap, 'race'), val(row, colMap, 'ethnicity')].filter((_, k) => k === 0 || colMap.ethnicity).join(' / ')).trim(),
        raceStatus: re.status, race: raceKey,
        raceResolvedByUser: !re.key && !!raceKey,
        hispanicPrecedence: !!re.hispanicPrecedence,
        establishment: val(row, colMap, 'establishment').trim() || '(no establishment)',
        establishmentState: estState,
        establishmentAddress: val(row, colMap, 'establishment_address').trim(),
        primaryWorkState: pws,
        isHQ: /^(y|yes|true|1|hq|headquarters)$/i.test(val(row, colMap, 'is_headquarters').trim()),
        hireDate: parseDate(val(row, colMap, 'hire_date')),
        termDate: parseDate(val(row, colMap, 'termination_date')),
        periodStart: parseDate(val(row, colMap, 'pay_period_start')),
        periodEnd: parseDate(val(row, colMap, 'pay_period_end')),
        excluded: !!ov.exclude
      };
    });
  }

  // ---------- Matrix ----------
  function emptyMatrix() {
    return { counts: JOB_CATEGORIES.map(() => COLUMNS.map(() => 0)) };
  }
  function matrixTotals(m) {
    const rowTotals = m.counts.map(r => r.reduce((a, b) => a + b, 0));
    const colTotals = COLUMNS.map((_, c) => m.counts.reduce((a, r) => a + r[c], 0));
    const grand = rowTotals.reduce((a, b) => a + b, 0);
    return { rowTotals, colTotals, grand };
  }
  function addMatrices(list) {
    const out = emptyMatrix();
    list.forEach(m => m.counts.forEach((r, i) => r.forEach((v, c) => { out.counts[i][c] += v; })));
    return out;
  }
  function buildMatrix(preparedRows) {
    const m = emptyMatrix();
    const unplaced = [];
    let excluded = 0;
    for (const r of preparedRows) {
      if (r.excluded) { excluded++; continue; }
      const c = COLUMNS.findIndex(col => col.race === r.race && col.sex === r.sex);
      if (r.category < 0 || r.category > 9 || c < 0) { unplaced.push(r); continue; }
      m.counts[r.category][c]++;
    }
    return { counts: m.counts, totals: matrixTotals(m), unplaced, excluded };
  }

  function matrixToAOA(matrix, opts) {
    opts = opts || {};
    const t = matrixTotals(matrix);
    const head1 = ['Job Categories'].concat(...RACE_ETHNICITY.map(r => [r.label + (r.notHispanic ? ' (Not Hispanic or Latino)' : ''), '']));
    const head2 = [''].concat(...RACE_ETHNICITY.map(() => ['Male', 'Female']), ['Total']);
    head1.push('Total');
    const body = JOB_CATEGORIES.map((name, i) => [(i + 1) + '. ' + name].concat(matrix.counts[i], [t.rowTotals[i]]));
    const total = ['Total'].concat(t.colTotals, [t.grand]);
    return [head1, head2, ...body, total];
  }

  function matrixLongAOA(matrix) {
    const out = [['job_category_number', 'job_category', 'race_ethnicity', 'sex', 'count']];
    JOB_CATEGORIES.forEach((name, i) => COLUMNS.forEach((col, c) => out.push([i + 1, name, col.raceLabel, col.sexLabel, matrix.counts[i][c]])));
    return out;
  }

  // Validate a matrix given as AOA (from an uploaded matrix CSV): 10 categories x 14 columns + totals.
  function checkMatrixAOA(aoa) {
    const issues = [];
    const rows = (aoa || []).filter(r => r.some(c => String(c ?? '').trim() !== ''));
    if (rows.length < 11) { issues.push({ sev: 'fail', msg: 'Matrix has fewer than 10 job-category rows plus a header.' }); return { ok: false, issues }; }
    // Find category rows by leading number or name
    const catRows = [];
    let totalRow = null;
    for (const r of rows) {
      const first = String(r[0] ?? '').trim();
      const n = normJobCategory(first.replace(/^\d+\.\s*/, (mm) => mm));
      if (/^total/i.test(first)) { totalRow = r; continue; }
      if (/^\s*(10|[1-9])\b/.test(first) || (n.status === 'ok' && !/^\s*$/.test(first) && JOB_CATEGORIES.some(c => first.toLowerCase().includes(c.toLowerCase().slice(0, 8))))) catRows.push(r);
    }
    if (catRows.length !== 10) issues.push({ sev: 'fail', msg: 'Expected 10 EEO-1 job-category rows; found ' + catRows.length + '.' });
    const nums = [];
    for (const r of catRows) {
      // numeric cells after the label
      const cells = r.slice(1).map(c => String(c ?? '').trim()).filter(c => c !== '');
      const parsed = cells.map(c => (/^\d+$/.test(c.replace(/,/g, '')) ? Number(c.replace(/,/g, '')) : NaN));
      if (parsed.some(x => isNaN(x))) issues.push({ sev: 'fail', msg: 'Non-integer or negative count in row "' + String(r[0]).trim() + '".' });
      if (parsed.length !== 14 && parsed.length !== 15) issues.push({ sev: 'fail', msg: 'Row "' + String(r[0]).trim() + '" has ' + parsed.length + ' count columns; expected 14 (7 race/ethnicity x 2 sexes) plus an optional row total.' });
      nums.push(parsed);
    }
    let grand = 0;
    nums.forEach(p => {
      const vals = p.filter(x => !isNaN(x));
      const cells = p.length === 15 ? vals.slice(0, 14) : vals;
      const sum = cells.reduce((a, b) => a + b, 0);
      grand += sum;
      if (p.length === 15 && vals[14] !== sum) issues.push({ sev: 'fail', msg: 'Row total does not equal the sum of its 14 columns (' + vals[14] + ' vs ' + sum + ').' });
    });
    if (totalRow) {
      const cells = totalRow.slice(1).map(c => String(c ?? '').trim()).filter(c => c !== '').map(c => Number(c.replace(/,/g, '')));
      const g = cells.length ? cells[cells.length - 1] : NaN;
      if (!isNaN(g) && g !== grand) issues.push({ sev: 'fail', msg: 'Grand total ' + g + ' does not match the sum of category rows (' + grand + ').' });
    }
    return { ok: !issues.some(i => i.sev === 'fail'), issues, grandTotal: grand, categoryRows: catRows.length };
  }

  // ---------- Establishments & reports ----------
  function listEstablishments(prepared) {
    const map = new Map();
    for (const r of prepared) {
      const key = r.establishment;
      if (!map.has(key)) map.set(key, { name: key, state: r.establishmentState, address: r.establishmentAddress, isHQ: false, count: 0, states: new Set() });
      const e = map.get(key);
      e.count++;
      if (r.isHQ) e.isHQ = true;
      if (r.establishmentState) e.states.add(r.establishmentState);
      if (!e.state && r.establishmentState) e.state = r.establishmentState;
      if (!e.address && r.establishmentAddress) e.address = r.establishmentAddress;
    }
    return [...map.values()].map(e => Object.assign(e, { states: [...e.states] }));
  }

  /* Build the report set.
   * opts: { selected: [establishment names] (default all), hqName, maStates: [names counted as MA] } */
  function buildReports(prepared, opts) {
    opts = opts || {};
    const ests = listEstablishments(prepared);
    const selected = opts.selected && opts.selected.length ? new Set(opts.selected) : new Set(ests.map(e => e.name));
    const inScope = prepared.filter(r => selected.has(r.establishment));
    const selEsts = ests.filter(e => selected.has(e.name));
    const reports = [];
    if (selEsts.length <= 1) {
      reports.push({ type: 'single', establishment: selEsts[0] ? selEsts[0].name : '', label: REPORT_TYPES.single.label, matrix: buildMatrix(inScope) });
    } else {
      let hq = opts.hqName && selected.has(opts.hqName) ? opts.hqName : (selEsts.find(e => e.isHQ) || selEsts[0]).name;
      const hqRows = inScope.filter(r => r.establishment === hq);
      reports.push({ type: 'headquarters', establishment: hq, label: REPORT_TYPES.headquarters.label + ' — ' + hq, matrix: buildMatrix(hqRows) });
      selEsts.filter(e => e.name !== hq).forEach(e => {
        reports.push({ type: 'establishment', establishment: e.name, label: REPORT_TYPES.establishment.label + ' — ' + e.name, matrix: buildMatrix(inScope.filter(r => r.establishment === e.name)) });
      });
      reports.push({ type: 'consolidated', establishment: '', label: REPORT_TYPES.consolidated.label, matrix: buildMatrix(inScope) });
    }
    const maSet = opts.maStates ? new Set(opts.maStates) : new Set(selEsts.filter(e => e.state === 'MA').map(e => e.name));
    const maRows = inScope.filter(r => maSet.has(r.establishment));
    const maReport = { type: 'ma_establishments', establishment: '', label: REPORT_TYPES.ma_establishments.label, matrix: buildMatrix(maRows), establishments: [...maSet].filter(n => selected.has(n)) };

    // Cross-check: HQ + establishment reports = consolidated
    let crossCheck = null;
    const cons = reports.find(r => r.type === 'consolidated');
    if (cons) {
      const sum = addMatrices(reports.filter(r => r.type !== 'consolidated').map(r => r.matrix));
      crossCheck = { ok: matrixTotals(sum).grand === cons.matrix.totals.grand && JSON.stringify(sum.counts) === JSON.stringify(cons.matrix.counts), sum: matrixTotals(sum).grand, consolidated: cons.matrix.totals.grand };
    }
    return { establishments: ests, selected: [...selected], reports, maReport, crossCheck, inScopeCount: inScope.length };
  }

  // ---------- File name rule (Secretary of the Commonwealth) ----------
  function sanitizeLegalName(name) {
    let s = String(name || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    s = s.replace(/&/g, ' and ').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    return s || 'LegalEntityName';
  }
  function buildFileName(legalName, reportType, year, establishment, ext) {
    const rt = REPORT_TYPES[reportType] || REPORT_TYPES.single;
    const parts = [sanitizeLegalName(legalName), rt.fileToken];
    if (reportType === 'establishment' && establishment) parts.push(sanitizeLegalName(establishment));
    if (year) parts.push(String(year));
    return parts.join('_') + '.' + (ext || 'pdf');
  }
  const REPORT_TYPE_WORDS = /(eeo[\s_-]*1|consolidated|headquarters|establishment|single)/i;
  function checkFileName(fileName, legalName) {
    const base = String(fileName || '').replace(/\.[^.]+$/, '');
    const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const issues = [];
    const ln = norm(legalName);
    if (!ln) issues.push({ sev: 'warn', code: 'name_no_legal', msg: 'Enter the legal name of the filing entity to check the file name.' });
    else if (!norm(base).includes(ln)) issues.push({ sev: 'warn', code: 'name_missing_legal', msg: 'The file name does not contain the legal name of the filing entity ("' + legalName + '").' });
    if (!REPORT_TYPE_WORDS.test(base)) issues.push({ sev: 'warn', code: 'name_missing_type', msg: 'The file name does not identify the type of report (for example EEO-1, Consolidated, Headquarters, Establishment or Single-Establishment).' });
    if (/\s{2,}|^\s|\s$/.test(base)) issues.push({ sev: 'warn', code: 'name_spaces', msg: 'The file name has stray leading, trailing or double spaces.' });
    return { ok: !issues.length, issues };
  }

  const ACCEPTED_EXT = ['pdf', 'jpg', 'jpeg', 'png'];
  function checkFileType(fileName) {
    const ext = (String(fileName || '').match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
    const ok = ACCEPTED_EXT.includes(ext);
    return { ok, ext, msg: ok ? 'File type .' + ext + ' is accepted (PDF, JPEG or PNG).' : 'File type .' + (ext || '?') + ' is not accepted. The Secretary of the Commonwealth accepts PDF, JPEG or PNG only.' };
  }

  // ---------- PDF writer (minimal, dependency-free, Helvetica standard fonts) ----------
  function pdfEscape(s) {
    return String(s ?? '').replace(/[\\()]/g, c => '\\' + c).replace(/[^\x20-\x7e]/g, c => {
      const map = { '\u2014': '-', '\u2013': '-', '\u2018': "'", '\u2019': "'", '\u201c': '"', '\u201d': '"', '\u00d7': 'x', '\u2022': '*', '\u00a0': ' ' };
      return map[c] || '?';
    });
  }
  // Approximate Helvetica width (average 0.52 em; good enough for wrapping/centering)
  function textWidth(s, size, bold) { return String(s).length * size * (bold ? 0.56 : 0.52); }
  function wrapText(s, maxWidth, size, bold) {
    const words = String(s ?? '').split(/\s+/);
    const lines = []; let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (textWidth(t, size, bold) > maxWidth && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }

  class PdfDoc {
    constructor(opts) {
      opts = opts || {};
      this.landscape = opts.landscape !== false;
      this.W = this.landscape ? 792 : 612;
      this.H = this.landscape ? 612 : 792;
      this.pages = [];
      this.newPage();
    }
    newPage() { this.ops = []; this.pages.push(this.ops); return this; }
    text(x, y, s, o) {
      o = o || {};
      const size = o.size || 9;
      const font = o.bold ? '/F2' : '/F1';
      let tx = x;
      if (o.align === 'center') tx = x - textWidth(s, size, o.bold) / 2;
      if (o.align === 'right') tx = x - textWidth(s, size, o.bold);
      const color = o.color || [0.06, 0.09, 0.16];
      this.ops.push(color.join(' ') + ' rg BT ' + font + ' ' + size + ' Tf ' + tx.toFixed(2) + ' ' + (this.H - y).toFixed(2) + ' Td (' + pdfEscape(s) + ') Tj ET');
      return this;
    }
    line(x1, y1, x2, y2, w, color) {
      this.ops.push((color || [0.6, 0.65, 0.7]).join(' ') + ' RG ' + (w || 0.5) + ' w ' + x1 + ' ' + (this.H - y1) + ' m ' + x2 + ' ' + (this.H - y2) + ' l S');
      return this;
    }
    rect(x, y, w, h, fill, stroke) {
      let s = '';
      if (fill) s += fill.join(' ') + ' rg ';
      if (stroke) s += stroke.join(' ') + ' RG 0.5 w ';
      s += x + ' ' + (this.H - y - h) + ' ' + w + ' ' + h + ' re ' + (fill && stroke ? 'B' : fill ? 'f' : 'S');
      this.ops.push(s);
      return this;
    }
    output() {
      const objs = [];
      const add = (s) => { objs.push(s); return objs.length; };
      const catalog = add('');
      const pagesObj = add('');
      const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
      const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
      const pageIds = [];
      this.pages.forEach((ops, i) => {
        const footer = '0.4 0.45 0.5 rg BT /F1 7 Tf 36 ' + 18 + ' Td (' + pdfEscape('Prepared with Steadfeed Compliance Suite - formatting and checking aid, not legal advice. Page ' + (i + 1) + ' of ' + this.pages.length) + ') Tj ET';
        const stream = ops.concat([footer]).join('\n');
        const content = add('<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream');
        const pid = add('<< /Type /Page /Parent ' + pagesObj + ' 0 R /MediaBox [0 0 ' + this.W + ' ' + this.H + '] /Resources << /Font << /F1 ' + f1 + ' 0 R /F2 ' + f2 + ' 0 R >> >> /Contents ' + content + ' 0 R >>');
        pageIds.push(pid);
      });
      objs[catalog - 1] = '<< /Type /Catalog /Pages ' + pagesObj + ' 0 R >>';
      objs[pagesObj - 1] = '<< /Type /Pages /Kids [' + pageIds.map(p => p + ' 0 R').join(' ') + '] /Count ' + pageIds.length + ' >>';
      let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
      const offsets = [];
      objs.forEach((o, i) => { offsets.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
      const xref = out.length;
      out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
      out += 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root ' + catalog + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n';
      const bytes = new Uint8Array(out.length);
      for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
      return bytes;
    }
  }

  function drawMatrix(doc, matrix, x, y, width) {
    const labelW = 190;
    const colW = (width - labelW) / 15;
    const hHead1 = 44, hHead2 = 14, hRow = 17;
    const brand = [0.04, 0.36, 0.31];
    const HEAD_LINES = {
      H: ['Hispanic or', 'Latino'],
      W: ['White', '(Not Hispanic', 'or Latino)'],
      B: ['Black or African', 'American', '(Not Hispanic', 'or Latino)'],
      P: ['Native Hawaiian', 'or Other Pacific', 'Islander', '(Not Hispanic', 'or Latino)'],
      A: ['Asian', '(Not Hispanic', 'or Latino)'],
      I: ['American Indian', 'or Alaska Native', '(Not Hispanic', 'or Latino)'],
      T: ['Two or More', 'Races', '(Not Hispanic', 'or Latino)']
    };
    doc.rect(x, y, width, hHead1 + hHead2, [0.93, 0.96, 0.95], [0.6, 0.65, 0.7]);
    doc.text(x + 4, y + hHead1 + 10, 'Job Categories', { size: 8, bold: true });
    RACE_ETHNICITY.forEach((r, i) => {
      const cx = x + labelW + i * 2 * colW;
      doc.line(cx, y, cx, y + hHead1 + hHead2);
      const lines = HEAD_LINES[r.key];
      const startY = y + (hHead1 - lines.length * 7.2) / 2 + 6.5;
      lines.forEach((ln, k) => doc.text(cx + colW, startY + k * 7.2, ln, { size: 6.3, bold: true, align: 'center' }));
      doc.text(cx + colW / 2, y + hHead1 + 10, 'Male', { size: 7, align: 'center' });
      doc.text(cx + colW + colW / 2, y + hHead1 + 10, 'Female', { size: 7, align: 'center' });
      doc.line(cx + colW, y + hHead1, cx + colW, y + hHead1 + hHead2);
    });
    const tx = x + labelW + 14 * colW;
    doc.line(tx, y, tx, y + hHead1 + hHead2);
    doc.text(tx + colW / 2, y + hHead1 + 10, 'Total', { size: 7, bold: true, align: 'center' });
    doc.line(x, y + hHead1, x + width, y + hHead1);
    let cy = y + hHead1 + hHead2;
    const t = matrixTotals(matrix);
    JOB_CATEGORIES.forEach((name, i) => {
      if (i % 2 === 1) doc.rect(x, cy, width, hRow, [0.975, 0.98, 0.985]);
      doc.rect(x, cy, width, hRow, null, [0.8, 0.83, 0.86]);
      doc.text(x + 4, cy + 12, (i + 1) + '. ' + name, { size: 7.5 });
      matrix.counts[i].forEach((v, c) => doc.text(x + labelW + c * colW + colW / 2, cy + 12, String(v), { size: 8, align: 'center' }));
      doc.text(tx + colW / 2, cy + 12, String(t.rowTotals[i]), { size: 8, bold: true, align: 'center' });
      cy += hRow;
    });
    doc.rect(x, cy, width, hRow, [0.9, 0.95, 0.94], [0.6, 0.65, 0.7]);
    doc.text(x + 4, cy + 12, 'Total', { size: 8, bold: true });
    t.colTotals.forEach((v, c) => doc.text(x + labelW + c * colW + colW / 2, cy + 12, String(v), { size: 8, bold: true, align: 'center' }));
    doc.text(tx + colW / 2, cy + 12, String(t.grand), { size: 8.5, bold: true, align: 'center', color: brand });
    // Group boundaries run the full height; the Male/Female divider inside each race/ethnicity group
    // starts below the race/ethnicity header row so it never cuts through the group label.
    for (let c = 0; c <= 15; c++) doc.line(x + labelW + c * colW, c % 2 === 1 ? y + hHead1 : y, x + labelW + c * colW, cy + hRow, 0.4);
    doc.rect(x, y, width, cy + hRow - y, null, [0.4, 0.45, 0.5]);
    return cy + hRow;
  }

  /* reports: [{type, label, establishment, matrix:{counts}, address?, state?}], ids: identifiers */
  function buildReportPdf(reports, ids, opts) {
    opts = opts || {};
    ids = ids || {};
    const doc = new PdfDoc({ landscape: true });
    reports.forEach((rep, idx) => {
      if (idx > 0) doc.newPage();
      const M = 36;
      doc.rect(0, 0, doc.W, 8, [0.04, 0.36, 0.31]);
      doc.text(M, 34, 'EEO-1 Component 1 - Employer Information Report (Workforce Matrix)', { size: 14, bold: true });
      doc.text(M, 50, (opts.jurisdictionLine || 'Prepared for Massachusetts Workforce Data Reporting') + ' - Reporting Year ' + (ids.year || ''), { size: 9, color: [0.3, 0.35, 0.4] });
      doc.text(M, 62, rep.label + (opts.draft ? '   [DRAFT PREVIEW]' : ''), { size: 11, bold: true, color: [0.04, 0.36, 0.31] });

      // identifiers block
      let y = 74;
      doc.rect(M, y, doc.W - 2 * M, 62, [0.975, 0.98, 0.985], [0.8, 0.83, 0.86]);
      const col2 = M + 370;
      const L = (x, yy, k, v) => { doc.text(x, yy, k, { size: 8, bold: true, color: [0.3, 0.35, 0.4] }); doc.text(x + 118, yy, v || '-', { size: 8.5 }); };
      L(M + 8, y + 14, 'Legal entity name', ids.legalName);
      L(M + 8, y + 27, 'Company address', ids.address);
      L(M + 8, y + 40, 'EIN', ids.ein);
      L(M + 8, y + 53, 'NAICS code (2022)', ids.naics);
      L(col2, y + 14, 'EEOC company/unit no.', ids.unitNumber);
      L(col2, y + 27, 'Establishment', rep.establishment || (rep.type === 'consolidated' ? 'All selected establishments' : rep.type === 'ma_establishments' ? (rep.establishments || []).join('; ') : ''));
      L(col2, y + 40, 'Workforce snapshot', ids.snapshot);
      L(col2, y + 53, 'Certifying official', ids.certifier);
      y += 76;
      doc.text(M, y, 'Section D - Employment Data: number of employees by job category, race/ethnicity and sex', { size: 9, bold: true });
      y += 8;
      y = drawMatrix(doc, rep.matrix, M, y, doc.W - 2 * M);
      y += 18;
      const t = rep.matrix.totals || matrixTotals(rep.matrix);
      doc.text(M, y, 'Total employees reported: ' + t.grand + (rep.matrix.excluded ? '   |   Excluded by employer decision: ' + rep.matrix.excluded : ''), { size: 8.5 });
      y += 14;
      if (rep.matrix.unplaced && rep.matrix.unplaced.length) {
        doc.text(M, y, 'WARNING: ' + rep.matrix.unplaced.length + ' employee row(s) are not placed in the matrix (missing job category, race/ethnicity or sex). Resolve them before submitting.', { size: 8.5, bold: true, color: [0.7, 0.2, 0.1] });
        y += 14;
      }
      const notes = [
        'Counts reflect employees on the payroll during the employer-selected pay period in the fourth quarter (October 1 - December 31). Each employee is counted once.',
        'Race/ethnicity and sex are as self-identified by employees or, where declined, as recorded by the employer. Component 2 pay data is not included.',
        'Massachusetts accepts PDF, JPEG or PNG only; the file name must identify the legal name of the filing entity and the type of report.'
      ];
      notes.forEach(n => { doc.text(M, y, n, { size: 7.5, color: [0.3, 0.35, 0.4] }); y += 11; });
    });
    return doc.output();
  }

  function buildChecklistPdf(ids, items, opts) {
    opts = opts || {};
    ids = ids || {};
    const doc = new PdfDoc({ landscape: false });
    const M = 48;
    doc.rect(0, 0, doc.W, 8, [0.04, 0.36, 0.31]);
    doc.text(M, 44, opts.title || 'Massachusetts Portal Submission Checklist', { size: 16, bold: true });
    doc.text(M, 62, 'Steadfeed Compliance Suite - ' + (ids.legalName || 'Legal entity') + ' - Reporting Year ' + (ids.year || ''), { size: 9, color: [0.3, 0.35, 0.4] });
    let y = 88;
    (items || []).forEach((it, i) => {
      const lines = wrapText(it.text, doc.W - 2 * M - 26, 10);
      doc.rect(M, y - 9, 11, 11, null, [0.3, 0.35, 0.4]);
      if (it.done) { doc.line(M + 2, y - 4, M + 5, y, 1.2, [0.04, 0.36, 0.31]); doc.line(M + 5, y, M + 10, y - 8, 1.2, [0.04, 0.36, 0.31]); }
      lines.forEach((ln, k) => doc.text(M + 22, y + k * 13, ln, { size: 10, bold: k === 0 && !!it.heading }));
      y += lines.length * 13 + 8;
      if (y > doc.H - 60) { doc.newPage(); y = 50; }
    });
    y += 6;
    doc.text(M, y, 'Formatting and checking aid, not legal advice. Steadfeed does not file on your behalf.', { size: 8.5, color: [0.3, 0.35, 0.4] });
    return doc.output();
  }

  const api = {
    JOB_CATEGORIES, RACE_ETHNICITY, SEXES, COLUMNS, REPORT_TYPES, FIELDS,
    parseCSVRaw, toCSV, normHeader, autoMap, val,
    isBlankish, normSex, normCombined, normEthnicity, normSplit, normRaceEthnicity,
    normJobCategory, suggestJobCategory, normState, parseDate,
    prepareRows, emptyMatrix, matrixTotals, addMatrices, buildMatrix, matrixToAOA, matrixLongAOA, checkMatrixAOA,
    listEstablishments, buildReports,
    sanitizeLegalName, buildFileName, checkFileName, checkFileType,
    PdfDoc, buildReportPdf, buildChecklistPdf
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.EEO1 = api;
})(typeof window !== 'undefined' ? window : globalThis);
