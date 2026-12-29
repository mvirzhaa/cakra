import React from 'react';
import { ActivityIndicator, Pressable, Text, View, RefreshControl, ScrollView } from 'react-native';
import { C, S } from './theme';
export const Btn = ({ title, onPress, busy, kind }) => (
  <Pressable onPress={onPress} disabled={busy} style={[kind === 'outline' ? S.btn2 : S.btn, busy && { opacity: 0.6 }]}>
    {busy ? <ActivityIndicator color={kind === 'outline' ? C.primary : '#fff'} /> : <Text style={kind === 'outline' ? S.btn2Text : S.btnText}>{title}</Text>}
  </Pressable>
);
export const Card = ({ children, style }) => <View style={[S.card, style]}>{children}</View>;
export const Line = ({ k, v, bold }) => (<View style={S.row}><Text style={[S.text, { flex: 1 }]}>{k}</Text><Text style={[S.text, bold && { fontWeight: '700' }]}>{v}</Text></View>);
export function Page({ children, onRefresh, refreshing }) {
  return (<ScrollView style={S.screen} contentContainerStyle={S.pad} keyboardShouldPersistTaps="handled" refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}>{children}</ScrollView>);
}
export const Empty = ({ text = 'Belum ada data.' }) => <Text style={[S.muted, { textAlign: 'center', marginVertical: 24 }]}>{text}</Text>;
