import React, { useCallback, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { Empty, Page } from '../ui';
import { C, S, dmy, ymNow } from '../theme';

const DAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export default function Schedule() {
  const [bulan, setBulan] = useState(ymNow()), [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const load = useCallback(async (b = bulan) => {
    if (!/^\d{4}-\d{2}$/.test(b)) return;
    setBusy(true); setErr('');
    try { setRows((await api.schedule(b)).rows); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }, [bulan]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (
    <Page onRefresh={() => load()} refreshing={busy}>
      <Text style={S.label}>Bulan (YYYY-MM)</Text>
      <TextInput style={S.input} value={bulan} onChangeText={t => { setBulan(t); load(t); }} maxLength={7} keyboardType="numbers-and-punctuation" />
      {err ? <Text style={S.err}>{err}</Text> : null}
      {!rows.length && !busy ? <Empty text="Belum ada jadwal pada bulan ini." /> : null}
      {rows.map(r => {
        const d = String(r.work_date).slice(0, 10), dow = DAYS[new Date(d + 'T00:00:00Z').getUTCDay()];
        return (<View key={d} style={[S.card, { flexDirection: 'row', alignItems: 'center', borderLeftWidth: 4, borderLeftColor: r.is_off ? C.muted : r.code === 'M' ? C.accent : C.ok }]}>
          <View style={{ width: 90 }}><Text style={S.h2}>{dow}</Text><Text style={S.muted}>{dmy(d)}</Text></View>
          <View style={{ flex: 1 }}><Text style={S.text}>{r.is_off ? 'Libur' : `${r.name} (${r.start_time}–${r.end_time})`}{r.is_bko ? ' · BKO' : ''}</Text>{r.site_name ? <Text style={S.muted}>{r.site_name}</Text> : null}</View>
        </View>);
      })}
    </Page>
  );
}
