import { courseName, courseResume, type LegacyCourse } from '@dyc/core';
import { useEffect, useRef } from 'react';
import { useLegacyData, useLegacyList, useModule } from '../app/legacy';
import { useToast } from '../app/toast';
import { draftPatch, dropDraft, readDrafts } from '../lib/courseDraft';

/**
 * Al entrar, recupera el avance de los cursos que se quedó en este navegador
 * sin llegar a la cuenta (la pestaña se cerró de golpe, no había internet…).
 * Espera a tener los datos recién traídos del servidor: así nunca pisa un
 * avance más nuevo hecho en el teléfono.
 */
export function CourseDraftSync() {
  const legacy = useLegacyData();
  const courses = useLegacyList(legacy.data?.data, 'courses');
  const actions = useModule('courses');
  const toast = useToast();
  const drafts = useRef(readDrafts());
  const fresh = legacy.isFetchedAfterMount && legacy.isSuccess && !legacy.isFetching;

  useEffect(() => {
    if (!fresh || !drafts.current.length) return;
    const list = drafts.current;
    drafts.current = [];
    const patched = new Map<string, LegacyCourse>();
    // Del más viejo al más nuevo: si hay dos lecciones del mismo curso, se suman.
    for (const d of [...list].reverse()) {
      const c = patched.get(d.course) ?? courses.find((x) => x.id === d.course);
      const patch = c && draftPatch(c, d);
      if (!c || !patch) {
        // Ya está en la cuenta (o el curso no existe): la copia sobra.
        dropDraft(d);
        continue;
      }
      actions.update(c.id, patch, { undo: false });
      patched.set(c.id, { ...c, ...patch });
    }
    const last = [...patched.values()].at(-1);
    if (last) toast(`Recuperamos tu avance de «${courseName(last)}»: ${courseResume(last)}.`);
  }, [fresh, courses, actions, toast]);

  return null;
}
