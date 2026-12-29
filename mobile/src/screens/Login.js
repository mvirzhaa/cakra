import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, TextInput, View } from 'react-native';
import { getBaseUrl, setBaseUrl } from '../api';
import { useAuth } from '../auth';
import { Btn, Page } from '../ui';
import { C, S } from '../theme';

export default function Login() {
  const { signIn } = useAuth();
  const [username, setU] = useState(''), [password, setP] = useState(''), [url, setUrl] = useState(getBaseUrl());
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [showUrl, setShowUrl] = useState(!getBaseUrl());
  const go = async () => {
    setErr(''); setBusy(true);
    try { await setBaseUrl(url); await signIn(username.trim(), password); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.primary }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Page>
        <View style={{ alignItems: 'center', marginTop: 60, marginBottom: 24 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 36, fontWeight: '800', color: C.accent }}>C</Text></View>
          <Text style={{ color: '#fff', fontSize: 28, fontWeight: '800', marginTop: 10 }}>Cakra</Text>
          <Text style={{ color: '#cfe0f0' }}>PT Cakra Manggala Bhakti</Text>
        </View>
        <View style={S.card}>
          <Text style={S.label}>NIK / username</Text>
          <TextInput style={S.input} value={username} onChangeText={setU} autoCapitalize="none" autoCorrect={false} keyboardType="default" />
          <Text style={S.label}>Kata sandi</Text>
          <TextInput style={S.input} value={password} onChangeText={setP} secureTextEntry onSubmitEditing={go} />
          {showUrl ? (<><Text style={S.label}>Alamat server</Text><TextInput style={S.input} value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} placeholder="https://cakra.perusahaan.co.id" keyboardType="url" /></>) : null}
          {err ? <Text style={S.err}>{err}</Text> : null}
          <Btn title="Masuk" onPress={go} busy={busy} />
          <Text style={[S.muted, { textAlign: 'center', marginTop: 12 }]} onPress={() => setShowUrl(v => !v)}>{showUrl ? 'Sembunyikan alamat server' : 'Ubah alamat server'}</Text>
        </View>
      </Page>
    </KeyboardAvoidingView>
  );
}
