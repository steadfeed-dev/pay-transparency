/* Client-side license verification. Ed25519 via the Web Crypto API; the key never leaves the browser.
 * Format: SFPD1.<base64url payload>.<base64url signature>  (signature covers the payload segment as ASCII) */
(function () {
  'use strict';
  function b64uToBytes(s) {
    if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new Error('bad base64url');
    s = s.replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    const bin = atob(s); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function verify(key, publicKeyB64u, opts) {
    opts = opts || {};
    const raw = String(key || '').replace(/\s+/g, '');
    if (!raw) return { ok: false, reason: 'empty', message: 'Paste the license key from your receipt email.' };
    const parts = raw.split('.');
    if (parts.length !== 3 || parts[0] !== 'SFPD1') return { ok: false, reason: 'format', message: 'That doesn\u2019t look like a Steadfeed license key. Copy the whole key from your receipt email.' };
    if (!window.crypto || !crypto.subtle) return { ok: false, reason: 'nocrypto', message: 'This browser can\u2019t check license keys. Please use a current Chrome, Edge, Firefox or Safari.' };
    let payload, sig, pub;
    try { payload = JSON.parse(new TextDecoder().decode(b64uToBytes(parts[1]))); sig = b64uToBytes(parts[2]); pub = b64uToBytes(publicKeyB64u); }
    catch (e) { return { ok: false, reason: 'format', message: 'That license key is incomplete or damaged. Copy the whole key from your receipt email.' }; }
    let valid = false;
    try {
      const k = await crypto.subtle.importKey('raw', pub, { name: 'Ed25519' }, false, ['verify']);
      valid = await crypto.subtle.verify({ name: 'Ed25519' }, k, sig, new TextEncoder().encode(parts[1]));
    } catch (e) { return { ok: false, reason: 'unsupported', message: 'This browser can\u2019t check license keys. Please use a current browser.' }; }
    if (!valid) return { ok: false, reason: 'signature', message: 'That license key isn\u2019t valid. Check that you copied it exactly, or email hello@getsteadfeed.com.' };
    if (!payload || payload.v !== 1 || payload.p !== 'pay-data')
      return { ok: false, reason: 'payload', message: 'That license key isn\u2019t for the Pay Data Report Builder.' };
    if (payload.tier === 'il')
      return { ok: false, reason: 'tier', message: 'That is an Illinois EPRC Pass key. It unlocks the Illinois EPRC Report Builder at https://getsteadfeed.com/pay-data/illinois/ and does not include California or EU exports.' };
    if (payload.tier === 'ma')
      return { ok: false, reason: 'tier', message: 'That is a Massachusetts Workforce Data Pass key. It unlocks the Massachusetts Report Builder at https://getsteadfeed.com/pay-data/massachusetts/ and does not include California or EU exports.' };
    if (payload.tier !== 'ca' && payload.tier !== 'bundle' && payload.tier !== 'eu' && payload.tier !== 'suite')
      return { ok: false, reason: 'payload', message: 'That license key isn\u2019t for the Pay Data Report Builder.' };
    if (opts.year && Number(payload.year) !== Number(opts.year))
      return { ok: false, reason: 'year', message: 'That license key is for Reporting Year ' + payload.year + ', not ' + opts.year + '.' };
    return { ok: true, tier: payload.tier, year: Number(payload.year), ref: payload.ref || '', key: raw };
  }
  window.SteadfeedLicense = { verify };
})();
