import React, { useCallback, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { Btn, Card, Empty, Page } from '../ui';
import { C, S, STATUS, dmy } from '../theme';

export default function Overtime() {
  const [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const [date, setDate] = useState(''), [start, setStart] = useState(''), [end, setEnd] = useState(''), [reason, setReason] = useState(''), [sending, setSending] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { setRows((await api.overtime()).rows); } catch (e) { setErr(e.message); } finally { setBusy(false); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const submit = async () => {
    setErr(''); setOk(''); setSending(true);
    try { await api.submitOvertime({ work_date: date, start_time: start, end_time: end, reason }); setOk('Pengajuan lembur terkirim.'); setDate(''); setStart(''); setEnd(''); setReason(''); load(); }
    catch (e) { setErr(e.message); } finally { setSending(false); }
  };
  return (
    <Page onRefresh={load} refreshing={busy}>
      <Card><Text style={S.h2}>Ajukan lembur</Text>
        <Text style={S.label}>Tanggal (YYYY-MM-DD)</Text><TextInput style={S.input} value={date} onChangeText={setDate} maxLength={10} keyboardType="numbers-and-punctuation" />
        <Text style={S.label}>Jam mulai (HH:MM)</Text><TextInput style={S.input} value={start} onChangeText={setStart} maxLength={5} keyboardType="numbers-and-punctuation" />
        <Text style={S.label}>Jam selesai (HH:MM)</Text><TextInput style={S.input} value={end} onChangeText={setEnd} maxLength={5} keyboardType="numbers-and-punctuation" />
        <Text style={S.label}>Alasan</Text><TextInput style={[S.input, { height: 70 }]} value={reason} onChangeText={setReason} multiline />
        {err ? <Text style={S.err}>{err}</Text> : null}{ok ? <Text style={S.ok}>{ok}</Text> : null}
        <Btn title="Kirim pengajuan" onPress={submit} busy={sending} /></Card>
      <Text style={S.h2}>Riwayat</Text>
      {!rows.length && !busy ? <Empty /> : null}
      {rows.map(r => (<Card key={r.id}><Text style={S.h2}>{r.kind} · {dmy(r.work_date)}</Text><Text style={S.text}>{r.start_time}–{r.end_time} ({r.hours} jam)</Text>
        <Text style={[S.text, { color: r.status === 'approved' ? C.ok : r.status === 'rejected' ? C.err : C.warn }]}>{STATUS[r.status] || r.status}</Text></Card>))}
    </Page>
  );
}
