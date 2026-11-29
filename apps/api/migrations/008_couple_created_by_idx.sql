-- Auditoría 2026-11-28: el asesor de rendimiento de Supabase marcó que la clave foránea
-- CoupleItem.createdBy no tenía índice. Al borrar una cuenta, Postgres busca sus filas
-- en CoupleItem para ponerlas en NULL; con el índice no recorre la tabla entera.
CREATE INDEX IF NOT EXISTS "CoupleItem_createdBy_idx" ON "CoupleItem" ("createdBy");
