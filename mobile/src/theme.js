import { StyleSheet } from 'react-native';
export const C = { primary: '#1f4e79', accent: '#c0392b', bg: '#f3f6f9', card: '#ffffff', text: '#1d2733', muted: '#6b7785', ok: '#2f7d4f', warn: '#b7791f', err: '#b3261e', line: '#dde3ea' };
export const S = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  pad: { padding: 16 },
  card: { backgroundColor: C.card, borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: C.line },
  h1: { fontSize: 20, fontWeight: '700', color: C.text, marginBottom: 8 },
  h2: { fontSize: 16, fontWeight: '700', color: C.text, marginBottom: 6 },
  text: { fontSize: 14, color: C.text },
  muted: { fontSize: 12, color: C.muted },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, backgroundColor: '#fff', marginBottom: 10, color: C.text },
  label: { fontSize: 12, color: C.muted, marginBottom: 4 },
  btn: { backgroundColor: C.primary, borderRadius: 10, paddingVertical: 13, alignItems: 'center', marginTop: 4 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  btn2: { borderWidth: 1, borderColor: C.primary, borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  btn2Text: { color: C.primary, fontWeight: '700' },
  err: { color: C.err, marginBottom: 8, fontSize: 13 },
  ok: { color: C.ok, marginBottom: 8, fontSize: 13 },
});
export const idr = n => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
export const dmy = d => { const s = String(d || '').slice(0, 10); return s ? s.split('-').reverse().join('-') : ''; };
export const hm = d => (d ? new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).replace('.', ':') : '—');
export const ymNow = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 7);
export const STATUS = { pending: 'Menunggu', approved: 'Disetujui', rejected: 'Ditolak', cancelled: 'Dibatalkan' };
