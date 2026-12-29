import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';

const K_TOKEN = 'cakra_token', K_URL = 'cakra_api_url';
let baseUrl = (Constants.expoConfig?.extra?.apiUrl || '').replace(/\/+$/, '');
let token = null, onUnauthorized = () => {};

export const setUnauthorizedHandler = fn => { onUnauthorized = fn; };
export const getBaseUrl = () => baseUrl;
export async function loadStored() {
  const [t, u] = await Promise.all([SecureStore.getItemAsync(K_TOKEN), SecureStore.getItemAsync(K_URL)]);
  token = t; if (u) baseUrl = u;
  return { token: t, baseUrl };
}
export async function setBaseUrl(u) { baseUrl = String(u || '').trim().replace(/\/+$/, ''); await SecureStore.setItemAsync(K_URL, baseUrl); }
export async function setToken(t) { token = t; t ? await SecureStore.setItemAsync(K_TOKEN, t) : await SecureStore.deleteItemAsync(K_TOKEN); }

async function call(method, path, body) {
  if (!baseUrl) throw new Error('Alamat server belum diisi.');
  let res;
  try {
    res = await fetch(`${baseUrl}/api/v1${path}`, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch (e) { throw new Error('Tidak dapat terhubung ke server. Periksa sambungan internet dan alamat server.'); }
  let j = null; try { j = await res.json(); } catch (e) { /* bukan JSON */ }
  if (res.status === 401 && token) { onUnauthorized(); throw new Error(j?.error || 'Sesi berakhir.'); }
  if (!res.ok || (j && j.ok === false)) { const err = new Error(j?.error || `Kesalahan server (${res.status})`); err.mustChange = !!j?.mustChange; throw err; }
  return j;
}
export const api = {
  login: (username, password) => call('POST', '/login', { username, password }),
  me: () => call('GET', '/me'),
  changePassword: (current, next) => call('POST', '/password', { current, next }),
  scanAttendance: (tokenStr, geo) => call('POST', '/presensi/scan', { token: tokenStr, ...geo }),
  scanCheckpoint: (tokenStr, geo) => call('POST', '/checkpoint/scan', { token: tokenStr, ...geo }),
  checkpointHistory: () => call('GET', '/checkpoint/riwayat'),
  attendanceHistory: bulan => call('GET', `/presensi/riwayat?bulan=${bulan}`),
  schedule: bulan => call('GET', `/jadwal?bulan=${bulan}`),
  leave: () => call('GET', '/cuti'),
  submitLeave: f => call('POST', '/cuti', f),
  cancelLeave: id => call('POST', `/cuti/${id}/batal`),
  overtime: () => call('GET', '/lembur'),
  submitOvertime: f => call('POST', '/lembur', f),
  slips: () => call('GET', '/slip'),
  slip: id => call('GET', `/slip/${id}`),
};
export async function downloadSlipPdf(id, name) {
  const dest = new File(Paths.cache, name);
  const f = await File.downloadFileAsync(`${baseUrl}/api/v1/slip/${id}/pdf`, dest, { headers: { Authorization: `Bearer ${token}` }, idempotent: true });
  return f.uri;
}
