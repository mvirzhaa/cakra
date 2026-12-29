const img = document.getElementById('qr'), tok = document.getElementById('tok'), cd = document.getElementById('cd');
let next = 0;
async function load() { try { const j = await (await fetch(img.dataset.url, { headers: { Accept: 'application/json' } })).json(); img.src = j.img; tok.textContent = j.token; next = Date.now() + (j.refresh - (Math.floor(Date.now() / 1000) % j.refresh)) * 1000; } catch (e) { next = Date.now() + 5000; } }
setInterval(() => { const l = Math.max(0, Math.ceil((next - Date.now()) / 1000)); cd.textContent = l; if (Date.now() >= next) load(); }, 500);
load();
