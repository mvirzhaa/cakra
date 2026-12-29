const crypto = require('crypto');
const QRCode = require('qrcode');
function window(sec, t = Date.now()) { return Math.floor(t / 1000 / sec); }
function sign(secret, siteId, w) { return crypto.createHmac('sha256', secret).update(`${siteId}.${w}`).digest('base64url').slice(0, 16); }
// token: CAKRA.<siteId>.<window>.<sig>
function makeToken(site, sec) { const w = window(sec); return `CAKRA.${site.id}.${w}.${sign(site.qr_secret, site.id, w)}`; }
function parseToken(t) {
  const m = /^CAKRA\.(\d+)\.(\d+)\.([A-Za-z0-9_-]{16})$/.exec(String(t || '').trim());
  return m ? { siteId: Number(m[1]), w: Number(m[2]), sig: m[3] } : null;
}
function verify(site, p, sec) {
  const now = window(sec);
  if (p.w > now + 1 || p.w < now - 2) return false;   // toleransi ~2 jendela
  const a = Buffer.from(sign(site.qr_secret, site.id, p.w)), b = Buffer.from(p.sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const toDataURL = (text, opts = {}) => QRCode.toDataURL(text, { margin: 1, width: 360, errorCorrectionLevel: 'M', ...opts });
module.exports = { makeToken, parseToken, verify, toDataURL };
