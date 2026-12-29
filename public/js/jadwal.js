const shifts = {};
const base = document.body.dataset.base || '';
document.querySelectorAll('#grid select').forEach(sel => {
  sel.addEventListener('change', async () => {
    const raw = sel.value, bko = raw.endsWith('*'), shift_id = raw.replace('*', '');
    sel.disabled = true;
    try {
      const r = await fetch(base + '/admin/jadwal/set', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf': document.body.dataset.csrf }, body: JSON.stringify({ employee_id: sel.dataset.emp, date: sel.dataset.date, shift_id, bko }) });
      if (!r.ok) throw new Error((await r.json()).error || r.status);
      sel.dataset.prev = raw; sel.style.outline = '';
      const opt = sel.options[sel.selectedIndex]; sel.style.background = raw ? '#2f5d8a' : ''; sel.style.color = raw ? '#fff' : '';
    } catch (e) { alert('Gagal menyimpan: ' + e.message); sel.value = sel.dataset.prev; }
    sel.disabled = false;
  });
});
document.getElementById('all')?.addEventListener('change', e => document.querySelectorAll('input[name=ids]').forEach(c => (c.checked = e.target.checked)));
