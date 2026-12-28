import { parseNotifyPrefs } from '@dyc/core';
import { BellOff, BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useToast } from '../app/toast';
import { alarmsConfigured, enablePush, onAlarmPrefs, readAlarmPrefs, saveAlarmPrefs, testPush } from '../lib/alarms';

const permission = () => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

/**
 * Avisos de los cursos en esta computadora, a la vista en Cursos y Horario:
 * se activan con un toque, sin buscarlos en Perfil.
 */
export function AlarmPrompt() {
  const toast = useToast();
  const [prefs, setPrefs] = useState(readAlarmPrefs);
  const [allowed, setAllowed] = useState(permission);
  const [busy, setBusy] = useState(false);
  useEffect(() => onAlarmPrefs(setPrefs), []);

  const on = prefs.enabled && prefs.classes;
  const activate = async () => {
    setBusy(true);
    try {
      // Quien solo pidió avisos de cursos no recibe de golpe los de agua y comidas: se eligen en Perfil.
      const base = alarmsConfigured() ? prefs : parseNotifyPrefs({ ...prefs, meals: false, water: false, cheers: false });
      const r = await enablePush().catch(() => 'unsupported' as const);
      saveAlarmPrefs({ ...base, enabled: true, classes: true });
      setAllowed(permission());
      toast(r === 'on' ? 'Listo: te avisaremos aquí cuando empiecen tus cursos.' : r === 'denied' ? 'El navegador no dio permiso: solo sonarán con el panel a la vista.' : 'Avisos activados mientras el panel esté abierto.');
    } finally {
      setBusy(false);
    }
  };
  const test = async () => {
    setBusy(true);
    try {
      toast(await testPush());
    } finally {
      setBusy(false);
    }
  };

  const blocked = on && allowed === 'denied';
  const ready = on && allowed === 'granted';
  return (
    <section className="alarm-prompt" aria-label="Avisos en esta computadora">
      {ready ? <BellRing size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}
      <p className="small">
        {ready ? (
          <>
            <strong>Avisos activados aquí.</strong> {prefs.classLead > 0 && `${prefs.classLead} min antes${prefs.classStart ? ', al empezar' : ''}`}
            {prefs.classLead === 0 && 'Al empezar'}
            {prefs.classEnd && ' y al terminar'} cada curso de tu horario.
          </>
        ) : blocked ? (
          <>
            <strong>Tu navegador tiene bloqueados los avisos.</strong> Toca el candado junto a la dirección, permite las notificaciones y recarga la página.
          </>
        ) : (
          <>
            <strong>Recibe un aviso en esta computadora</strong> cuando vaya a empezar un curso de tu horario.
          </>
        )}
      </p>
      <div className="alarm-prompt__actions">
        {ready ? (
          <button type="button" className="btn btn--ghost btn--sm" onClick={() => void test()} disabled={busy}>
            Probar
          </button>
        ) : (
          !blocked && (
            <button type="button" className="btn btn--sm" onClick={() => void activate()} disabled={busy}>
              {busy ? 'Activando…' : 'Activar avisos'}
            </button>
          )
        )}
        <Link className="btn btn--ghost btn--sm" to="/perfil">
          Ajustar
        </Link>
      </div>
    </section>
  );
}
