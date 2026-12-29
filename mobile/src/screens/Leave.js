import React, { useCallback, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { Btn, Card, Empty, Page } from '../ui';
import { C, S, STATUS, dmy } from '../theme';

const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v);
export default function Leave() {
  const [data, setData] = useState({ saldo: [], rows: [] }), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const [type, setType] = useState(null), [from, setFrom] = useState(''), [to, setTo] = useState(''), [reason, setReason] = useState(''), [sending, setSending] = useState(false);
  const load = useCallback(async () => { setBusy(true); try { const r = await api.leave(); setData(r); if (!type && r.saldo[0]) setType(r.saldo[0].id); } catch (e) { setErr(e.message); } finally { setBusy(false); } }, [type]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const submit = async () => {
    setErr(''); setOk('');
    if (!isDate(from) || !isDate(to)) return setErr('Isi tanggal dengan format YYYY-MM-DD.');
    setSending(true);
    try { await api.submitLeave({ leave_type_id: type, start_date: from, end_date: to, reason }); setOk('Pengajuan terkirim dan menunggu persetujuan.'); setFrom(''); setTo(''); setReason(''); load(); }
    catch (e) { setErr(e.message); } finally { setSending(false); }
  };
  const cancel = id => Alert.alert('Batalkan pengajuan?', '', [{ text: 'Tidak', style: 'cancel' }, { text: 'Batalkan', style: 'destructive', onPress: async () => { await api.cancelLeave(id).catch(e => setErr(e.message)); load(); } }]);
  return (
    <Page onRefresh={load} refreshing={busy}>
      <Card><Text style={S.h2}>Sisa jatah tahun ini</Text>
        {data.saldo.map(b => <View key={b.id} style={S.row}><Text style={S.text}>{b.name}</Text><Text style={S.text}>{b.remaining == null ? 'tanpa batas' : `${b.remaining} hari`}</Text></View>)}</Card>
      <Card><Text style={S.h2}>Ajukan cuti / izin</Text>
        <Text style={S.label}>Jenis</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
          {data.saldo.map(b => <Pressable key={b.id} onPress={() => setType(b.id)} style={{ paddingVertical: 8, paddingHorizontal: 12, borderRadius: 20, borderWidth: 1, borderColor: C.primary, backgroundColor: type === b.id ? C.primary : '#fff' }}><Text style={{ color: type === b.id ? '#fff' : C.primary, fontSize: 13 }}>{b.name}</Text></Pressable>)}
        </View>
        <Text style={S.label}>Mulai (YYYY-MM-DD)</Text><TextInput style={S.input} value={from} onChangeText={setFrom} maxLength={10} keyboardType="numbers-and-punctuation" />
        <Text style={S.label}>Sampai (YYYY-MM-DD)</Text><TextInput style={S.input} value={to} onChangeText={setTo} maxLength={10} keyboardType="numbers-and-punctuation" />
        <Text style={S.label}>Alasan</Text><TextInput style={[S.input, { height: 70 }]} value={reason} onChangeText={setReason} multiline />
        {err ? <Text style={S.err}>{err}</Text> : null}{ok ? <Text style={S.ok}>{ok}</Text> : null}
        <Btn title="Kirim pengajuan" onPress={submit} busy={sending} /></Card>
      <Text style={S.h2}>Riwayat pengajuan</Text>
      {!data.rows.length && !busy ? <Empty /> : null}
      {data.rows.map(r => (<Card key={r.id}><Text style={S.h2}>{r.type_name}</Text><Text style={S.text}>{dmy(r.start_date)} s.d. {dmy(r.end_date)} ({r.days} hari)</Text>
        <Text style={[S.text, { color: r.status === 'approved' ? C.ok : r.status === 'rejected' ? C.err : C.warn }]}>{STATUS[r.status] || r.status}</Text>
        {r.review_note ? <Text style={S.muted}>{r.review_note}</Text> : null}
        {r.status === 'pending' ? <Btn kind="outline" title="Batalkan" onPress={() => cancel(r.id)} /> : null}</Card>))}
    </Page>
  );
}
