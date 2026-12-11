import { onlineManager, useMutationState } from '@tanstack/react-query';
import { CloudOff, RefreshCw } from 'lucide-react-native';
import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { space } from '@dyc/tokens';
import { pendingFilter } from '../lib/offline';
import { useTheme } from '../lib/theme';
import { T } from './ui';

/**
 * Aviso arriba de la pantalla cuando no hay internet (o mientras se envían
 * los cambios que se hicieron sin conexión). No tapa nada: no recibe toques.
 */
export function OfflineBanner() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const online = useSyncExternalStore(
    (cb) => onlineManager.subscribe(cb),
    () => onlineManager.isOnline(),
  );
  const pending = useMutationState({ filters: pendingFilter }).length;
  if (online && !pending) return null;
  const changes = pending === 1 ? '1 cambio' : `${pending} cambios`;
  const text = online ? `Enviando ${changes} que hiciste sin conexión…` : `Sin conexión. Usas lo guardado${pending ? `; ${changes} se enviarán` : ' y lo que cambies se enviará'} al volver internet.`;
  return (
    <View pointerEvents="none" style={[st.wrap, { top: insets.top + space[1] }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <View style={[st.pill, { backgroundColor: colors.surfaceRaised ?? colors.surface, borderColor: online ? colors.primary : colors.warning }]}>
        {online ? <RefreshCw size={14} color={colors.primary} /> : <CloudOff size={14} color={colors.warning} />}
        <T v="small" style={{ flexShrink: 1, fontSize: 13, lineHeight: 17 }}>
          {text}
        </T>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { position: 'absolute', left: space[3], right: space[3], zIndex: 50, alignItems: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: space[2], paddingHorizontal: space[3], paddingVertical: space[2], borderRadius: 999, borderWidth: 1, maxWidth: 520 },
});
