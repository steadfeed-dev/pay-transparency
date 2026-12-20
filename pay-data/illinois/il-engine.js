/* Steadfeed Compliance Suite — Illinois EPRC Report Builder & Pre-Flight Engine.
 * 100% client-side, zero-upload rule engine aligned to IDOL's Oct 6, 2026 template
 * and Jan 1, 2027 zero-tolerance demographic rules.
 * Formatting and checking aid, not legal advice. */
(function (root) {
  'use strict';

  const TEMPLATE_DATE = 'October 6, 2026';

  // Exact 16 columns in exact IDOL order
  const IDOL_HEADERS = [
    'FirstName', 'LastName', 'SSN', 'Gender', 'Race', 'Ethnicity',
    'Wages', 'HoursWorked', 'HireDate', 'TerminationDate',
    'JobClassification', 'JobTitle', 'County', 'PaidHS', 'BaseHourlyRate', 'CBAYN'
  ];

  // Exact allowed values from IDOL Oct 6, 2026 template
  const GENDERS = ['Female', 'Male', 'Non-Binary'];

  const RACES = [
    'American Indian or Alaskan Native alone',
    'Asian alone',
    'Black or African American alone',
    'Hispanic or Latino of any race',
    'Middle Eastern or North African',
    'Native Hawaiian or Other Pacific Islander Alone',
    'White alone',
    'Some other race alone',
    'Two or more races'
  ];

  const ETHNICITIES = ['Hispanic or Latino', 'Not Hispanic or Latino'];

  const JOB_CLASSIFICATIONS = [
    'Executive/Senior Level Official or Manager',
    'First/Mid-Level Official or Manager',
    'Professional',
    'Technician',
    'Sales Worker',
    'Administrative Support Worker',
    'Craft Worker (formerly Craft Worker (Skilled))',
    'Operative (formerly Operative (Semi-skilled))',
    'Laborer or Helper (formerly Laborer (Unskilled))',
    'Service Worker'
  ];

  const PAID_HS = ['H', 'S'];
  const CBA_YN = ['Y', 'N'];

  // Official 102 Illinois counties from U.S. Census Bureau 2020 list
  const IL_COUNTIES = [
    'Adams','Alexander','Bond','Boone','Brown','Bureau','Calhoun','Carroll','Cass','Champaign',
    'Christian','Clark','Clay','Clinton','Coles','Cook','Crawford','Cumberland','DeKalb','De Witt',
    'Douglas','DuPage','Edgar','Edwards','Effingham','Fayette','Ford','Franklin','Fulton','Gallatin',
    'Greene','Grundy','Hamilton','Hancock','Hardin','Henderson','Henry','Iroquois','Jackson','Jasper',
    'Jefferson','Jersey','Jo Daviess','Johnson','Kane','Kankakee','Kendall','Knox','Lake','LaSalle',
    'Lawrence','Lee','Livingston','Logan','McDonough','McHenry','McLean','Macon','Macoupin','Madison',
    'Marion','Marshall','Mason','Massac','Menard','Mercer','Monroe','Montgomery','Morgan','Moultrie',
    'Ogle','Peoria','Perry','Piatt','Pike','Pope','Pulaski','Putnam','Randolph','Richland',
    'Rock Island','St. Clair','Saline','Sangamon','Schuyler','Scott','Shelby','Stark','Stephenson','Tazewell',
    'Union','Vermilion','Wabash','Warren','Washington','Wayne','White','Whiteside','Will','Williamson',
    'Winnebago','Woodford'
  ];

  // Lookup map for county normalization (case-insensitive, variants)
  const COUNTY_MAP = new Map();
  for (const c of IL_COUNTIES) {
    COUNTY_MAP.set(c.toLowerCase(), c);
    COUNTY_MAP.set(c.toLowerCase().replace(/[^a-z]/g, ''), c);
  }
  COUNTY_MAP.set('dewitt', 'De Witt');
  COUNTY_MAP.set('de witt', 'De Witt');
  COUNTY_MAP.set('dekalb', 'DeKalb');
  COUNTY_MAP.set('de kalb', 'DeKalb');
  COUNTY_MAP.set('dupage', 'DuPage');
  COUNTY_MAP.set('du page', 'DuPage');
  COUNTY_MAP.set('lasalle', 'LaSalle');
  COUNTY_MAP.set('la salle', 'LaSalle');
  COUNTY_MAP.set('jodaviess', 'Jo Daviess');
  COUNTY_MAP.set('jo daviess', 'Jo Daviess');
  COUNTY_MAP.set('st clair', 'St. Clair');
  COUNTY_MAP.set('stclair', 'St. Clair');
  COUNTY_MAP.set('saint clair', 'St. Clair');
  COUNTY_MAP.set('saintclair', 'St. Clair');
  COUNTY_MAP.set('rockisland', 'Rock Island');

  // Column auto-mapping definitions for payroll CSV/XLSX imports
  const FIELDS = [
    { key: 'FirstName', label: 'First Name', req: true, syn: ['firstname', 'first name', 'first', 'fname', 'given name', 'employee first name'] },
    { key: 'LastName', label: 'Last Name', req: true, syn: ['lastname', 'last name', 'last', 'lname', 'surname', 'family name', 'employee last name'] },
    { key: 'SSN', label: 'SSN (Last 4 Digits)', req: true, syn: ['ssn', 'ssn last 4', 'last 4 ssn', 'last4', 'social security', 'ssn4', 'ssn_last4'] },
    { key: 'Gender', label: 'Gender', req: true, syn: ['gender', 'sex', 'eeo gender', 'eeo sex'] },
    { key: 'Race', label: 'Race', req: true, syn: ['race', 'eeo race', 'race ethnicity', 'race/ethnicity'] },
    { key: 'Ethnicity', label: 'Ethnicity', req: true, syn: ['ethnicity', 'hispanic', 'hispanic or latino', 'eeo ethnicity'] },
    { key: 'Wages', label: 'W-2 Box 5 Wages', req: true, syn: ['wages', 'w2 box 5', 'w-2 box 5', 'box 5', 'box 5 wages', 'annual wages', 'gross wages', 'medicare wages', 'pay', 'compensation'] },
    { key: 'HoursWorked', label: 'Hours Worked (incl. PTO)', req: true, syn: ['hoursworked', 'hours worked', 'hours', 'annual hours', 'total hours', 'paid hours', 'ytd hours'] },
    { key: 'HireDate', label: 'Hire / Position Start Date', req: true, syn: ['hiredate', 'hire date', 'start date', 'position start date', 'date of hire', 'hired'] },
    { key: 'TerminationDate', label: 'Termination / Position End Date', req: false, syn: ['terminationdate', 'termination date', 'term date', 'end date', 'position end date', 'separation date', 'terminated'] },
    { key: 'JobClassification', label: 'Job Classification (10 IDOL categories)', req: false, syn: ['jobclassification', 'job classification', 'eeo category', 'eeo1', 'eeo-1', 'job category', 'classification'] },
    { key: 'JobTitle', label: 'Job Title', req: true, syn: ['jobtitle', 'job title', 'title', 'position', 'position title', 'role'] },
    { key: 'County', label: 'Illinois County', req: true, syn: ['county', 'il county', 'illinois county', 'work county', 'work location county'] },
    { key: 'PaidHS', label: 'Paid Hourly (H) or Salary (S)', req: true, syn: ['paidhs', 'paid hs', 'paid h/s', 'pay type', 'hourly or salary', 'flsa', 'h/s', 'pay basis'] },
    { key: 'BaseHourlyRate', label: 'Base Hourly Rate', req: false, syn: ['basehourlyrate', 'base hourly rate', 'hourly rate', 'base rate', 'pay rate', 'rate'] },
    { key: 'CBAYN', label: 'Covered by CBA (Y/N)', req: true, syn: ['cbayn', 'cba yn', 'cba y/n', 'cba', 'union', 'collective bargaining', 'union status'] }
  ];

  // ---------- CSV helpers ----------
  function toCSV(headers, rows) {
    const esc = (v) => {
      const s = v === null || v === undefined ? '' : String(v);
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    return [headers.map(esc).join(','), ...rows.map(r => headers.map(h => esc(r[h])).join(','))].join('\r\n') + '\r\n';
  }

  function parseCSVRaw(text) {
    const rows = [];
    let row = [], f = '', q = false;
    text = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { f += '"'; i++; }
          else q = false;
        } else f += c;
      } else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(f); rows.push(row); row = []; f = '';
      } else f += c;
    }
    if (f !== '' || row.length) { row.push(f); rows.push(row); }
    const nonEmpty = rows.filter(r => r.some(x => x.trim() !== ''));
    const headers = nonEmpty.shift() || [];
    return {
      headers,
      rawRows: nonEmpty,
      rows: nonEmpty.map(r => Object.fromEntries(headers.map((h, i) => [h, r[i] ?? ''])))
    };
  }

  function normHeader(h) {
    return String(h || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function autoMap(headers) {
    const map = {};
    const used = new Set();
    const normList = headers.map(h => ({ raw: h, norm: normHeader(h) }));
    for (const f of FIELDS) {
      // Exact match on key or normalized synonym first
      let hit = normList.find(h => !used.has(h.raw) && (h.raw.trim() === f.key || f.syn.includes(h.norm)));
      if (!hit) {
        hit = normList.find(h => !used.has(h.raw) && f.syn.some(s => h.norm.includes(s) || s.includes(h.norm) && h.norm.length >= 3));
      }
      if (hit) { map[f.key] = hit.raw; used.add(hit.raw); }
      else map[f.key] = '';
    }
    return map;
  }

  // ---------- Normalizers ----------
  const PREFERS_NOT_RE = /prefer(s)?\s+not|decline|refuse|unknown|not\s+(disclosed|specified|provided|reported|available)|choose\s+not|opt\s*out|rather\s+not|^n\/?a$|^none$|^--?$/i;

  function isPrefersNot(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return false;
    return PREFERS_NOT_RE.test(s);
  }

  function normSSN(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, reason: 'missing', padded: false };
    const digits = s.replace(/[^0-9]/g, '');
    if (!digits) return { value: '', ok: false, reason: 'invalid', padded: false };
    if (digits.length === 9) return { value: digits.slice(-4), ok: true, reason: 'trimmed9', padded: false };
    if (digits.length > 4) return { value: digits.slice(-4), ok: false, reason: 'too_many_digits', padded: false };
    if (digits.length < 4) return { value: digits.padStart(4, '0'), ok: true, reason: 'padded', padded: true };
    return { value: digits, ok: true, reason: 'exact', padded: false };
  }

  function normGender(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, jan2027: true, reason: 'blank' };
    if (isPrefersNot(s)) return { value: '', ok: false, jan2027: true, reason: 'prefers_not', original: s };
    const l = s.toLowerCase();
    if (l === 'f' || l === 'female' || l === 'woman') return { value: 'Female', ok: true, exact: s === 'Female' };
    if (l === 'm' || l === 'male' || l === 'man') return { value: 'Male', ok: true, exact: s === 'Male' };
    if (l === 'nb' || l === 'x' || l === 'non-binary' || l === 'nonbinary' || l === 'non binary') return { value: 'Non-Binary', ok: true, exact: s === 'Non-Binary' };
    return { value: '', ok: false, jan2027: true, reason: 'unrecognized', original: s };
  }

  function normRace(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, jan2027: true, reason: 'blank' };
    if (isPrefersNot(s)) return { value: '', ok: false, jan2027: true, reason: 'prefers_not', original: s };
    const exact = RACES.find(r => r === s);
    if (exact) return { value: exact, ok: true, exact: true };
    const l = s.toLowerCase().replace(/\s+/g, ' ');
    const ci = RACES.find(r => r.toLowerCase() === l);
    if (ci) return { value: ci, ok: true, exact: false };
    if (/hispanic|latino|latina|latinx/.test(l)) return { value: 'Hispanic or Latino of any race', ok: true, exact: false };
    if (/middle\s*east|north\s*africa|\bmena\b/.test(l)) return { value: 'Middle Eastern or North African', ok: true, exact: false };
    if (/american\s*indian|alaska(n)?\s*native|native\s*american|indigenous|\baian\b/.test(l)) return { value: 'American Indian or Alaskan Native alone', ok: true, exact: false };
    if (/hawaiian|pacific\s*islander|\bnhpi\b/.test(l)) return { value: 'Native Hawaiian or Other Pacific Islander Alone', ok: true, exact: false };
    if (/two\s*or\s*more|multi\s*racial|mixed|2\+/.test(l)) return { value: 'Two or more races', ok: true, exact: false };
    if (/black|african\s*american/.test(l)) return { value: 'Black or African American alone', ok: true, exact: false };
    if (/asian/.test(l)) return { value: 'Asian alone', ok: true, exact: false };
    if (/white|caucasian/.test(l)) return { value: 'White alone', ok: true, exact: false };
    if (/some\s*other|other\s*race|^other$/.test(l)) return { value: 'Some other race alone', ok: true, exact: false };
    return { value: '', ok: false, jan2027: true, reason: 'unrecognized', original: s };
  }

  function normEthnicity(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, jan2027: true, reason: 'blank' };
    if (isPrefersNot(s)) return { value: '', ok: false, jan2027: true, reason: 'prefers_not', original: s };
    if (s === 'Hispanic or Latino' || s === 'Not Hispanic or Latino') return { value: s, ok: true, exact: true };
    const l = s.toLowerCase().replace(/\s+/g, ' ');
    if (/^(not|non)[\s-]*(hispanic|latino)|^no$|^n$/.test(l)) return { value: 'Not Hispanic or Latino', ok: true, exact: false };
    if (/hispanic|latino|latina|latinx|^yes$|^y$/.test(l)) return { value: 'Hispanic or Latino', ok: true, exact: false };
    return { value: '', ok: false, jan2027: true, reason: 'unrecognized', original: s };
  }

  function normCounty(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, reason: 'blank' };
    const cleaned = s.replace(/\s+county$/i, '').replace(/\s+/g, ' ').trim();
    const hit = COUNTY_MAP.get(cleaned.toLowerCase()) || COUNTY_MAP.get(cleaned.toLowerCase().replace(/[^a-z]/g, ''));
    if (hit) return { value: hit, ok: true, exact: s === hit, changed: s !== hit };
    return { value: cleaned, ok: false, reason: 'unrecognized', original: s };
  }

  function normPaidHS(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, reason: 'blank' };
    const l = s.toLowerCase();
    if (l === 'h' || l === 'hourly' || l === 'non-exempt' || l === 'nonexempt' || l === 'hour') return { value: 'H', ok: true, exact: s === 'H' };
    if (l === 's' || l === 'salary' || l === 'salaried' || l === 'exempt') return { value: 'S', ok: true, exact: s === 'S' };
    return { value: '', ok: false, reason: 'invalid', original: s };
  }

  function normCBA(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, reason: 'blank' };
    const l = s.toLowerCase();
    if (l === 'y' || l === 'yes' || l === 'true' || l === '1' || l === 'union') return { value: 'Y', ok: true, exact: s === 'Y' };
    if (l === 'n' || l === 'no' || l === 'false' || l === '0' || l === 'non-union' || l === 'nonunion') return { value: 'N', ok: true, exact: s === 'N' };
    return { value: '', ok: false, reason: 'invalid', original: s };
  }

  function parseNumber(raw) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
    const s = String(raw ?? '').trim().replace(/[$,\s]/g, '');
    if (!s) return NaN;
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  }

  function roundToNearest100(n) {
    return Math.round(n / 100) * 100;
  }

  function parseDate(raw) {
    if (raw === null || raw === undefined || String(raw).trim() === '') return { ok: true, empty: true, formatted: '', date: null };
    if (raw instanceof Date && !isNaN(raw.getTime())) {
      const m = raw.getMonth() + 1, d = raw.getDate(), y = raw.getFullYear();
      return { ok: true, empty: false, formatted: m + '/' + d + '/' + y, date: new Date(y, m - 1, d) };
    }
    const s = String(raw).trim();
    // Excel serial date number
    if (/^\d{4,5}(\.\d+)?$/.test(s)) {
      const serial = Number(s);
      if (serial > 1000 && serial < 90000) {
        const dt = new Date(Math.round((serial - 25569) * 86400 * 1000));
        const m = dt.getUTCMonth() + 1, d = dt.getUTCDate(), y = dt.getUTCFullYear();
        return { ok: true, empty: false, formatted: m + '/' + d + '/' + y, date: new Date(y, m - 1, d) };
      }
    }
    // M/D/YYYY or M-D-YYYY
    let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (m) {
      let mo = Number(m[1]), da = Number(m[2]), yr = Number(m[3]);
      if (yr < 100) yr += yr >= 50 ? 1900 : 2000;
      const dt = new Date(yr, mo - 1, da);
      if (dt.getFullYear() === yr && dt.getMonth() === mo - 1 && dt.getDate() === da) {
        return { ok: true, empty: false, formatted: mo + '/' + da + '/' + yr, date: dt };
      }
      return { ok: false, empty: false, formatted: '', date: null };
    }
    // YYYY-MM-DD
    m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
    if (m) {
      const yr = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
      const dt = new Date(yr, mo - 1, da);
      if (dt.getFullYear() === yr && dt.getMonth() === mo - 1 && dt.getDate() === da) {
        return { ok: true, empty: false, formatted: mo + '/' + da + '/' + yr, date: dt };
      }
      return { ok: false, empty: false, formatted: '', date: null };
    }
    return { ok: false, empty: false, formatted: '', date: null };
  }

  function normJobClassification(raw) {
    const s = String(raw ?? '').trim();
    if (!s) return { value: '', ok: false, exact: false };
    const exact = JOB_CLASSIFICATIONS.find(c => c === s);
    if (exact) return { value: exact, ok: true, exact: true };
    const l = s.toLowerCase().replace(/\s+/g, ' ');
    const ci = JOB_CLASSIFICATIONS.find(c => c.toLowerCase() === l);
    if (ci) return { value: ci, ok: true, exact: false };
    if (/exec|senior.*level.*official|chief|1\.1/.test(l)) return { value: JOB_CLASSIFICATIONS[0], ok: true, exact: false };
    if (/first|mid.*level|official.*manager|1\.2|^manager/.test(l)) return { value: JOB_CLASSIFICATIONS[1], ok: true, exact: false };
    if (/^professional/.test(l)) return { value: JOB_CLASSIFICATIONS[2], ok: true, exact: false };
    if (/^technician/.test(l)) return { value: JOB_CLASSIFICATIONS[3], ok: true, exact: false };
    if (/^sales/.test(l)) return { value: JOB_CLASSIFICATIONS[4], ok: true, exact: false };
    if (/admin|clerical|office/.test(l)) return { value: JOB_CLASSIFICATIONS[5], ok: true, exact: false };
    if (/craft/.test(l)) return { value: JOB_CLASSIFICATIONS[6], ok: true, exact: false };
    if (/operative/.test(l)) return { value: JOB_CLASSIFICATIONS[7], ok: true, exact: false };
    if (/laborer|helper/.test(l)) return { value: JOB_CLASSIFICATIONS[8], ok: true, exact: false };
    if (/service/.test(l)) return { value: JOB_CLASSIFICATIONS[9], ok: true, exact: false };
    return { value: '', ok: false, exact: false };
  }

  // Heuristic suggestion for JobTitle -> one of the 10 IDOL JobClassifications
  function suggestJobClassification(title) {
    const t = String(title || '').toLowerCase();
    if (!t) return '';
    if (/\b(ceo|cfo|coo|cto|cio|cmo|vp|vice president|chief|president|evp|svp|executive director)\b/.test(t)) return JOB_CLASSIFICATIONS[0];
    if (/\b(director|manager|supervisor|superintendent|lead|foreman|controller|head of)\b/.test(t)) return JOB_CLASSIFICATIONS[1];
    if (/\b(engineer|developer|software|architect|accountant|attorney|lawyer|counsel|analyst|scientist|nurse|rn|pharmacist|hr |human resources|recruiter|designer|marketing|consultant|specialist|planner|auditor)\b/.test(t)) return JOB_CLASSIFICATIONS[2];
    if (/\b(technician|tech|paralegal|drafter|inspector|qa |quality|lab |sonographer|phlebotomist|paramedic|help desk|it support)\b/.test(t)) return JOB_CLASSIFICATIONS[3];
    if (/\b(sales|account executive|bdr|sdr|cashier|merchandiser|retail associate|broker|realtor|business development)\b/.test(t)) return JOB_CLASSIFICATIONS[4];
    if (/\b(admin|administrative|clerk|receptionist|coordinator|assistant|bookkeeper|payroll|billing|customer service|data entry|scheduler|office|dispatcher)\b/.test(t)) return JOB_CLASSIFICATIONS[5];
    if (/\b(electrician|plumber|mechanic|machinist|carpenter|welder|millwright|hvac|maintenance|toolmaker|roofer|mason|painter|pipefitter)\b/.test(t)) return JOB_CLASSIFICATIONS[6];
    if (/\b(operator|driver|truck|forklift|assembler|fabricator|packer|press|cnc|delivery|courier|warehouse operator|machine)\b/.test(t)) return JOB_CLASSIFICATIONS[7];
    if (/\b(laborer|helper|warehouse|handler|loader|unloader|groundskeeper|stocker|picker|general worker|material)\b/.test(t)) return JOB_CLASSIFICATIONS[8];
    if (/\b(janitor|custodian|cleaner|housekeeper|security|guard|cook|chef|server|bartender|barista|dishwasher|dietary|aide|caregiver|food|hospitality|waiter|busser)\b/.test(t)) return JOB_CLASSIFICATIONS[9];
    return JOB_CLASSIFICATIONS[2]; // default fallback to Professional, user must confirm
  }

  // Compute prorated salaried hours for a given reporting year
  function estimateSalariedHours(hireDateObj, termDateObj, reportingYear, fullYearHours) {
    const yr = Number(reportingYear) || 2026;
    const base = Number(fullYearHours) || 2080;
    const yrStart = new Date(yr, 0, 1);
    const yrEnd = new Date(yr, 11, 31);
    const start = hireDateObj && hireDateObj > yrStart ? hireDateObj : yrStart;
    const end = termDateObj && termDateObj < yrEnd ? termDateObj : yrEnd;
    if (end < start) return 0;
    const daysInYear = Math.round((yrEnd - yrStart) / 86400000) + 1;
    const activeDays = Math.round((end - start) / 86400000) + 1;
    if (activeDays >= daysInYear) return Math.round(base);
    return Math.max(1, Math.round((base * activeDays) / daysInYear));
  }

  // ---------- Builder: prepare & validate payroll rows ----------
  function prepareIllinoisRows(rawRows, colMap, opts) {
    opts = opts || {};
    const reportingYear = Number(opts.reportingYear) || 2026;
    const salariedRateMode = opts.salariedRateMode === 'blank' ? 'blank' : 'zero'; // default '0' per Oct 2026 template/slides
    const fillSalariedHours = opts.fillSalariedHours !== false;
    const fullYearHours = Number(opts.fullYearHours) || 2080;
    const titleClassOverrides = opts.titleClassOverrides || {};
    const demographicOverrides = opts.demographicOverrides || {}; // keyed by rowIndex (1-based)

    const prepared = [];
    const blockers = [];
    const warnings = [];
    const demographicsToResolve = [];
    let scrubbedSpacesCount = 0;
    let paddedSsnCount = 0;
    let roundedWagesCount = 0;
    let roundedHoursCount = 0;
    let estimatedSalariedHoursCount = 0;
    let normalizedCountyCount = 0;

    // First pass: inspect titles & classifications
    const titleToClassCounts = new Map();

    rawRows.forEach((raw, idx) => {
      const rowNum = idx + 1;
      const getRaw = (key) => {
        const col = colMap[key];
        return col ? (raw[col] ?? '') : '';
      };

      const checkTrim = (val) => {
        const s = String(val ?? '');
        const t = s.trim();
        if (s !== t) scrubbedSpacesCount++;
        return t;
      };

      const firstName = checkTrim(getRaw('FirstName'));
      const lastName = checkTrim(getRaw('LastName'));
      const ssnRaw = checkTrim(getRaw('SSN'));
      const genderRaw = checkTrim(getRaw('Gender'));
      const raceRaw = checkTrim(getRaw('Race'));
      const ethRaw = checkTrim(getRaw('Ethnicity'));
      const wagesRaw = checkTrim(getRaw('Wages'));
      const hoursRaw = checkTrim(getRaw('HoursWorked'));
      const hireRaw = checkTrim(getRaw('HireDate'));
      const termRaw = checkTrim(getRaw('TerminationDate'));
      const jobClassRaw = checkTrim(getRaw('JobClassification'));
      const jobTitle = checkTrim(getRaw('JobTitle'));
      const countyRaw = checkTrim(getRaw('County'));
      const paidRaw = checkTrim(getRaw('PaidHS'));
      const rateRaw = checkTrim(getRaw('BaseHourlyRate'));
      const cbaRaw = checkTrim(getRaw('CBAYN'));

      // Apply any explicit manual demographic resolutions for this row
      const demoFix = demographicOverrides[rowNum] || {};

      const ssn = normSSN(ssnRaw);
      if (ssn.padded) paddedSsnCount++;
      if (!ssn.ok) blockers.push({ row: rowNum, col: 'SSN', msg: 'Missing or invalid SSN last 4 digits (' + (ssnRaw || 'blank') + ').' });

      if (!firstName) blockers.push({ row: rowNum, col: 'FirstName', msg: 'FirstName is required.' });
      if (!lastName) blockers.push({ row: rowNum, col: 'LastName', msg: 'LastName is required.' });

      const gender = normGender(demoFix.Gender !== undefined ? demoFix.Gender : genderRaw);
      const race = normRace(demoFix.Race !== undefined ? demoFix.Race : raceRaw);
      const eth = normEthnicity(demoFix.Ethnicity !== undefined ? demoFix.Ethnicity : ethRaw);

      if (!gender.ok || !race.ok || !eth.ok) {
        const missingFields = [];
        if (!gender.ok) {
          missingFields.push({ field: 'Gender', reason: gender.reason, original: gender.original || genderRaw });
          blockers.push({
            row: rowNum, col: 'Gender', jan2027: true,
            msg: gender.reason === 'prefers_not'
              ? 'Jan 1, 2027 blocker: IDOL rejects "' + genderRaw + '" for Gender. Must be Female, Male, or Non-Binary.'
              : 'Gender is blank or unrecognized ("' + (genderRaw || 'blank') + '").'
          });
        }
        if (!race.ok) {
          missingFields.push({ field: 'Race', reason: race.reason, original: race.original || raceRaw });
          blockers.push({
            row: rowNum, col: 'Race', jan2027: true,
            msg: race.reason === 'prefers_not'
              ? 'Jan 1, 2027 blocker: IDOL rejects "' + raceRaw + '" for Race. Must match one of the 9 IDOL options.'
              : 'Race is blank or unrecognized ("' + (raceRaw || 'blank') + '").'
          });
        }
        if (!eth.ok) {
          missingFields.push({ field: 'Ethnicity', reason: eth.reason, original: eth.original || ethRaw });
          blockers.push({
            row: rowNum, col: 'Ethnicity', jan2027: true,
            msg: eth.reason === 'prefers_not'
              ? 'Jan 1, 2027 blocker: IDOL rejects "' + ethRaw + '" for Ethnicity. Must be Hispanic or Latino or Not Hispanic or Latino.'
              : 'Ethnicity is blank or unrecognized ("' + (ethRaw || 'blank') + '").'
          });
        }
        demographicsToResolve.push({
          row: rowNum,
          name: (firstName + ' ' + lastName).trim() || ('Row ' + rowNum),
          ssn: ssn.value || ssnRaw,
          jobTitle,
          fields: missingFields
        });
      }

      // Wages
      const wagesNum = parseNumber(wagesRaw);
      let wagesOut = '';
      if (isNaN(wagesNum) || wagesNum < 0) {
        blockers.push({ row: rowNum, col: 'Wages', msg: 'W-2 Box 5 Wages must be a non-negative number.' });
      } else {
        const rounded = roundToNearest100(wagesNum);
        if (rounded !== wagesNum || /[$,.]/.test(wagesRaw)) roundedWagesCount++;
        wagesOut = String(rounded);
      }

      // Dates
      const hire = parseDate(hireRaw);
      if (hire.empty || !hire.ok) blockers.push({ row: rowNum, col: 'HireDate', msg: 'HireDate is required and must be a valid date (M/D/YYYY).' });
      const term = parseDate(termRaw);
      if (!term.ok) blockers.push({ row: rowNum, col: 'TerminationDate', msg: 'TerminationDate is not a valid date ("' + termRaw + '").' });
      if (hire.ok && !hire.empty && term.ok && !term.empty && term.date < hire.date) {
        blockers.push({ row: rowNum, col: 'TerminationDate', msg: 'TerminationDate (' + term.formatted + ') is before HireDate (' + hire.formatted + ').' });
      }

      // PaidHS
      const paid = normPaidHS(paidRaw);
      if (!paid.ok) blockers.push({ row: rowNum, col: 'PaidHS', msg: 'PaidHS must be H (Hourly) or S (Salary). Found "' + (paidRaw || 'blank') + '".' });

      // HoursWorked
      let hoursNum = parseNumber(hoursRaw);
      let hoursOut = '';
      let hoursEstimated = false;
      if ((isNaN(hoursNum) || hoursNum <= 0) && paid.value === 'S' && fillSalariedHours) {
        hoursNum = estimateSalariedHours(hire.date, term.date, reportingYear, fullYearHours);
        hoursOut = String(hoursNum);
        hoursEstimated = true;
        estimatedSalariedHoursCount++;
      } else if (isNaN(hoursNum) || hoursNum < 0) {
        blockers.push({ row: rowNum, col: 'HoursWorked', msg: 'HoursWorked is required and must be a non-negative number.' });
      } else {
        const roundedH = Math.round(hoursNum);
        if (roundedH !== hoursNum || /[,.]/.test(hoursRaw)) roundedHoursCount++;
        hoursOut = String(roundedH);
      }

      // BaseHourlyRate
      let rateOut = '';
      if (paid.value === 'H') {
        const rNum = parseNumber(rateRaw);
        if (isNaN(rNum) || rNum <= 0) {
          blockers.push({ row: rowNum, col: 'BaseHourlyRate', msg: 'Hourly employees (H) require a positive BaseHourlyRate (e.g. 22.50).' });
        } else {
          rateOut = rNum.toFixed(2);
        }
      } else if (paid.value === 'S') {
        rateOut = salariedRateMode === 'blank' ? '' : '0';
      }

      // County
      const county = normCounty(countyRaw);
      if (county.ok && county.changed) normalizedCountyCount++;
      if (!county.ok) {
        if (county.reason === 'blank') blockers.push({ row: rowNum, col: 'County', msg: 'Illinois County is required.' });
        else warnings.push({ row: rowNum, col: 'County', msg: '"' + countyRaw + '" is not in the 102 Illinois Census counties list. Check spelling.' });
      }

      // CBA
      const cba = normCBA(cbaRaw);
      if (!cba.ok) blockers.push({ row: rowNum, col: 'CBAYN', msg: 'CBAYN must be Y or N. Found "' + (cbaRaw || 'blank') + '".' });

      // JobTitle & JobClassification
      if (!jobTitle) blockers.push({ row: rowNum, col: 'JobTitle', msg: 'JobTitle is required.' });
      const jcParsed = normJobClassification(jobClassRaw);
      let jobClass = '';
      let jcSuggested = false;
      if (titleClassOverrides[jobTitle]) {
        jobClass = titleClassOverrides[jobTitle];
      } else if (jcParsed.ok) {
        jobClass = jcParsed.value;
      } else if (jobTitle) {
        jobClass = suggestJobClassification(jobTitle);
        jcSuggested = true;
      }

      if (jobTitle && jobClass) {
        if (!titleToClassCounts.has(jobTitle)) titleToClassCounts.set(jobTitle, new Map());
        const m = titleToClassCounts.get(jobTitle);
        m.set(jobClass, (m.get(jobClass) || 0) + 1);
      }

      prepared.push({
        _rowNum: rowNum,
        _hoursEstimated: hoursEstimated,
        _jcSuggested: jcSuggested,
        _wagesNum: isNaN(wagesNum) ? 0 : roundToNearest100(wagesNum),
        FirstName: firstName,
        LastName: lastName,
        SSN: ssn.value,
        Gender: gender.value,
        Race: race.value,
        Ethnicity: eth.value,
        Wages: wagesOut,
        HoursWorked: hoursOut,
        HireDate: hire.formatted,
        TerminationDate: term.formatted,
        JobClassification: jobClass,
        JobTitle: jobTitle,
        County: county.value,
        PaidHS: paid.value,
        BaseHourlyRate: rateOut,
        CBAYN: cba.value
      });
    });

    // Check one-title-one-classification consistency across all rows
    const titleSummary = [];
    const titleConflicts = [];
    for (const [title, classMap] of titleToClassCounts.entries()) {
      const classes = Array.from(classMap.entries()).sort((a, b) => b[1] - a[1]);
      const total = classes.reduce((s, x) => s + x[1], 0);
      const conflict = classes.length > 1;
      if (conflict) {
        titleConflicts.push({ title, classes });
        blockers.push({
          row: 'Multiple',
          col: 'JobClassification',
          msg: 'JobTitle "' + title + '" appears in ' + classes.length + ' classifications (' + classes.map(c => c[0]).join(' vs. ') + '). IDOL requires one classification per unique JobTitle.'
        });
      }
      titleSummary.push({
        title,
        count: total,
        classification: classes[0][0],
        conflict,
        classes
      });
    }
    titleSummary.sort((a, b) => (b.conflict ? 1 : 0) - (a.conflict ? 1 : 0) || b.count - a.count || a.title.localeCompare(b.title));

    // Check multi-row employees (promotion / transfer / rehire support)
    const empGroups = new Map();
    for (const r of prepared) {
      const key = (r.FirstName + '|' + r.LastName + '|' + r.SSN).toLowerCase();
      if (!r.FirstName && !r.LastName) continue;
      if (!empGroups.has(key)) empGroups.set(key, []);
      empGroups.get(key).push(r);
    }
    const multiRowEmployees = [];
    for (const [, rows] of empGroups.entries()) {
      if (rows.length > 1) {
        const missingTermCount = rows.filter(r => !r.TerminationDate).length;
        multiRowEmployees.push({
          name: rows[0].FirstName + ' ' + rows[0].LastName,
          ssn: rows[0].SSN,
          rowCount: rows.length,
          titles: rows.map(r => r.JobTitle),
          openPositions: missingTermCount
        });
        if (missingTermCount > 1) {
          warnings.push({
            row: rows.map(r => r._rowNum).join(', '),
            col: 'TerminationDate',
            msg: rows[0].FirstName + ' ' + rows[0].LastName + ' has ' + rows.length + ' rows and ' + missingTermCount + ' without a TerminationDate. For promotions/transfers, set TerminationDate on the prior position (or upload an explanation note if holding two concurrent roles).'
          });
        }
      }
    }

    return {
      rows: prepared,
      blockers,
      warnings,
      demographicsToResolve,
      titleSummary,
      titleConflicts,
      multiRowEmployees,
      stats: {
        totalRows: prepared.length,
        uniqueEmployees: empGroups.size,
        multiRowCount: multiRowEmployees.length,
        scrubbedSpacesCount,
        paddedSsnCount,
        roundedWagesCount,
        roundedHoursCount,
        estimatedSalariedHoursCount,
        normalizedCountyCount,
        jan2027Blockers: blockers.filter(b => b.jan2027).length
      }
    };
  }

  // ---------- Pay-gap summary by JobClassification (supports Compliance Statement Item 2) ----------
  function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }
  function median(arr) {
    if (!arr.length) return 0;
    const s = arr.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function computeCategoryGaps(preparedRows) {
    const byCat = new Map();
    for (const c of JOB_CLASSIFICATIONS) byCat.set(c, []);
    for (const r of preparedRows) {
      if (!r.JobClassification || !byCat.has(r.JobClassification)) continue;
      const w = Number(r.Wages);
      if (!Number.isFinite(w)) continue;
      byCat.get(r.JobClassification).push(r);
    }
    const out = [];
    for (const [cat, rows] of byCat.entries()) {
      if (!rows.length) continue;
      const maleW = rows.filter(r => r.Gender === 'Male').map(r => Number(r.Wages));
      const femaleW = rows.filter(r => r.Gender === 'Female').map(r => Number(r.Wages));
      const whiteNonHispW = rows.filter(r => r.Race === 'White alone' && r.Ethnicity === 'Not Hispanic or Latino').map(r => Number(r.Wages));
      const minorityW = rows.filter(r => r.Race && r.Ethnicity && !(r.Race === 'White alone' && r.Ethnicity === 'Not Hispanic or Latino')).map(r => Number(r.Wages));

      const mMean = mean(maleW), fMean = mean(femaleW);
      const genderGapPct = (maleW.length && femaleW.length && mMean > 0) ? Math.round(((mMean - fMean) / mMean) * 1000) / 10 : null;

      const wMean = mean(whiteNonHispW), minMean = mean(minorityW);
      const minorityGapPct = (whiteNonHispW.length && minorityW.length && wMean > 0) ? Math.round(((wMean - minMean) / wMean) * 1000) / 10 : null;

      out.push({
        classification: cat,
        count: rows.length,
        maleCount: maleW.length,
        femaleCount: femaleW.length,
        maleMean: Math.round(mMean),
        femaleMean: Math.round(fMean),
        genderGapPct,
        whiteNonHispCount: whiteNonHispW.length,
        minorityCount: minorityW.length,
        whiteNonHispMean: Math.round(wMean),
        minorityMean: Math.round(minMean),
        minorityGapPct,
        flagReview: (genderGapPct !== null && genderGapPct >= 5) || (minorityGapPct !== null && minorityGapPct >= 5)
      });
    }
    return out;
  }

  // ---------- Export exact 16-column IDOL CSV ----------
  function exportIdolCSV(preparedRows) {
    const cleanRows = preparedRows.map(r => {
      const obj = {};
      for (const h of IDOL_HEADERS) obj[h] = r[h] ?? '';
      return obj;
    });
    return toCSV(IDOL_HEADERS, cleanRows);
  }

  // ---------- Pre-Flight Checker (strictly validates an existing IDOL CSV/XLSX before upload) ----------
  function preflightCheck(headers, rawRows) {
    const errors = [];
    const warnings = [];
    const summaryCounts = {
      headerIssues: 0,
      templateNoteRows: 0,
      straySpaces: 0,
      ssnIssues: 0,
      jan2027DemoBlockers: 0,
      demographicMismatch: 0,
      wageIssues: 0,
      hourIssues: 0,
      dateIssues: 0,
      countyIssues: 0,
      jobClassIssues: 0,
      titleClassConflicts: 0,
      paidRateCbaIssues: 0
    };

    // 1. Header check
    const trimmedHeaders = headers.map(h => String(h ?? '').trim());
    const exactHeaderMatch = headers.length === IDOL_HEADERS.length && headers.every((h, i) => h === IDOL_HEADERS[i]);
    if (!exactHeaderMatch) {
      summaryCounts.headerIssues++;
      const missing = IDOL_HEADERS.filter(h => !trimmedHeaders.includes(h));
      const extra = trimmedHeaders.filter(h => h && !IDOL_HEADERS.includes(h));
      const spaceInHeader = headers.some(h => h !== h.trim());
      let msg = 'Header row does not match the exact 16-column Oct 6, 2026 IDOL template.';
      if (missing.length) msg += ' Missing: ' + missing.join(', ') + '.';
      if (extra.length) msg += ' Unexpected: ' + extra.join(', ') + '.';
      if (!missing.length && !extra.length && !spaceInHeader) msg += ' Columns are out of order.';
      if (spaceInHeader) msg += ' Header contains stray leading/trailing spaces.';
      errors.push({ row: 1, col: 'Header', val: headers.join(','), category: 'Header', msg, fix: 'Use exact 16 headers in order: ' + IDOL_HEADERS.join(',') });
    }

    // Map column index by trimmed header name so we can still inspect rows even if headers are slightly off
    const colIdx = {};
    trimmedHeaders.forEach((h, i) => { if (!(h in colIdx)) colIdx[h] = i; });
    const getCell = (rawRow, name) => (name in colIdx) ? String(rawRow[colIdx[name]] ?? '') : '';

    const titleClassMap = new Map();
    let inspectedDataRows = 0;

    rawRows.forEach((rawRow, i) => {
      const excelRow = i + 2; // 1-indexed including header row
      const joined = rawRow.map(c => String(c ?? '').trim()).join(' ');
      // Detect leftover IDOL template note/option rows
      if (/^Note:|Last 4 Digits Only|Round to nearest hundred dollars|delete all notes\/options/i.test(joined) ||
          (!getCell(rawRow, 'FirstName').trim() && !getCell(rawRow, 'LastName').trim() && (getCell(rawRow, 'Race').trim() || getCell(rawRow, 'JobClassification').trim()))) {
        summaryCounts.templateNoteRows++;
        errors.push({
          row: excelRow, col: 'Row', val: joined.slice(0, 60), category: 'Template Note Row',
          msg: 'Leftover IDOL template option or note row found.',
          fix: 'Delete all instruction/option rows from the IDOL template before uploading.'
        });
        return;
      }

      inspectedDataRows++;

      // Check stray leading/trailing spaces in ANY mapped cell
      for (const h of IDOL_HEADERS) {
        if (!(h in colIdx)) continue;
        const v = getCell(rawRow, h);
        if (v !== '' && v !== v.trim()) {
          summaryCounts.straySpaces++;
          errors.push({
            row: excelRow, col: h, val: JSON.stringify(v), category: 'Stray Spaces',
            msg: 'Leading or trailing space detected in ' + h + ' (' + JSON.stringify(v) + '). IDOL rejects stray spaces.',
            fix: 'Remove leading/trailing spaces (TRIM) so value is "' + v.trim() + '".'
          });
        }
      }

      // FirstName / LastName
      const fn = getCell(rawRow, 'FirstName').trim();
      const ln = getCell(rawRow, 'LastName').trim();
      if (!fn) errors.push({ row: excelRow, col: 'FirstName', val: '', category: 'Required Field', msg: 'FirstName is blank.', fix: 'Enter employee first name.' });
      if (!ln) errors.push({ row: excelRow, col: 'LastName', val: '', category: 'Required Field', msg: 'LastName is blank.', fix: 'Enter employee last name.' });

      // SSN
      const ssn = getCell(rawRow, 'SSN').trim();
      if (!ssn) {
        summaryCounts.ssnIssues++;
        errors.push({ row: excelRow, col: 'SSN', val: '', category: 'SSN Format', msg: 'SSN (last 4 digits) is blank.', fix: 'Enter the last 4 digits of the employee SSN.' });
      } else if (/^\d{1,3}$/.test(ssn)) {
        summaryCounts.ssnIssues++;
        errors.push({
          row: excelRow, col: 'SSN', val: ssn, category: 'SSN Leading Zero',
          msg: 'SSN "' + ssn + '" has only ' + ssn.length + ' digit(s) — Excel likely stripped leading zero(s).',
          fix: 'Format as text and pad to 4 digits: "' + ssn.padStart(4, '0') + '".'
        });
      } else if (!/^\d{4}$/.test(ssn)) {
        summaryCounts.ssnIssues++;
        errors.push({ row: excelRow, col: 'SSN', val: ssn, category: 'SSN Format', msg: 'SSN must be exactly 4 digits (last 4 only).', fix: 'Use last 4 numeric digits only, no dashes.' });
      }

      // Gender
      const gender = getCell(rawRow, 'Gender').trim();
      if (!gender) {
        summaryCounts.jan2027DemoBlockers++;
        errors.push({ row: excelRow, col: 'Gender', val: '', category: 'Jan 2027 Demographics', msg: 'Gender is blank (hard rejection starting Jan 1, 2027).', fix: 'Resolve via employment records or observer ID: Female, Male, or Non-Binary.' });
      } else if (isPrefersNot(gender)) {
        summaryCounts.jan2027DemoBlockers++;
        errors.push({ row: excelRow, col: 'Gender', val: gender, category: 'Jan 2027 Demographics', msg: 'IDOL rejects "' + gender + '" starting Jan 1, 2027.', fix: 'Replace with Female, Male, or Non-Binary per IDOL FAQ 21/22.' });
      } else if (!GENDERS.includes(gender)) {
        summaryCounts.demographicMismatch++;
        const sug = normGender(gender);
        errors.push({ row: excelRow, col: 'Gender', val: gender, category: 'Exact Value', msg: 'Gender "' + gender + '" does not match IDOL exact options.', fix: sug.ok ? 'Change to exact string "' + sug.value + '".' : 'Use Female, Male, or Non-Binary.' });
      }

      // Race
      const race = getCell(rawRow, 'Race').trim();
      if (!race) {
        summaryCounts.jan2027DemoBlockers++;
        errors.push({ row: excelRow, col: 'Race', val: '', category: 'Jan 2027 Demographics', msg: 'Race is blank (hard rejection starting Jan 1, 2027).', fix: 'Resolve via employment records or observer ID using one of the 9 exact IDOL Race values.' });
      } else if (isPrefersNot(race)) {
        summaryCounts.jan2027DemoBlockers++;
        errors.push({ row: excelRow, col: 'Race', val: race, category: 'Jan 2027 Demographics', msg: 'IDOL rejects "' + race + '" starting Jan 1, 2027.', fix: 'Replace with one of the 9 exact IDOL Race values per FAQ 21/22.' });
      } else if (!RACES.includes(race)) {
        summaryCounts.demographicMismatch++;
        const sug = normRace(race);
        errors.push({ row: excelRow, col: 'Race', val: race, category: 'Exact Value', msg: 'Race "' + race + '" does not match IDOL exact spelling/capitalization.', fix: sug.ok ? 'Change to exact string "' + sug.value + '".' : 'Must match one of the 9 IDOL Race options exactly.' });
      }

      // Ethnicity
      const eth = getCell(rawRow, 'Ethnicity').trim();
      if (!eth) {
        summaryCounts.jan2027DemoBlockers++;
        errors.push({ row: excelRow, col: 'Ethnicity', val: '', category: 'Jan 2027 Demographics', msg: 'Ethnicity is blank (hard rejection starting Jan 1, 2027).', fix: 'Use "Hispanic or Latino" or "Not Hispanic or Latino".' });
      } else if (isPrefersNot(eth)) {
        summaryCounts.jan2027DemoBlockers++;
        errors.push({ row: excelRow, col: 'Ethnicity', val: eth, category: 'Jan 2027 Demographics', msg: 'IDOL rejects "' + eth + '" for Ethnicity starting Jan 1, 2027.', fix: 'Use "Hispanic or Latino" or "Not Hispanic or Latino".' });
      } else if (!ETHNICITIES.includes(eth)) {
        summaryCounts.demographicMismatch++;
        const sug = normEthnicity(eth);
        errors.push({ row: excelRow, col: 'Ethnicity', val: eth, category: 'Exact Value', msg: 'Ethnicity "' + eth + '" does not match exact IDOL options.', fix: sug.ok ? 'Change to "' + sug.value + '".' : 'Use "Hispanic or Latino" or "Not Hispanic or Latino".' });
      }

      // Wages
      const wages = getCell(rawRow, 'Wages').trim();
      if (!wages) {
        summaryCounts.wageIssues++;
        errors.push({ row: excelRow, col: 'Wages', val: '', category: 'Wages Rounding', msg: 'Wages is blank.', fix: 'Enter W-2 Box 5 wages rounded to nearest $100.' });
      } else if (!/^\d+$/.test(wages)) {
        summaryCounts.wageIssues++;
        const n = parseNumber(wages);
        errors.push({ row: excelRow, col: 'Wages', val: wages, category: 'Wages Rounding', msg: 'Wages "' + wages + '" contains $, commas, decimals, or non-numeric characters.', fix: !isNaN(n) ? 'Change to whole number rounded to nearest $100: "' + roundToNearest100(n) + '".' : 'Enter digits only, rounded to nearest $100.' });
      } else if (Number(wages) % 100 !== 0) {
        summaryCounts.wageIssues++;
        errors.push({ row: excelRow, col: 'Wages', val: wages, category: 'Wages Rounding', msg: 'Wages "' + wages + '" is not rounded to the nearest $100.', fix: 'Round to nearest $100: "' + roundToNearest100(Number(wages)) + '".' });
      }

      // HoursWorked
      const hours = getCell(rawRow, 'HoursWorked').trim();
      if (!hours || !/^\d+$/.test(hours)) {
        summaryCounts.hourIssues++;
        const n = parseNumber(hours);
        errors.push({ row: excelRow, col: 'HoursWorked', val: hours, category: 'Hours Format', msg: 'HoursWorked "' + (hours || 'blank') + '" must be a whole number (no decimals or commas).', fix: !isNaN(n) ? 'Round to nearest whole hour: "' + Math.round(n) + '".' : 'Enter whole paid hours including PTO.' });
      }

      // Dates
      const hireStr = getCell(rawRow, 'HireDate').trim();
      const termStr = getCell(rawRow, 'TerminationDate').trim();
      const hire = parseDate(hireStr);
      const term = parseDate(termStr);
      if (hire.empty || !hire.ok) {
        summaryCounts.dateIssues++;
        errors.push({ row: excelRow, col: 'HireDate', val: hireStr, category: 'Date Format', msg: 'HireDate "' + (hireStr || 'blank') + '" is missing or invalid.', fix: 'Format as M/D/YYYY (e.g. 12/1/2020).' });
      }
      if (!term.ok) {
        summaryCounts.dateIssues++;
        errors.push({ row: excelRow, col: 'TerminationDate', val: termStr, category: 'Date Format', msg: 'TerminationDate "' + termStr + '" is not a valid date.', fix: 'Format as M/D/YYYY or leave blank if still in position.' });
      } else if (hire.ok && !hire.empty && !term.empty && term.date < hire.date) {
        summaryCounts.dateIssues++;
        errors.push({ row: excelRow, col: 'TerminationDate', val: termStr, category: 'Date Format', msg: 'TerminationDate is earlier than HireDate.', fix: 'Verify position start and end dates.' });
      }

      // JobClassification & JobTitle
      const jc = getCell(rawRow, 'JobClassification').trim();
      const jt = getCell(rawRow, 'JobTitle').trim();
      if (!jt) errors.push({ row: excelRow, col: 'JobTitle', val: '', category: 'Required Field', msg: 'JobTitle is blank.', fix: 'Enter the employee payroll job title.' });
      if (!jc) {
        summaryCounts.jobClassIssues++;
        errors.push({ row: excelRow, col: 'JobClassification', val: '', category: 'Job Classification', msg: 'JobClassification is blank.', fix: 'Enter one of the 10 exact IDOL Job Classifications.' });
      } else if (!JOB_CLASSIFICATIONS.includes(jc)) {
        summaryCounts.jobClassIssues++;
        const sug = normJobClassification(jc);
        errors.push({ row: excelRow, col: 'JobClassification', val: jc, category: 'Job Classification', msg: 'JobClassification "' + jc + '" does not match the Oct 6, 2026 IDOL template wording.', fix: sug.ok ? 'Change to exact string "' + sug.value + '".' : 'Must match one of the 10 IDOL Job Classifications exactly.' });
      }
      if (jt && jc) {
        if (!titleClassMap.has(jt)) titleClassMap.set(jt, new Set());
        titleClassMap.get(jt).add(jc);
      }

      // County
      const countyStr = getCell(rawRow, 'County').trim();
      if (!countyStr) {
        summaryCounts.countyIssues++;
        errors.push({ row: excelRow, col: 'County', val: '', category: 'County', msg: 'County is blank.', fix: 'Enter the Illinois county where the employee works or reports to management.' });
      } else if (!IL_COUNTIES.includes(countyStr)) {
        const sug = normCounty(countyStr);
        summaryCounts.countyIssues++;
        if (sug.ok) {
          warnings.push({ row: excelRow, col: 'County', val: countyStr, category: 'County Spelling', msg: 'County "' + countyStr + '" differs from Census standard spelling.', fix: 'Standardize to "' + sug.value + '".' });
        } else {
          errors.push({ row: excelRow, col: 'County', val: countyStr, category: 'County', msg: 'County "' + countyStr + '" is not one of the 102 Illinois counties.', fix: 'Enter a valid Illinois county name (without "County").' });
        }
      }

      // PaidHS
      const hs = getCell(rawRow, 'PaidHS').trim();
      if (!PAID_HS.includes(hs)) {
        summaryCounts.paidRateCbaIssues++;
        errors.push({ row: excelRow, col: 'PaidHS', val: hs, category: 'PaidHS / Rate / CBA', msg: 'PaidHS "' + (hs || 'blank') + '" must be H or S only.', fix: 'Use H for Hourly or S for Salaried.' });
      }

      // BaseHourlyRate
      const rate = getCell(rawRow, 'BaseHourlyRate').trim();
      if (hs === 'H') {
        if (!/^\d+(\.\d{1,2})?$/.test(rate) || Number(rate) <= 0) {
          summaryCounts.paidRateCbaIssues++;
          errors.push({ row: excelRow, col: 'BaseHourlyRate', val: rate, category: 'PaidHS / Rate / CBA', msg: 'Hourly employee (H) needs BaseHourlyRate in 0.00 format without $ sign.', fix: 'Enter base hourly rate like 24.50 (no $ sign).' });
        }
      } else if (hs === 'S') {
        if (rate !== '' && rate !== '0' && rate !== '0.00') {
          summaryCounts.paidRateCbaIssues++;
          warnings.push({ row: excelRow, col: 'BaseHourlyRate', val: rate, category: 'PaidHS / Rate / CBA', msg: 'Salaried employee (S) has BaseHourlyRate "' + rate + '". IDOL template specifies 0 (or blank per FAQ 12).', fix: 'Change BaseHourlyRate to 0 (recommended per Oct 2026 template) or leave blank.' });
        }
      }

      // CBAYN
      const cba = getCell(rawRow, 'CBAYN').trim();
      if (!CBA_YN.includes(cba)) {
        summaryCounts.paidRateCbaIssues++;
        errors.push({ row: excelRow, col: 'CBAYN', val: cba, category: 'PaidHS / Rate / CBA', msg: 'CBAYN "' + (cba || 'blank') + '" must be Y or N only.', fix: 'Use Y if covered by a collective bargaining agreement, otherwise N.' });
      }
    });

    // One-title-one-classification check across file
    for (const [title, set] of titleClassMap.entries()) {
      if (set.size > 1) {
        summaryCounts.titleClassConflicts++;
        errors.push({
          row: 'Multiple', col: 'JobClassification', val: title, category: 'Title Consistency',
          msg: 'JobTitle "' + title + '" is assigned to ' + set.size + ' different classifications: ' + Array.from(set).join(' vs. ') + '.',
          fix: 'Assign every "' + title + '" row to the same single JobClassification.'
        });
      }
    }

    return {
      verdict: errors.length === 0 ? 'PASS' : 'FIX_BEFORE_UPLOAD',
      inspectedDataRows,
      errorCount: errors.length,
      warningCount: warnings.length,
      summaryCounts,
      errors,
      warnings
    };
  }

  // ---------- 6-Point Compliance Statement Items (FAQ 17) ----------
  const COMPLIANCE_STATEMENT_ITEMS = [
    {
      num: 1,
      title: 'Equal Pay & Civil Rights Law Compliance',
      prompt: 'The business is in compliance with the Illinois Equal Pay Act and other relevant laws, including Title VII of the Civil Rights Act of 1964, the Equal Pay Act of 1963, the Illinois Human Rights Act, and the Equal Wage Act.'
    },
    {
      num: 2,
      title: 'Average Compensation Across All 10 Job Categories',
      prompt: 'Average compensation for female and minority employees is not consistently below the average compensation for male and non-minority employees within each of the 10 IDOL job categories, taking into account mitigating factors (length of service, job requirements, experience, skill, effort, responsibility, working conditions, education, training, location, or merit/seniority systems).'
    },
    {
      num: 3,
      title: 'No Sex-Based Job Restrictions or Retention/Promotion Bias',
      prompt: 'The business does not restrict employees of one sex to certain job classifications and makes retention and promotion decisions without regard to sex.'
    },
    {
      num: 4,
      title: 'Prompt Correction of Wage & Benefit Disparities',
      prompt: 'Wage and benefit disparities are corrected when identified to ensure compliance with the Equal Pay Act.'
    },
    {
      num: 5,
      title: 'Frequency of Wage & Benefit Reviews (Portal Free-Text Answer)',
      prompt: 'Describe how often wages and benefits are evaluated (e.g., annual compensation review every Q1 plus market benchmarking upon promotion or hire). Note: Uploading an employee handbook does not count.',
      freeText: true,
      placeholder: 'Example: We conduct a formal company-wide wage and benefit equity review annually in Q1, plus ad-hoc benchmarking for all new hires, promotions, and market adjustments.'
    },
    {
      num: 6,
      title: 'Approach to Setting Wage & Benefit Levels (Portal Free-Text Answer)',
      prompt: 'Describe the approach used to determine what level of wages and benefits to pay employees (e.g., market survey bands, collective bargaining agreement, step/grade structure). Note: Uploading an employee handbook does not count.',
      freeText: true,
      placeholder: 'Example: Compensation is set using structured pay bands tied to regional Illinois market surveys, role scope, tenure, and documented performance evaluations; benefits follow uniform eligibility tiers.'
    }
  ];

  const api = {
    TEMPLATE_DATE,
    IDOL_HEADERS,
    GENDERS,
    RACES,
    ETHNICITIES,
    JOB_CLASSIFICATIONS,
    PAID_HS,
    CBA_YN,
    IL_COUNTIES,
    FIELDS,
    COMPLIANCE_STATEMENT_ITEMS,
    toCSV,
    parseCSVRaw,
    autoMap,
    isPrefersNot,
    normSSN,
    normGender,
    normRace,
    normEthnicity,
    normCounty,
    normPaidHS,
    normCBA,
    normJobClassification,
    suggestJobClassification,
    roundToNearest100,
    parseDate,
    estimateSalariedHours,
    prepareIllinoisRows,
    computeCategoryGaps,
    exportIdolCSV,
    preflightCheck
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ILEPRC = api;
})(typeof window !== 'undefined' ? window : globalThis);
