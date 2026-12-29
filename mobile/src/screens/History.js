import React, { useCallback, useState } from 'react';
import { Text, TextInput } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { Card, Empty, Line, Page } from '../ui';
import { S, dmy, hm, ymNow } from '../theme';

export default function History() {
  const [bulan, setBulan] = useState(ymNow()), [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const load = useCallback(async (b = bulan) => {
    if (!/^\d{4}-\d{2}$/.test(b)) return;
    setBusy(true); setErr('');
    try { setRows((await api.attendanceHistory(b)).rows); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, [bulan]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <Page onRefresh={() => load()} refreshing={busy}>
      <Text style={S.label}>Bulan (YYYY-MM)</Text>
      <TextInput style={S.input} value={bulan} onChangeText={t => { setBulan(t); load(t); }} maxLength={7} keyboardType="numbers-and-punctuation" />
      {err ? <Text style={S.err}>{err}</Text> : null}
      {!rows.length && !busy ? <Empty /> : null}
      {rows.map(r => (<Card key={r.work_date}>
        <Text style={S.h2}>{dmy(r.work_date)} · {r.shift_name || '-'}</Text>
        <Text style={S.muted}>{r.site_name || ''}</Text>
        <Line k="Masuk" v={hm(r.check_in)} /><Line k="Pulang" v={hm(r.check_out)} />
        {r.late_minutes > 0 ? <Text style={S.err}>Terlambat {r.late_minutes} menit</Text> : null}
      </Card>))}
    </Page>
  );
}
