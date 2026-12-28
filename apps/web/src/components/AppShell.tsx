import { BarChart3, CheckSquare, ChevronDown, Flag, LayoutGrid, Sun, User } from 'lucide-react';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigationType } from 'react-router';
import { useUnsavedGuard } from '../app/legacy';
import { pendingFilter } from '../app/offline';
import { useMutationState } from '@tanstack/react-query';
import { useSession } from '../app/session';
import { TOOL_GROUPS, TOOLS, type ToolGroup } from '../app/tools';
import { Logo } from './Logo';
import { PageErrorBoundary } from './PageErrorBoundary';
import { FocusWatcher } from './FocusWatcher';
import { AlarmWatcher } from './AlarmWatcher';
import { CourseDraftSync } from './CourseDraftSync';
import { SuggestButton } from './Suggestions';

const NAV = [
  { to: '/', label: 'Hoy', icon: Sun, end: true },
  { to: '/progreso', label: 'Progreso', icon: BarChart3 },
  { to: '/retos', label: 'Retos', icon: Flag },
  { to: '/habitos', label: 'Hábitos', icon: CheckSquare },
  { to: '/perfil', label: 'Perfil', icon: User },
];

/** Sin conexión: se trabaja con lo guardado y los cambios esperan en cola hasta volver a tener internet. */
function OfflineBanner({ online }: { online: boolean }) {
  const pending = useMutationState({ filters: pendingFilter }).length;
  if (online && !pending) return null;
  const changes = pending === 1 ? '1 cambio' : `${pending} cambios`;
  return (
    <div className="alert alert--warning offline-banner" role="status">
      {online
        ? `Enviando ${changes} que hiciste sin conexión…`
        : `Estás sin conexión. Puedes seguir usando todas las secciones con lo que tienes guardado${pending ? `; ${changes} se enviarán` : ' y lo que cambies se enviará'} cuando vuelva internet.`}
    </div>
  );
}

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

const GROUPS_KEY = 'dyc.sidebar.groups';

/**
 * Subgrupos plegables de la barra lateral. Por defecto están todos abiertos, para
 * que cada sección se vea en el menú; lo que la persona cierra o abre se recuerda
 * en este navegador (si el almacenamiento no está disponible, se usa el defecto).
 */
function useToolGroups() {
  const [saved, setSaved] = useState<Partial<Record<ToolGroup, boolean>>>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? '{}');
      return v && typeof v === 'object' ? v : {};
    } catch {
      return {};
    }
  });
  const isOpen = (g: ToolGroup) => saved[g] ?? true;
  const toggle = useCallback(
    (g: ToolGroup, open: boolean) =>
      setSaved((s) => {
        const next = { ...s, [g]: !open };
        try {
          localStorage.setItem(GROUPS_KEY, JSON.stringify(next));
        } catch {
          /* sin almacenamiento: solo en esta visita */
        }
        return next;
      }),
    [],
  );
  return { isOpen, toggle };
}

/** Con rutas tras «#» (versión de prueba), el enlace a #main cambiaría de página: se enfoca a mano. */
function skipToMain(e: React.MouseEvent) {
  e.preventDefault();
  document.getElementById('main')?.focus();
}

export function AppShell() {
  const online = useOnline();
  const location = useLocation();
  const { user } = useSession();
  const groups = useToolGroups();
  const inTool = TOOLS.some((t) => location.pathname === t.to || location.pathname.startsWith(`${t.to}/`));
  useUnsavedGuard();
  // Cada sección nueva empieza arriba (al volver atrás, el navegador recupera dónde estabas).
  const navType = useNavigationType();
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo({ top: 0, left: 0 });
  }, [location.pathname, navType]);
  // Los enlaces de invitación de pareja llegan como /?invite=CODIGO.
  const invite = new URLSearchParams(location.search).get('invite');
  if (invite && location.pathname !== '/perfil') return <Navigate to={`/perfil?invite=${encodeURIComponent(invite)}`} replace />;
  return (
    <div className="shell">
      <a className="skip-link" href="#main" onClick={import.meta.env.VITE_DEMO ? skipToMain : undefined}>
        Saltar al contenido
      </a>
      <aside className="sidebar">
        <Logo />
        <nav aria-label="Principal">
          <ul className="sidebar__nav">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink to={to} end={end} className="sidebar__link">
                  <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                  {label}
                </NavLink>
              </li>
            ))}
            <li>
              <NavLink to="/mas" className="sidebar__link">
                <LayoutGrid size={20} strokeWidth={1.75} aria-hidden="true" />
                Más
              </NavLink>
            </li>
          </ul>
        </nav>
        <nav aria-label="Herramientas" className="sidebar__tools">
          {TOOL_GROUPS.map((g) => {
            const open = groups.isOpen(g.id);
            // Ciclo solo aparece si la persona lo activó (siempre se llega desde Más).
            const tools = TOOLS.filter((t) => t.group === g.id && (!t.optIn || user?.showCycle));
            return (
              <div key={g.id}>
                <button
                  type="button"
                  id={`nav-tools-${g.id}`}
                  className="sidebar__group"
                  aria-expanded={open}
                  aria-controls={open ? `nav-tools-${g.id}-list` : undefined}
                  onClick={() => groups.toggle(g.id, open)}
                >
                  {g.label}
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
                {open && (
                  <ul id={`nav-tools-${g.id}-list`} className="sidebar__nav sidebar__nav--compact" aria-labelledby={`nav-tools-${g.id}`}>
                    {tools.map(({ to, label, icon: Icon }) => (
                      <li key={to}>
                        <NavLink to={to} className="sidebar__link">
                          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                          {label}
                        </NavLink>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
      </aside>
      <main id="main" className="main" tabIndex={-1}>
        <OfflineBanner online={online} />
        {/* Las herramientas se descargan al abrirlas: mientras llega su código, un aviso discreto. */}
        {/* Si una sección no se puede abrir, el menú sigue a la vista (antes la app quedaba en blanco). */}
        <PageErrorBoundary resetKey={location.pathname}>
          <Suspense
            fallback={
              <div className="page-loading" role="status">
                <span className="visually-hidden">Cargando…</span>
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </PageErrorBoundary>
      </main>
      <FocusWatcher />
      <AlarmWatcher />
      <CourseDraftSync />
      <nav className="tabbar" aria-label="Principal">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="tabbar__link">
            <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
        {/* En el móvil las herramientas se abren desde Más: la pestaña sigue marcada dentro de ellas. */}
        <NavLink to="/mas" className={({ isActive }) => `tabbar__link${isActive || inTool ? ' active' : ''}`}>
          <LayoutGrid size={22} strokeWidth={1.75} aria-hidden="true" />
          <span>Más</span>
        </NavLink>
      </nav>
    </div>
  );
}

export function PageHeader({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: React.ReactNode }) {
  useEffect(() => {
    document.title = `${title} · Design Your Core`;
  }, [title]);
  return (
    <header className="page-header">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="page-title">{title}</h1>
      </div>
      <div className="page-header__actions">
        {children}
        <SuggestButton />
      </div>
    </header>
  );
}
