const csrf = document.querySelector('meta[name=csrf]')?.content || document.body.dataset.csrf;
const video = document.getElementById('video'), canvas = document.getElementById('canvas'), box = document.getElementById('result');
let stream = null, busy = false, geo = {};
function show(msg, ok) { box.hidden = false; box.className = 'flash ' + (ok ? '' : 'err'); box.textContent = msg; }
function getGeo() {
  return new Promise(res => {
    if (!navigator.geolocation) return res({});
    navigator.geolocation.getCurrentPosition(p => res({ lat: p.coords.latitude, lng: p.coords.longitude }), () => res({}), { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 });
  });
}
async function send(token) {
  if (busy) return; busy = true;
  show('Memproses presensi…', true);
  geo = await getGeo();
  try {
    const base = document.body.dataset.base || '';
    const r = await fetch(document.getElementById('start').dataset.endpoint || (base + '/saya/absen/scan'), { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf': document.body.dataset.csrf, Accept: 'application/json' }, body: JSON.stringify({ token, ...geo }) });
    const j = await r.json();
    if (j.ok && j.checkpoint) { show(`Check point "${j.checkpoint}" (${j.site}) tercatat pukul ${j.time}.`, true); stop(); }
    else if (j.ok) { show(`Presensi ${j.type} berhasil pukul ${j.time} di ${j.site}.` + (j.late ? ` Terlambat ${j.late} menit.` : '') + (j.note ? ' ' + j.note + '.' : ''), true); stop(); }
    else { show(j.error || 'Gagal', false); busy = false; }
  } catch (e) { show('Gagal menghubungi server.', false); busy = false; }
}
function stop() { stream?.getTracks().forEach(t => t.stop()); stream = null; }
async function loop() {
  if (!stream) return;
  if (!busy && video.readyState === video.HAVE_ENOUGH_DATA) {
    canvas.width = video.videoWidth; canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(video, 0, 0);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const c = window.jsQR && jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
    if (c && c.data) send(c.data);
  }
  requestAnimationFrame(loop);
}
document.getElementById('start').addEventListener('click', async () => {
  busy = false; box.hidden = true;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    video.srcObject = stream; await video.play(); getGeo().then(g => geo = g); loop();
  } catch (e) { show('Kamera tidak dapat diakses. Pastikan izin kamera aktif (butuh HTTPS) atau gunakan kode manual.', false); }
});
document.getElementById('manual').addEventListener('submit', e => { e.preventDefault(); send(document.getElementById('code').value.trim()); });
