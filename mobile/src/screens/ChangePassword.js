import React, { useState } from 'react';
import { Text, TextInput } from 'react-native';
import { api } from '../api';
import { useAuth } from '../auth';
import { Btn, Card, Page } from '../ui';
import { S } from '../theme';

export default function ChangePassword({ route, navigation }) {
  const { user, setUser, refresh } = useAuth();
  const [cur, setCur] = useState(''), [nw, setNw] = useState(''), [cf, setCf] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false);
  const go = async () => {
    setErr(''); setOk('');
    if (nw.length < 8) return setErr('Kata sandi baru minimal 8 karakter.');
    if (nw !== cf) return setErr('Konfirmasi kata sandi tidak sama.');
    setBusy(true);
    try {
      await api.changePassword(cur, nw);
      if (route.params?.force) { setUser({ ...user, mustChange: false }); await refresh().catch(() => {}); }
      else { setOk('Kata sandi berhasil diganti.'); setCur(''); setNw(''); setCf(''); }
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <Page><Card>
      {route.params?.force ? <Text style={[S.text, { marginBottom: 10 }]}>Demi keamanan, ganti kata sandi awal Anda sebelum memakai aplikasi.</Text> : null}
      <Text style={S.label}>Kata sandi saat ini</Text><TextInput style={S.input} secureTextEntry value={cur} onChangeText={setCur} />
      <Text style={S.label}>Kata sandi baru (min. 8 karakter)</Text><TextInput style={S.input} secureTextEntry value={nw} onChangeText={setNw} />
      <Text style={S.label}>Ulangi kata sandi baru</Text><TextInput style={S.input} secureTextEntry value={cf} onChangeText={setCf} />
      {err ? <Text style={S.err}>{err}</Text> : null}{ok ? <Text style={S.ok}>{ok}</Text> : null}
      <Btn title="Simpan" onPress={go} busy={busy} />
    </Card></Page>
  );
}
