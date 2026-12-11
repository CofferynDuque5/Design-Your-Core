import { ApiError } from '@dyc/api-client';
import { QueryClient } from '@tanstack/react-query';
import { OFFLINE_MAX_AGE, setOfflineDefaults } from './offline';

/** Caché de datos de toda la app (las pruebas la vacían entre casos). */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Lo visto se guarda en el teléfono para abrir la app sin conexión (lib/offline.ts).
      gcTime: OFFLINE_MAX_AGE,
      // Solo se reintenta si no hubo conexión; un 4xx no cambia por insistir.
      retry: (n, err) => n < 2 && err instanceof ApiError && err.isNetwork,
    },
  },
});
setOfflineDefaults(queryClient);
