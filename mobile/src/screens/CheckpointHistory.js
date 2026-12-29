import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { Card, Empty, Page } from '../ui';
import { S, dmy, hm } from '../theme';

export default function CheckpointHistory() {
  const [rows, setRows] = useState([]), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const load = useCallback(async () => { setBusy(true); setErr(''); try { setRows((await api.checkpointHistory()).rows); } catch (e) { setErr(e.message); } finally { setBusy(false); } }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  return (<Page onRefresh={load} refreshing={busy}>
    {err ? <Text style={S.err}>{err}</Text> : null}
    {!rows.length && !busy ? <Empty text="Belum ada scan check point." /> : null}
    {rows.map(r => (<Card key={r.id}><Text style={S.h2}>{r.code} · {r.name}</Text><Text style={S.muted}>{r.site_name}</Text><Text style={S.text}>{dmy(r.scanned_at)} {hm(r.scanned_at)}</Text></Card>))}
  </Page>);
}
