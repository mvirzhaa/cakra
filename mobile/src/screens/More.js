import React from 'react';
import { Alert, Pressable, Text } from 'react-native';
import { useAuth } from '../auth';
import { Card, Page } from '../ui';
import { C, S } from '../theme';

export default function More({ navigation }) {
  const { user, signOut } = useAuth();
  const items = [['Cuti', 'Cuti', 'Ajukan dan lihat status cuti'], ['Lembur', 'Lembur', 'Ajukan dan lihat lembur / BKO'], ['SlipGaji', 'Slip gaji', 'Lihat dan unduh slip gaji'], ['RiwayatCheckpoint', 'Riwayat check point', 'Check point yang sudah Anda scan'], ['GantiSandi', 'Ganti kata sandi', 'Ubah kata sandi akun']];
  return (
    <Page>
      <Card><Text style={S.h2}>{user?.employee?.full_name || user?.username}</Text><Text style={S.muted}>{user?.roleLabel} · {user?.username}</Text></Card>
      {items.map(([route, t, sub]) => (<Pressable key={route} onPress={() => navigation.navigate(route)}><Card><Text style={S.h2}>{t}</Text><Text style={S.muted}>{sub}</Text></Card></Pressable>))}
      <Pressable onPress={() => Alert.alert('Keluar', 'Keluar dari akun ini?', [{ text: 'Batal', style: 'cancel' }, { text: 'Keluar', style: 'destructive', onPress: signOut }])}><Card><Text style={[S.h2, { color: C.err }]}>Keluar</Text></Card></Pressable>
    </Page>
  );
}
