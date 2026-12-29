import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import * as Sharing from 'expo-sharing';
import { useFocusEffect } from '@react-navigation/native';
import { api, downloadSlipPdf } from '../api';
import { Btn, Card, Empty, Line, Page } from '../ui';
import { S, dmy, idr } from '../theme';

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
export default function Payslip() {
  const [rows, setRows] = useState([]), [open, setOpen] = useState(null), [slip, setSlip] = useState(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [pdfBusy, setPdfBusy] = useState(false);
  const load = useCallback(async () => { setBusy(true); setErr(''); try { setRows((await api.slips()).rows); } catch (e) { setErr(e.message); } finally { setBusy(false); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const show = async r => { setOpen(r); setSlip(null); try { setSlip((await api.slip(r.id)).slip); } catch (e) { setErr(e.message); } };
  const pdf = async () => {
    setPdfBusy(true); setErr('');
    try { const uri = await downloadSlipPdf(open.id, `slip-${open.year}-${open.month}.pdf`); if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: 'Slip gaji' }); else setErr('Berbagi file tidak tersedia di perangkat ini.'); }
    catch (e) { setErr(e.message || 'Gagal mengunduh slip.'); } finally { setPdfBusy(false); }
  };
  if (open) {
    const it = slip;
    return (<Page>
      <Btn kind="outline" title="← Kembali" onPress={() => setOpen(null)} />
      <Card style={{ marginTop: 12 }}><Text style={S.h1}>Slip {MONTHS[open.month - 1]} {open.year}</Text><Text style={S.muted}>Periode {dmy(open.start_date)} s.d. {dmy(open.end_date)}</Text>
        {!it ? <Text style={S.muted}>Memuat…</Text> : (<>
          <Text style={[S.h2, { marginTop: 8 }]}>Penerimaan</Text>
          <Line k="Gaji pokok" v={idr(it.base_salary)} />
          {[['Tunjangan jabatan', it.allow_position], ['Tunjangan transport', it.allow_transport], ['Tunjangan lainnya', it.allow_other], ['Lembur / BKO', it.overtime_pay], ['Penambahan lain', it.other_addition]].filter(x => x[1] > 0).map(([k, v]) => <Line key={k} k={k} v={idr(v)} />)}
          {(it.comp_detail || []).filter(c => c.kind === 'earning').map(c => <Line key={c.code} k={c.name} v={idr(c.amount)} />)}
          <Text style={[S.h2, { marginTop: 8 }]}>Potongan</Text>
          {[[`Potongan absen (${it.absent_days} hari)`, it.absent_deduction], ['JHT 2%', it.jht_ee], ['JP 1%', it.jp_ee], ['BPJS Kesehatan 1%', it.ks_ee], ['PPh 21', it.pph21], ['Angsuran pinjaman', it.loan_deduction], ['Potongan lain', it.other_deduction]].filter(x => x[1] > 0).map(([k, v]) => <Line key={k} k={k} v={idr(v)} />)}
          {(it.comp_detail || []).filter(c => c.kind === 'deduction').map(c => <Line key={c.code} k={c.name} v={idr(c.amount)} />)}
          <Line k="Gaji diterima" v={idr(it.take_home)} bold />
        </>)}
      </Card>
      {err ? <Text style={S.err}>{err}</Text> : null}
      <Btn title="Unduh / bagikan PDF" onPress={pdf} busy={pdfBusy} />
    </Page>);
  }
  return (<Page onRefresh={load} refreshing={busy}>
    {err ? <Text style={S.err}>{err}</Text> : null}
    {!rows.length && !busy ? <Empty text="Belum ada slip gaji yang diterbitkan." /> : null}
    {rows.map(r => (<Card key={r.id}><Text style={S.h2}>{MONTHS[r.month - 1]} {r.year}</Text><Line k="Gaji diterima" v={idr(r.take_home)} bold /><Btn title="Lihat slip" onPress={() => show(r)} /></Card>))}
  </Page>);
}
