import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { api, loadStored, setToken, setUnauthorizedHandler } from './src/api';
import { AuthContext } from './src/auth';
import { C, S } from './src/theme';
import LoginScreen from './src/screens/Login';
import ChangePasswordScreen from './src/screens/ChangePassword';
import HomeScreen from './src/screens/Home';
import ScanScreen from './src/screens/Scan';
import HistoryScreen from './src/screens/History';
import ScheduleScreen from './src/screens/Schedule';
import MoreScreen from './src/screens/More';
import LeaveScreen from './src/screens/Leave';
import OvertimeScreen from './src/screens/Overtime';
import PayslipScreen from './src/screens/Payslip';
import CheckpointHistoryScreen from './src/screens/CheckpointHistory';

const Tabs = createBottomTabNavigator();
const Stack = createNativeStackNavigator();
const header = { headerStyle: { backgroundColor: C.primary }, headerTintColor: '#fff' };

function MainTabs() {
  return (
    <Tabs.Navigator screenOptions={{ ...header, tabBarActiveTintColor: C.primary }}>
      <Tabs.Screen name="Beranda" component={HomeScreen} />
      <Tabs.Screen name="Scan" component={ScanScreen} options={{ title: 'Scan QR' }} />
      <Tabs.Screen name="Riwayat" component={HistoryScreen} />
      <Tabs.Screen name="Jadwal" component={ScheduleScreen} />
      <Tabs.Screen name="Lainnya" component={MoreScreen} />
    </Tabs.Navigator>
  );
}

export default function App() {
  const [state, setState] = useState({ ready: false, user: null });
  const refresh = useCallback(async () => {
    try { const me = await api.me(); setState({ ready: true, user: me.user, today: me.today, pendingLeave: me.pendingLeave }); return me; }
    catch (e) { if (e.mustChange) { setState(s => ({ ...s, ready: true })); } throw e; }
  }, []);
  const signOut = useCallback(async () => { await setToken(null); setState({ ready: true, user: null }); }, []);
  const signIn = useCallback(async (username, password) => {
    const r = await api.login(username, password); await setToken(r.token); setState({ ready: true, user: r.user });
  }, []);
  useEffect(() => {
    setUnauthorizedHandler(() => { setToken(null); setState({ ready: true, user: null }); });
    (async () => {
      const { token } = await loadStored();
      if (!token) return setState({ ready: true, user: null });
      try { const me = await api.me(); setState({ ready: true, user: me.user, today: me.today, pendingLeave: me.pendingLeave }); }
      catch (e) { setState({ ready: true, user: null }); }
    })();
  }, []);
  const ctx = useMemo(() => ({ ...state, signIn, signOut, refresh, setUser: u => setState(s => ({ ...s, user: u })) }), [state, signIn, signOut, refresh]);

  if (!state.ready) return <View style={[S.screen, { justifyContent: 'center' }]}><ActivityIndicator size="large" color={C.primary} /></View>;
  return (
    <SafeAreaProvider>
      <AuthContext.Provider value={ctx}>
        <NavigationContainer>
          <StatusBar style="light" />
          <Stack.Navigator screenOptions={header}>
            {!state.user ? <Stack.Screen name="Masuk" component={LoginScreen} options={{ headerShown: false }} />
              : state.user.mustChange ? <Stack.Screen name="GantiSandi" component={ChangePasswordScreen} options={{ title: 'Ganti kata sandi', headerBackVisible: false }} initialParams={{ force: true }} />
              : (<>
                <Stack.Screen name="Utama" component={MainTabs} options={{ headerShown: false }} />
                <Stack.Screen name="Cuti" component={LeaveScreen} />
                <Stack.Screen name="Lembur" component={OvertimeScreen} />
                <Stack.Screen name="SlipGaji" component={PayslipScreen} options={{ title: 'Slip gaji' }} />
                <Stack.Screen name="RiwayatCheckpoint" component={CheckpointHistoryScreen} options={{ title: 'Riwayat check point' }} />
                <Stack.Screen name="GantiSandi" component={ChangePasswordScreen} options={{ title: 'Ganti kata sandi' }} />
              </>)}
          </Stack.Navigator>
        </NavigationContainer>
      </AuthContext.Provider>
    </SafeAreaProvider>
  );
}
