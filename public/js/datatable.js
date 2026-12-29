// Pembungkus tabel serbaguna: pencarian, filter per kolom, pengurutan, paginasi, ekspor Excel/PDF.
(function () {
  const csrf = () => document.body.dataset.csrf;
  const base = () => document.body.dataset.base || '';
  const txt = c => {
    const f = c.querySelector('input:not([type=hidden]):not([type=checkbox]),select,textarea');
    if (f) return (f.tagName === 'SELECT' ? f.options[f.selectedIndex]?.text : f.value || '').trim();
    return c.textContent.replace(/\s+/g, ' ').trim();
  };
  function key(s) {
    const t = s.trim(); if (!t) return [0, '']; 
    let m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); if (m) return [1, +(m[3] + m[2] + m[1])];
    m = /^(\d{1,2}):(\d{2})$/.exec(t); if (m) return [1, +m[1] * 60 + +m[2]];
    const n = t.replace(/^Rp\s*/, '').replace(/%$/, '').replace(/\./g, '').replace(',', '.');
    if (/^-?\d+(\.\d+)?$/.test(n) && !/^0\d/.test(t)) return [1, parseFloat(n)];
    return [2, t.toLowerCase()];
  }
  // Menambah kolom "No" paling kiri; sel berisi nomor diisi oleh draw() (atau langsung untuk tabel statis).
  function addNo(table, fixed) {
    const thead = table.tHead, tbody = table.tBodies[0]; if (!thead || !tbody || table.dataset.hasNo) return false;
    const n = thead.rows[0].cells.length; table.dataset.hasNo = '1';
    const th = document.createElement('th'); th.textContent = 'No'; th.className = 'dt-no'; th.dataset.nox = ''; thead.rows[0].prepend(th);
    [...thead.rows].slice(1).forEach(r => r.prepend(document.createElement('th')));
    let k = 0;
    [...tbody.rows, ...(table.tFoot ? table.tFoot.rows : [])].forEach(r => {
      const foot = r.parentNode === table.tFoot;
      if (r.cells.length === n) { const td = document.createElement('td'); td.className = 'dt-no'; if (fixed && !foot) td.textContent = ++k; r.prepend(td); }
      else if (r.cells.length === 1 && r.cells[0].colSpan > 1) r.cells[0].colSpan += 1;
      else if (foot) r.prepend(document.createElement('td'));
    });
    return true;
  }
  function init(table) {
    const thead = table.tHead, tbody = table.tBodies[0]; if (!thead || !tbody) return;
    addNo(table, false);
    const ths = [...thead.rows[0].cells];
    const rows = [...tbody.rows].filter(r => r.cells.length === ths.length);
    const cols = ths.map((th, i) => ({ i, name: th.textContent.trim(), skip: !th.textContent.trim() || th.dataset.nox !== undefined, no: th.classList.contains('dt-no') }));
    const wrap = table.closest('.tw') || table.parentElement;
    const st = { q: '', f: {}, sort: -1, dir: 1, page: 1, per: 25 };
    const bar = document.createElement('div'); bar.className = 'dt-bar noprint';
    bar.innerHTML = '<input type="search" class="dt-q" placeholder="Cari di tabel…"><span class="dt-info muted small"></span><span class="dt-sp"></span><label class="dt-per small">Baris <select><option>10</option><option selected>25</option><option>50</option><option>100</option><option value="0">Semua</option></select></label><button type="button" class="btn sm" data-x="xlsx">Excel</button><button type="button" class="btn sm" data-x="pdf">PDF</button>';
    wrap.parentNode.insertBefore(bar, wrap);
    const pg = document.createElement('div'); pg.className = 'pager dt-pager noprint'; wrap.after(pg);
    // baris filter
    const fr = document.createElement('tr'); fr.className = 'dt-filter noprint';
    cols.forEach(c => {
      const td = document.createElement('th'); fr.append(td);
      if (c.skip || !rows.length) return;
      const vals = [...new Set(rows.map(r => txt(r.cells[c.i])).filter(Boolean))];
      let el;
      if (vals.length > 1 && vals.length <= 25) { el = document.createElement('select'); el.innerHTML = '<option value="">Semua</option>' + vals.sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map(v => `<option>${v.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</option>`).join(''); el.dataset.exact = 1; }
      else { el = document.createElement('input'); el.placeholder = 'filter'; }
      el.addEventListener('input', () => { st.f[c.i] = el.value; st.page = 1; draw(); }); td.append(el);
    });
    thead.append(fr);
    ths.forEach((th, i) => {
      if (cols[i].skip) return; th.classList.add('dt-sortable');
      th.addEventListener('click', () => { st.dir = st.sort === i ? -st.dir : 1; st.sort = i; draw(); });
    });
    const data = rows.map(r => ({ r, t: cols.map(c => txt(r.cells[c.i])) }));
    data.forEach(d => { d.k = d.t.map(key); d.all = d.t.join(' ').toLowerCase(); });
    let shown = data;
    function filtered() {
      const q = st.q.toLowerCase();
      let out = data.filter(d => (!q || d.all.includes(q)) && Object.entries(st.f).every(([i, v]) => {
        if (!v) return true; const cell = d.t[i];
        return fr.cells[i].firstChild.dataset.exact ? cell === v : cell.toLowerCase().includes(v.toLowerCase());
      }));
      if (st.sort >= 0) out = [...out].sort((a, b) => {
        const x = a.k[st.sort], y = b.k[st.sort]; if (x[0] !== y[0]) return (x[0] - y[0]) * st.dir;
        return (x[1] < y[1] ? -1 : x[1] > y[1] ? 1 : 0) * st.dir;
      });
      return out;
    }
    function draw() {
      shown = filtered();
      const per = st.per || shown.length || 1, pages = Math.max(1, Math.ceil(shown.length / per)); st.page = Math.min(st.page, pages);
      const from = (st.page - 1) * per, vis = new Set(shown.slice(from, from + per));
      shown.forEach((d, k) => { tbody.append(d.r); const c = d.r.cells[0]; if (c && c.classList.contains('dt-no')) c.textContent = k + 1; });  // urutan sesuai sort + nomor
      data.forEach(d => { d.r.hidden = !vis.has(d); });
      ths.forEach((th, i) => th.dataset.sort = st.sort === i ? (st.dir > 0 ? 'asc' : 'desc') : '');
      bar.querySelector('.dt-info').textContent = `${shown.length} dari ${data.length} baris`;
      pg.replaceChildren();
      if (pages > 1) for (let p = 1; p <= pages; p++) if (p === 1 || p === pages || Math.abs(p - st.page) <= 2) {
        const a = document.createElement('a'); a.href = '#'; a.textContent = p; if (p === st.page) a.className = 'on';
        a.addEventListener('click', e => { e.preventDefault(); st.page = p; draw(); }); pg.append(a);
      }
      const empty = table.querySelector('tr.dt-empty'); if (empty) empty.hidden = shown.length > 0;
    }
    bar.querySelector('.dt-q').addEventListener('input', e => { st.q = e.target.value; st.page = 1; draw(); });
    bar.querySelector('.dt-per select').addEventListener('change', e => { st.per = +e.target.value; st.page = 1; draw(); });
    // baris kosong bawaan ("Tidak ada data") disembunyikan saat ada data
    [...tbody.rows].filter(r => r.cells.length !== ths.length).forEach(r => r.classList.add('dt-empty'));
    bar.addEventListener('click', async e => {
      const fmt = e.target.dataset.x; if (!fmt) return;
      const use = cols.filter(c => !c.skip || c.no);
      const noFilter = !st.q && !Object.values(st.f).some(Boolean);
      const foot = noFilter && table.tFoot ? [...table.tFoot.rows].map(r => use.map(c => r.cells[c.i] ? txt(r.cells[c.i]) : '')) : [];
      const head = document.querySelector('main h1')?.textContent.trim() || document.title;
      const sub = [...(document.querySelectorAll('main > p.muted')[0] ? [document.querySelectorAll('main > p.muted')[0].textContent.trim()] : [])][0] || '';
      e.target.disabled = true;
      try {
        const r = await fetch(base() + '/export/' + fmt, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-csrf': csrf() }, body: JSON.stringify({ title: head, subtitle: sub, columns: use.map(c => c.name), rows: shown.map((d, k) => use.map(c => c.no ? String(k + 1) : d.t[c.i])), footer: foot }) });
        if (!r.ok) throw new Error(r.status);
        const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob());
        a.download = head.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.' + fmt; document.body.append(a); a.click(); a.remove();
      } catch (err) { alert('Ekspor gagal: ' + err.message); }
      e.target.disabled = false;
    });
    draw();
  }
  document.querySelectorAll('[data-nodt] table, table[data-nodt]').forEach(t => { if (t.tHead && !t.classList.contains('sched') && !t.closest('[data-nonum]')) addNo(t, true); });
  document.querySelectorAll('table').forEach(t => { if (!t.closest('[data-nodt]') && !t.classList.contains('sched') && !t.hasAttribute('data-nodt') && t.tHead) init(t); });
})();
