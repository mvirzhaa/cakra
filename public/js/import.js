document.getElementById('go').addEventListener('click', async () => {
  const f = document.getElementById('file').files[0], out = document.getElementById('out');
  if (!f) { out.textContent = 'Pilih file .xlsx dahulu.'; return; }
  out.textContent = 'Memproses…';
  const base = document.body.dataset.base || '';
  const r = await fetch(base + '/admin/pegawai/impor', { method: 'POST', headers: { 'x-csrf': document.body.dataset.csrf, 'Content-Type': 'application/octet-stream' }, body: await f.arrayBuffer() });
  if (!r.ok) { out.textContent = 'Gagal (' + r.status + ').'; return; }
  const j = await r.json(); out.replaceChildren();
  const p = document.createElement('p'); p.textContent = `Baru: ${j.created}, diperbarui: ${j.updated}, dilewati: ${j.skipped}.`; out.append(p);
  j.errors.forEach(e => { const d = document.createElement('div'); d.className = 'flash err'; d.textContent = e; out.append(d); });
  if (j.credentials.length) {
    const h = document.createElement('p'); h.innerHTML = '<b>Kredensial awal (hanya tampil sekarang):</b> '; out.append(h);
    const csv = 'nik,nama,role,kata_sandi_awal\n' + j.credentials.map(c => [c.nik, '"' + c.name + '"', c.role, c.password].join(',')).join('\n');
    const a = document.createElement('a'); a.className = 'btn'; a.textContent = 'Unduh CSV'; a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'kredensial-awal.csv'; out.append(a);
  }
});
