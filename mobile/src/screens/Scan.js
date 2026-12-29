import React, { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useFocusEffect } from '@react-navigation/native';
import { api } from '../api';
import { useAuth } from '../auth';
import { Btn, Card } from '../ui';
import { C, S } from '../theme';

async function getGeo() {
  try {
    const p = await Location.requestForegroundPermissionsAsync(); if (p.status !== 'granted') return {};
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return { lat: l.coords.latitude, lng: l.coords.longitude };
  } catch (e) { return {}; }
}

export default function Scan({ route }) {
  const { refresh } = useAuth();
  const [perm, ask] = useCameraPermissions();
  const [mode, setMode] = useState('presensi'), [active, setActive] = useState(true), [msg, setMsg] = useState(null), [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useFocusEffect(useCallback(() => {
    if (route.params?.mode) setMode(route.params.mode);
    setActive(true); setMsg(null); lock.current = false;
    return () => setActive(false);
  }, [route.params?.mode]));

  const onScan = async ({ data }) => {
    if (lock.current) return; lock.current = true; setBusy(true); setMsg(null);
    try {
      const geo = await getGeo();
      if (mode === 'presensi') {
        const r = await api.scanAttendance(data, geo);
        setMsg({ ok: true, text: `Presensi ${r.type} berhasil pukul ${r.time} di ${r.site}.` + (r.late ? ` Terlambat ${r.late} menit.` : '') + (r.note ? ` ${r.note}.` : '') });
      } else {
        const r = await api.scanCheckpoint(data, geo);
        setMsg({ ok: true, text: `Check point "${r.checkpoint}" (${r.site}) tercatat pukul ${r.time}.` });
      }
      refresh().catch(() => {});
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    finally { setBusy(false); }
  };
  const again = () => { setMsg(null); lock.current = false; };

  if (!perm) return <View style={S.screen} />;
  if (!perm.granted) return (<View style={[S.screen, S.pad]}><Card><Text style={S.text}>Izin kamera diperlukan untuk memindai QR.</Text><Btn title="Izinkan kamera" onPress={ask} /></Card></View>);
  return (
    <View style={S.screen}>
      <View style={{ flexDirection: 'row', padding: 12, gap: 8 }}>
        {[['presensi', 'Presensi'], ['checkpoint', 'Check point']].map(([k, t]) => (
          <View key={k} style={{ flex: 1 }}><Btn title={t} kind={mode === k ? undefined : 'outline'} onPress={() => { setMode(k); again(); }} /></View>))}
      </View>
      <Text style={[S.muted, { textAlign: 'center' }]}>{mode === 'presensi' ? 'Arahkan ke QR presensi di lokasi tugas.' : 'Arahkan ke QR check point yang ditempel di titik patroli.'}</Text>
      <View style={{ flex: 1, margin: 12, borderRadius: 12, overflow: 'hidden', backgroundColor: '#000' }}>
        {active ? <CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={msg || busy ? undefined : onScan} /> : null}
      </View>
      {busy ? <Text style={[S.text, { textAlign: 'center', marginBottom: 12 }]}>Memproses…</Text> : null}
      {msg ? (<View style={{ padding: 12 }}><Card style={{ borderColor: msg.ok ? C.ok : C.err }}><Text style={msg.ok ? S.ok : S.err}>{msg.text}</Text><Btn title={msg.ok ? 'Scan lagi' : 'Coba lagi'} onPress={again} /></Card></View>) : null}
    </View>
  );
}
