import type { CoupleCreateInput, CoupleData, CoupleItem, CoupleKind, CoupleSpace, AccountPlan, PaymentRequest, PaymentRequestInput, PaymentSettings, PlanPrices, PaymentMethod, CheckInInput, CourseLength, Day, HabitInput, HabitPatch, LegacyData, LegacyItems, LegacyKey, LegacyObjectKey, LegacyObjects, LegacyPatch, Period, ProfileInput, UserSettings, VaultItem, VaultSecure } from '@dyc/core';
import type { AccountExport, Challenge, CheckIn, TokenPair, Dashboard, Habit, PartnerView, Profile, Recommendation, Session, User, UserChallenge } from './types.js';

/** Error de la API con el mensaje listo para mostrar. */
/** Mensaje cuando responde algo que no es la API (página del hosting, proxy…). */
const notApi = (status: number) =>
  `El servidor respondió sin la API (código ${status}). Inténtalo de nuevo en un momento; si sigue igual, la API no está arrancada.`;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: unknown = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** Sin conexión o el servidor no respondió. */
  get isNetwork() {
    return this.status === 0;
  }
}

export interface ClientOptions {
  baseUrl: string;
  /** Devuelve el token guardado (o null). */
  getToken: () => string | null | Promise<string | null>;
  /** Se llama cuando la sesión deja de ser válida (401 con token y sin renovación posible). */
  onUnauthorized?: () => void;
  /**
   * Sesiones renovables (app móvil): ante un 401, obtiene un token de acceso
   * nuevo y repite la petición una vez. Devuelve null si ya no hay sesión.
   */
  refresh?: () => Promise<string | null>;
  fetch?: typeof fetch;
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export function createClient(opts: ClientOptions) {
  const base = opts.baseUrl.replace(/\/+$/, '');
  const doFetch = opts.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));

  // Una sola renovación en vuelo aunque fallen varias peticiones a la vez.
  let refreshing: Promise<string | null> | null = null;
  const refreshOnce = () => {
    refreshing ??= (opts.refresh as () => Promise<string | null>)().finally(() => {
      refreshing = null;
    });
    return refreshing;
  };

  async function request<T>(method: Method, path: string, body?: unknown, retried = false): Promise<T> {
    const token = await opts.getToken();
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.', 0);
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      // Un 401 en las rutas de sesión (contraseña mala, renovación caducada)
      // es la respuesta en sí, no una sesión que se cae.
      const sessionLost = res.status === 401 && !!token && !path.startsWith('/api/v2/auth/');
      if (sessionLost && opts.refresh && !retried) {
        const fresh = await refreshOnce().catch(() => null);
        if (fresh) return request<T>(method, path, body, true);
      }
      if (sessionLost) opts.onUnauthorized?.();
      const msg =
        (data && typeof data === 'object' && 'error' in data && typeof data.error === 'string' && data.error) ||
        (data === null ? notApi(res.status) : 'Algo salió mal. Inténtalo de nuevo.');
      throw new ApiError(msg, res.status, data);
    }
    // La API siempre responde JSON: si llega otra cosa (una página HTML del
    // hosting), la API no está detrás de esa dirección.
    if (data === null) throw new ApiError(notApi(res.status), res.status);
    return data as T;
  }

  const q = (params: Record<string, string | undefined>) => {
    const s = new URLSearchParams(Object.entries(params).filter((e): e is [string, string] => !!e[1])).toString();
    return s ? `?${s}` : '';
  };

  return {
    request,
    health: () => request<{ ok: boolean; service: string }>('GET', '/api/health'),

    auth: {
      register: (b: { email: string; password: string; name?: string; gender?: User['gender'] }) => request<Session>('POST', '/api/auth/register', b),
      login: (b: { email: string; password: string }) => request<Session>('POST', '/api/auth/login', b),
      me: () => request<{ user: User }>('GET', '/api/me').then((r) => r.user),
      /** Ajustes de la cuenta compartidos con la app anterior (mostrar Ciclo). */
      updateMe: (b: UserSettings) => request<{ user: User }>('PATCH', '/api/v2/me', b).then((r) => r.user),
      forgotPassword: (email: string) => request<{ ok: true; message: string }>('POST', '/api/auth/forgot-password', { email }),
      changePassword: (current: string, next: string) => request<{ ok: true; token: string }>('POST', '/api/auth/change-password', { current, next }),
      logoutOthers: () => request<{ ok: true; token: string }>('POST', '/api/auth/logout-others'),
    },

    /** Sesiones renovables (app móvil). */
    session: {
      register: (b: { email: string; password: string; name?: string; device?: string }) => request<TokenPair>('POST', '/api/v2/auth/register', b),
      login: (b: { email: string; password: string; device?: string }) => request<TokenPair>('POST', '/api/v2/auth/session', b),
      refresh: (refreshToken: string) => request<TokenPair>('POST', '/api/v2/auth/refresh', { refreshToken }),
      logout: (refreshToken: string) => request<{ ok: true }>('POST', '/api/v2/auth/logout', { refreshToken }),
    },

    devices: {
      register: (token: string, platform: 'ios' | 'android' | 'web') => request<{ ok: true }>('PUT', '/api/v2/devices', { token, platform }),
      remove: (token: string) => request<{ ok: true }>('DELETE', `/api/v2/devices/${encodeURIComponent(token)}`),
    },

    profile: {
      get: () => request<{ profile: Profile }>('GET', '/api/v2/profile').then((r) => r.profile),
      update: (b: ProfileInput) => request<{ profile: Profile }>('PUT', '/api/v2/profile', b).then((r) => r.profile),
    },

    checkIns: {
      list: (from?: Day, to?: Day) => request<{ from: Day; to: Day; checkIns: CheckIn[] }>('GET', `/api/v2/checkins${q({ from, to })}`),
      save: (date: Day, b: { [K in keyof CheckInInput]?: CheckInInput[K] | null }) =>
        request<{ checkIn: CheckIn }>('PUT', `/api/v2/checkins/${date}`, b).then((r) => r.checkIn),
      remove: (date: Day) => request<{ ok: true }>('DELETE', `/api/v2/checkins/${date}`),
    },

    habits: {
      list: (archived = false) => request<{ today: Day; habits: Habit[] }>('GET', `/api/v2/habits${archived ? '?archived=1' : ''}`),
      create: (b: Omit<HabitInput, 'days'> & { days?: string }) => request<{ habit: Habit }>('POST', '/api/v2/habits', b).then((r) => r.habit),
      update: (id: string, b: HabitPatch) => request<{ habit: Habit }>('PATCH', `/api/v2/habits/${id}`, b).then((r) => r.habit),
      remove: (id: string) => request<{ ok: true }>('DELETE', `/api/v2/habits/${id}`),
      log: (id: string, date: Day, done: boolean) => request<{ log: { habitId: string; date: Day; done: boolean } }>('PUT', `/api/v2/habits/${id}/logs/${date}`, { done }),
    },

    challenges: {
      catalog: () => request<{ challenges: Challenge[] }>('GET', '/api/v2/challenges/catalog').then((r) => r.challenges),
      list: () => request<{ today: Day; active: UserChallenge[]; past: UserChallenge[] }>('GET', '/api/v2/challenges'),
      start: (key: string, replaces?: string) => request<{ challenge: UserChallenge }>('POST', '/api/v2/challenges', { key, ...(replaces ? { replaces } : {}) }).then((r) => r.challenge),
      finish: (id: string, status: 'completed' | 'abandoned') => request<{ challenge: UserChallenge }>('PATCH', `/api/v2/challenges/${id}`, { status }).then((r) => r.challenge),
      log: (id: string, date: Day, done: boolean) => request<{ challenge: UserChallenge }>('PUT', `/api/v2/challenges/${id}/logs/${date}`, { done }).then((r) => r.challenge),
    },

    dashboard: (period: Period = 'week', date?: Day) => request<Dashboard>('GET', `/api/v2/dashboard${q({ period, date })}`),

    recommendations: {
      list: () => request<{ recommendations: Recommendation[] }>('GET', '/api/v2/recommendations').then((r) => r.recommendations),
      dismiss: (key: string) => request<{ ok: true; until: string }>('POST', `/api/v2/recommendations/${encodeURIComponent(key)}/dismiss`),
    },

    account: {
      export: () => request<AccountExport>('GET', '/api/v2/account/export'),
      remove: (password: string) => request<{ ok: true }>('DELETE', '/api/v2/account', { password }),
    },

    /** Alarmas del panel web aunque esté cerrado (Web Push). */
    push: {
      key: () => request<{ publicKey: string }>('GET', '/api/push/key'),
      subscribe: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) => request<{ ok: true }>('POST', '/api/push/subscription', { subscription }),
      unsubscribe: (endpoint: string) => request<{ ok: true }>('DELETE', '/api/push/subscription', { endpoint }),
      /** Envía ahora un aviso de prueba a tus navegadores. */
      test: () => request<{ ok: true; sent: number; failed: number }>('POST', '/api/push/test', {}),
      /** Sustituye las alarmas pendientes por estas (hora exacta en UTC). */
      alarms: (alarms: Array<{ id: string; at: string; title: string; body: string; url: string }>) => request<{ ok: true; count: number }>('PUT', '/api/push/alarms', { alarms }),
    },

    courses: {
      /** Cuánto dura un curso con solo su enlace (lo lee el servidor). 404 si la página no lo dice. */
      length: (url: string) => request<CourseLength>('POST', '/api/v2/courses/length', { url }),
    },

    /** Datos de la app anterior (v1): un documento JSON por persona. Para editar, usa `modules`. */
    legacy: {
      get: () => request<{ data: Record<string, unknown>; updatedAt: string | null }>('GET', '/api/sync'),
      /** Imágenes de los apuntes que la app anterior subió a la nube (`coreimg:<id>`): `{ id: dataURL }`. */
      images: (ids: string[]) => request<{ images: Record<string, string> }>('POST', '/api/images/fetch', { ids }),
      /** Sube imágenes `{ id: dataURL }` (máx. 50, 4 MB cada una); `count` = las que se guardaron. La app anterior las descarga igual. */
      uploadImages: (images: Record<string, string>) => request<{ ok: true; count: number }>('POST', '/api/images', { images }),
      /** Borra imágenes o archivos propios por id (los ajenos se ignoran). */
      deleteImages: (ids: string[]) => request<{ ok: true; count: number }>('POST', '/api/images/delete', { ids }),
    },

    /**
     * Módulos de la app anterior elemento a elemento (Agenda, Pendientes,
     * Calendario, Horario, Enfoque, Materias, Proyectos, Roadmaps, Cuadernos,
     * Contenido, Ideas, Finanzas, Metas, Mascotas, Ciclo, Ejercicio, Sueño,
     * Diario, Rutina, Notas, Trabajo y las sesiones de respiración que ya existan) sobre el mismo documento de /api/sync. Los temas, hitos
     * y pasos se cambian enviando su lista completa en `update`. Las claves que
     * son un objeto (`cycle`, `dayLog`, `budget`) se guardan con `set` o `patch`.
     */
    modules: {
      get: () => request<{ data: LegacyData; updatedAt: string | null }>('GET', '/api/v2/modules'),
      add: <K extends LegacyKey>(key: K, item: LegacyItems[K] | (Partial<LegacyItems[K]> & { id: string })) =>
        request<{ item: LegacyItems[K]; updatedAt: string }>('POST', `/api/v2/modules/${key}`, { item }),
      update: <K extends LegacyKey>(key: K, id: string, patch: LegacyPatch<K>) =>
        request<{ item: LegacyItems[K]; updatedAt: string }>('PATCH', `/api/v2/modules/${key}/${encodeURIComponent(id)}`, patch),
      remove: (key: LegacyKey, id: string) => request<{ ok: true; updatedAt: string }>('DELETE', `/api/v2/modules/${key}/${encodeURIComponent(id)}`),
      reorder: (key: LegacyKey, ids: string[]) => request<{ ok: true; updatedAt: string }>('PUT', `/api/v2/modules/${key}/order`, { ids }),
      /** Quita varios cursos de una vez (los repetidos). */
      removeCourses: (ids: string[]) => request<{ ok: true; removed: number; updatedAt: string }>('POST', '/api/v2/modules/courses/remove-many', { ids }),
      set: <K extends LegacyObjectKey>(key: K, value: LegacyObjects[K]) => request<{ value: LegacyObjects[K]; updatedAt: string }>('PUT', `/api/v2/modules/${key}`, value),
      patch: <K extends LegacyObjectKey>(key: K, patch: Partial<LegacyObjects[K]>) => request<{ value: LegacyObjects[K]; updatedAt: string }>('PATCH', `/api/v2/modules/${key}`, patch),
    },

    /**
     * Bóveda cifrada (`vaultSecure`). Todo llega ya cifrado desde el navegador:
     * la API solo valida la forma. `create` no sustituye una bóveda existente
     * (409); `migrate` añade entradas cifradas y quita de la lista antigua
     * `vault` las que cifran, en una sola escritura.
     */
    vault: {
      create: (vault: VaultSecure) => request<{ value: VaultSecure; updatedAt: string }>('PUT', '/api/v2/modules/vaultSecure', vault),
      destroy: () => request<{ ok: true; updatedAt: string }>('DELETE', '/api/v2/modules/vaultSecure'),
      add: (item: VaultItem) => request<{ item: VaultItem; updatedAt: string }>('POST', '/api/v2/modules/vaultSecure/items', { item }),
      update: (item: VaultItem) => request<{ item: VaultItem; updatedAt: string }>('PUT', `/api/v2/modules/vaultSecure/items/${encodeURIComponent(item.id)}`, { iv: item.iv, ct: item.ct }),
      remove: (id: string) => request<{ ok: true; updatedAt: string }>('DELETE', `/api/v2/modules/vaultSecure/items/${encodeURIComponent(id)}`),
      migrate: (items: VaultItem[], legacyIds: string[]) =>
        request<{ migrated: number; remaining: number; updatedAt: string }>('POST', '/api/v2/modules/vaultSecure/migrate', { items, legacyIds }),
    },

    /** Planes y pagos manuales. */
    billing: {
      get: () => request<Billing>('GET', '/api/v2/billing'),
      pay: (b: PaymentRequestInput) => request<{ request: PaymentRequest }>('POST', '/api/v2/billing/requests', b).then((r) => r.request),
      cancel: (id: string) => request<{ ok: true }>('DELETE', `/api/v2/billing/requests/${encodeURIComponent(id)}`),
    },

    /** Administración de pagos (solo las cuentas de ADMIN_EMAILS). */
    admin: {
      settings: () => request<{ settings: PaymentSettings }>('GET', '/api/v2/admin/payments/settings').then((r) => r.settings),
      saveSettings: (settings: PaymentSettings) => request<{ settings: PaymentSettings }>('PUT', '/api/v2/admin/payments/settings', { settings }).then((r) => r.settings),
      requests: (status?: PaymentRequest['status']) => request<{ pending: number; requests: AdminPaymentRequest[] }>('GET', `/api/v2/admin/payments/requests${q({ status })}`),
      proof: (id: string) => request<{ proof: string }>('GET', `/api/v2/admin/payments/requests/${encodeURIComponent(id)}/proof`).then((r) => r.proof),
      approve: (id: string, note = '') => request<{ request: PaymentRequest }>('POST', `/api/v2/admin/payments/requests/${encodeURIComponent(id)}/approve`, { note }).then((r) => r.request),
      reject: (id: string, note = '') => request<{ request: PaymentRequest }>('POST', `/api/v2/admin/payments/requests/${encodeURIComponent(id)}/reject`, { note }).then((r) => r.request),
    },

    partner: {
      get: () => request<PartnerView>('GET', '/api/partner'),
      invite: () => request<{ code: string }>('POST', '/api/partner/invite'),
      inviteByEmail: (email: string, appUrl: string) => request<{ ok: true; code: string; sent: boolean }>('POST', '/api/partner/invite/email', { email, appUrl }),
      accept: (code: string) => request<{ ok: true; partner: { name: string } }>('POST', '/api/partner/accept', { code }),
      remove: () => request<{ ok: true }>('DELETE', '/api/partner'),
    },

    /** Espacio en pareja: fotos, metas y emprendimientos compartidos (hace falta pareja vinculada). */
    couple: {
      get: () => request<CoupleSpace>('GET', '/api/v2/couple'),
      add: (input: CoupleCreateInput) => request<{ item: CoupleItem }>('POST', '/api/v2/couple/items', input).then((r) => r.item),
      update: <K extends CoupleKind>(id: string, data: Partial<CoupleData[K]>) => request<{ item: CoupleItem }>('PATCH', `/api/v2/couple/items/${encodeURIComponent(id)}`, { data }).then((r) => r.item),
      remove: (id: string) => request<{ ok: true }>('DELETE', `/api/v2/couple/items/${encodeURIComponent(id)}`),
      image: (id: string) => request<{ image: string }>('GET', `/api/v2/couple/items/${encodeURIComponent(id)}/image`).then((r) => r.image),
    },
  };
}

export interface Billing {
  plan: AccountPlan;
  planUntil: string | null;
  admin: boolean;
  prices: PlanPrices;
  methods: PaymentMethod[];
  requests: PaymentRequest[];
}

export type AdminPaymentRequest = PaymentRequest & { user: { name: string; email: string } };

export type ApiClient = ReturnType<typeof createClient>;
