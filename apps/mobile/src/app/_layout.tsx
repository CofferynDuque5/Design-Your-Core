// Una importación por peso: el índice del paquete arrastraría todas las variantes.
import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Newsreader_400Regular } from '@expo-google-fonts/newsreader/400Regular';
import { Newsreader_400Regular_Italic } from '@expo-google-fonts/newsreader/400Regular_Italic';
import { focusManager, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useFonts } from 'expo-font';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { auth, useAuth } from '../lib/api';
import { notificationsSupported } from '../lib/notifications';
import { ToolNotificationSync } from '../components/ToolNotificationSync';
import { useProfile } from '../lib/queries';
import { queryClient } from '../lib/queryClient';
import { clearOfflineCopy, persistOptions, resumeQueued, watchNetwork } from '../lib/offline';
import { OfflineBanner } from '../components/OfflineBanner';
import { ThemeProvider, useTheme } from '../lib/theme';
import { ToastProvider } from '../lib/toast';
import { FocusWatcher } from '../components/FocusWatcher';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
auth.load();
// Sin internet se sigue usando lo guardado; los cambios esperan y salen al volver la conexión.
watchNetwork();


// Al volver a la app, los datos se refrescan como al enfocar una pestaña en la web.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (s) => focusManager.setFocused(s === 'active'));
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({ Newsreader_400Regular, Newsreader_400Regular_Italic, Figtree_400Regular, Figtree_500Medium, Figtree_600SemiBold });
  return (
    <SafeAreaProvider>
      <DataProvider>
        <ThemeProvider>
          <ToastProvider>
            <Root fontsReady={fontsLoaded || !!fontError} />
          </ToastProvider>
        </ThemeProvider>
      </DataProvider>
    </SafeAreaProvider>
  );
}

/** Caché de datos guardada en el teléfono (en las pruebas, solo en memoria para no mezclar casos). */
function DataProvider({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'test') return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={() => resumeQueued(queryClient)}>
      {children}
    </PersistQueryClientProvider>
  );
}

function Root({ fontsReady }: { fontsReady: boolean }) {
  const session = useAuth();
  const profile = useProfile();
  const qc = useQueryClient();
  const { name, colors } = useTheme();
  const signedIn = session.status === 'signedIn';

  // Al salir no queda nada de la persona anterior en caché.
  useEffect(() => {
    if (session.status === 'signedOut') {
      qc.clear();
      void clearOfflineCopy();
    }
  }, [session.status, qc]);

  // Sin conexión y sin copia guardada el perfil queda en pausa: se entra igual y cada pantalla muestra su estado.
  const ready = fontsReady && session.status !== 'loading' && (!signedIn || !profile.isPending || profile.fetchStatus === 'paused');
  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);
  if (!ready) return null;

  // Sin conexión el perfil puede fallar: se entra igual y cada pantalla muestra su estado.
  const onboarded = profile.data?.onboarded ?? true;

  return (
    <>
      <StatusBar style={name === 'dark' ? 'light' : 'dark'} />
      {signedIn && notificationsSupported && <NotificationLinks />}
      {signedIn && onboarded && notificationsSupported && <ToolNotificationSync />}
      {signedIn && onboarded && <FocusWatcher />}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !onboarded}>
          <Stack.Screen name="bienvenida" />
        </Stack.Protected>
        <Stack.Protected guard={signedIn && onboarded}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="(herramientas)" />
          <Stack.Screen name="check-in" options={{ presentation: 'modal' }} />
        </Stack.Protected>
      </Stack>
      {signedIn && <OfflineBanner />}
    </>
  );
}

/** Tocar el recordatorio abre la pantalla que indica (el check-in). */
function NotificationLinks() {
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    const url = response?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) router.push(url as '/check-in');
  }, [response, router]);
  return null;
}
