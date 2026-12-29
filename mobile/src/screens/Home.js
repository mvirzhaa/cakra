import React, { useCallback, useState } from 'react';
import { Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useAuth } from '../auth';
import { Btn, Card, Line, Page } from '../ui';
import { S, dmy, hm } from '../theme';

export default function Home({ navigation }) {
  const { user, today, pendingLeave, refresh } = useAuth();
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const load = useCallback(async () => { setBusy(true); setErr(''); try { await refresh(); } catch (e) { setErr(e.message); } finally { setBusy(false); } }, [refresh]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const emp = user?.employee, sc = today?.schedule, at = today?.attendance;
  return (
    <Page onRefresh={load} refreshing={busy}>
      <Card>
        <Text style={S.h1}>Halo, {emp?.full_name || user?.username}</Text>
        <Text style={S.muted}>{emp ? `${emp.nik} · ${emp.position || ''} · ${emp.site_name || '-'}` : user?.roleLabel}</Text>
      </Card>
      {err ? <Text style={S.err}>{err}</Text> : null}
      {emp ? (<>
        <Card>
          <Text style={S.h2}>Jadwal hari ini ({dmy(today?.date)})</Text>
          {sc ? <Text style={S.text}>{sc.is_off ? 'Libur' : `${sc.name} · ${sc.start_time}–${sc.end_time}`}{sc.is_bko ? ' · BKO' : ''}</Text> : <Text style={S.muted}>Belum ada jadwal.</Text>}
        </Card>
        <Card>
          <Text style={S.h2}>Presensi</Text>
          <Line k="Masuk" v={hm(at?.check_in)} /><Line k="Pulang" v={hm(at?.check_out)} />
          {at?.late_minutes > 0 ? <Text style={S.err}>Terlambat {at.late_minutes} menit</Text> : null}
          <Btn title="Scan QR presensi" onPress={() => navigation.navigate('Scan', { mode: 'presensi' })} />
          <Btn title="Scan QR check point" kind="outline" onPress={() => navigation.navigate('Scan', { mode: 'checkpoint' })} />
        </Card>
        <Card>
          <Line k="Pengajuan cuti menunggu" v={String(pendingLeave || 0)} />
        </Card>
      </>) : <Card><Text style={S.text}>Akun ini belum terhubung ke data pegawai. Hubungi HR.</Text></Card>}
    </Page>
  );
}
