-- tenant_id obligatorio en students, guardians, charges, payments, bank_transactions y scholarships.
-- En producción ninguna tiene filas sin escuela (conteo del 23-dic-2026); el relleno y la guarda cubren otros entornos.
-- Las tablas son pequeñas: SET NOT NULL toma un bloqueo breve. El orden de los rellenos importa (cargos dependen de
-- alumnos, pagos dependen de cargos). Todo corre en una sola transacción: si algo falla, no cambia nada.

-- Paso 1: rellenar desde el campus o el alumno las filas que no tengan escuela. No toca filas que ya la tienen.
UPDATE "students" s SET "tenant_id" = c."tenant_id" FROM "campuses" c
  WHERE s."campus_id" = c."id" AND s."tenant_id" IS NULL AND c."tenant_id" IS NOT NULL;--> statement-breakpoint
UPDATE "guardians" g SET "tenant_id" = c."tenant_id" FROM "campuses" c
  WHERE g."campus_id" = c."id" AND g."tenant_id" IS NULL AND c."tenant_id" IS NOT NULL;--> statement-breakpoint
UPDATE "charges" ch SET "tenant_id" = s."tenant_id" FROM "students" s
  WHERE ch."student_id" = s."id" AND ch."tenant_id" IS NULL AND s."tenant_id" IS NOT NULL;--> statement-breakpoint
UPDATE "payments" p SET "tenant_id" = ch."tenant_id" FROM "charges" ch
  WHERE p."charge_id" = ch."id" AND p."tenant_id" IS NULL AND ch."tenant_id" IS NOT NULL;--> statement-breakpoint
UPDATE "bank_transactions" bt SET "tenant_id" = c."tenant_id" FROM "campuses" c
  WHERE bt."campus_id" = c."id" AND bt."tenant_id" IS NULL AND c."tenant_id" IS NOT NULL;--> statement-breakpoint
UPDATE "scholarships" sc SET "tenant_id" = s."tenant_id" FROM "students" s
  WHERE sc."student_id" = s."id" AND sc."tenant_id" IS NULL AND s."tenant_id" IS NOT NULL;--> statement-breakpoint

-- Paso 2: si aún queda alguna fila sin escuela (no se pudo deducir), se aborta con un mensaje claro y sin cambios.
DO $$
DECLARE
  pendientes text;
BEGIN
  SELECT string_agg(t.tabla || '=' || t.n, ', ') INTO pendientes FROM (
    SELECT 'students' AS tabla, count(*) AS n FROM "students" WHERE "tenant_id" IS NULL
    UNION ALL SELECT 'guardians', count(*) FROM "guardians" WHERE "tenant_id" IS NULL
    UNION ALL SELECT 'charges', count(*) FROM "charges" WHERE "tenant_id" IS NULL
    UNION ALL SELECT 'payments', count(*) FROM "payments" WHERE "tenant_id" IS NULL
    UNION ALL SELECT 'bank_transactions', count(*) FROM "bank_transactions" WHERE "tenant_id" IS NULL
    UNION ALL SELECT 'scholarships', count(*) FROM "scholarships" WHERE "tenant_id" IS NULL
  ) t WHERE t.n > 0;
  IF pendientes IS NOT NULL THEN
    RAISE EXCEPTION 'Migración 0015 abortada: quedan filas sin tenant_id que no se pudieron deducir (%). Revísalas y asígnales escuela antes de reintentar.', pendientes;
  END IF;
END $$;--> statement-breakpoint

-- Paso 3: volver obligatoria la columna.
ALTER TABLE "bank_transactions" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "charges" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "guardians" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "payments" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "scholarships" ALTER COLUMN "tenant_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "students" ALTER COLUMN "tenant_id" SET NOT NULL;
