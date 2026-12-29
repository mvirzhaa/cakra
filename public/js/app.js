document.getElementById('menu-btn')?.addEventListener('click', () => document.getElementById('side').classList.toggle('open'));
document.addEventListener('submit', e => { const m = e.target.dataset.confirm; if (m && !confirm(m)) e.preventDefault(); });
document.querySelectorAll('[data-print]').forEach(b => b.addEventListener('click', () => window.print()));
document.querySelectorAll('select[data-autosubmit],input[data-autosubmit]').forEach(el => el.addEventListener('change', () => el.form.submit()));
// Accordion menu: hanya satu grup terbuka (cadangan untuk peramban tanpa atribut details[name])
document.querySelectorAll('#side details.grp').forEach(d => d.addEventListener('toggle', () => { if (d.open) document.querySelectorAll('#side details.grp').forEach(o => { if (o !== d) o.open = false; }); }));
