-- Una factura por pago: índice único sobre invoices.payment_id.
-- Antes el timbrado hacía INSERT ... ON CONFLICT (payment_id) sin que existiera este índice, y PostgreSQL lo rechazaba.
-- El código ya no depende de ON CONFLICT; el índice es la última defensa contra dos CFDI del mismo pago.
-- Los pagos sin factura (payment_id nulo) no cuentan: PostgreSQL permite varios NULL en un índice único.

-- Paso 1: si ya hubiera pagos con más de una factura, se aborta con un mensaje claro y sin cambios.
DO $$
DECLARE
  duplicados integer;
BEGIN
  SELECT count(*) INTO duplicados FROM (
    SELECT payment_id FROM "invoices" WHERE payment_id IS NOT NULL GROUP BY payment_id HAVING count(*) > 1
  ) d;
  IF duplicados > 0 THEN
    RAISE EXCEPTION 'Migración 0016 abortada: % pagos tienen más de una factura en invoices. Revisa cuál se conserva antes de reintentar (ver docs/MIGRACION-0016-CLOUD-SQL.md).', duplicados;
  END IF;
END $$;--> statement-breakpoint

-- Paso 2: el índice. La tabla es pequeña; el bloqueo de escritura dura milisegundos.
CREATE UNIQUE INDEX "invoices_payment_id_unique" ON "invoices" USING btree ("payment_id" int4_ops);
