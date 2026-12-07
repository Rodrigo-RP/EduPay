-- Duplicados de alumnos y tutores: SOLO LECTURA.
--
-- Cuenta y lista (con ids, sin nombres ni correos) los registros repetidos con el MISMO criterio que usa la
-- importación (server/lib/import-dedup.ts). No modifica nada: corre dentro de una transacción de solo lectura.
--
-- Uso, con el proxy de Cloud SQL abierto en 127.0.0.1:5432 y la clave en la variable PGPASSWORD (no en el comando):
--   psql "host=127.0.0.1 port=5432 dbname=edupay user=<usuario de lectura>" -f scripts/sql/duplicados-lectura.sql
--
-- Normalización del nombre: minúsculas, sin acentos (la Ñ cuenta como N) y espacios repetidos colapsados, igual
-- que normName() en TypeScript.
-- [NO VERIFICADO] No se ejecutó contra ninguna base: no había PostgreSQL disponible al prepararlo.

BEGIN READ ONLY;

-- 1. RESUMEN (una fila por métrica)
WITH s AS (
  SELECT id, tenant_id, campus_id,
         NULLIF(upper(btrim(curp)), '') AS curp_n,
         lower(regexp_replace(translate(btrim(nombre_completo), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '\s+', ' ', 'g')) AS nombre_n
    FROM students
),
g AS (
  SELECT id, tenant_id, campus_id,
         NULLIF(lower(btrim(email)), '') AS email_n,
         NULLIF(lower(btrim(correo_institucional_familiar)), '') AS correo_n,
         NULLIF(regexp_replace(coalesce(celular, ''), '\D', '', 'g'), '') AS cel_n,
         lower(regexp_replace(translate(btrim(nombre_completo), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '\s+', ' ', 'g')) AS nombre_n
    FROM guardians
),
g_email AS (
  SELECT g.tenant_id, g.id, v.e AS email_n
    FROM g CROSS JOIN LATERAL (VALUES (g.email_n), (g.correo_n)) AS v(e)
   WHERE v.e IS NOT NULL
),
dup_curp AS (
  SELECT tenant_id, curp_n, count(*) AS n FROM s WHERE curp_n IS NOT NULL GROUP BY tenant_id, curp_n HAVING count(*) > 1
),
dup_alumno_nombre AS (
  SELECT tenant_id, campus_id, nombre_n, count(*) AS n FROM s WHERE nombre_n <> '' GROUP BY tenant_id, campus_id, nombre_n HAVING count(*) > 1
),
dup_correo AS (
  SELECT tenant_id, email_n, count(DISTINCT id) AS n FROM g_email GROUP BY tenant_id, email_n HAVING count(DISTINCT id) > 1
),
dup_nombre_cel AS (
  SELECT tenant_id, nombre_n, cel_n, count(*) AS n FROM g WHERE cel_n IS NOT NULL AND nombre_n <> '' GROUP BY tenant_id, nombre_n, cel_n HAVING count(*) > 1
),
dup_tutor_nombre AS (
  SELECT tenant_id, campus_id, nombre_n, count(*) AS n
    FROM g WHERE email_n IS NULL AND correo_n IS NULL AND cel_n IS NULL AND nombre_n <> ''
   GROUP BY tenant_id, campus_id, nombre_n HAVING count(*) > 1
)
SELECT '01 alumnos totales' AS metrica, count(*)::bigint AS valor FROM s
UNION ALL SELECT '02 alumnos con CURP', count(curp_n) FROM s
UNION ALL SELECT '03 alumnos: CURP repetida (grupos)', count(*) FROM dup_curp
UNION ALL SELECT '04 alumnos: registros dentro de esos grupos', coalesce(sum(n), 0) FROM dup_curp
UNION ALL SELECT '05 alumnos: mismo nombre en el campus (grupos)', count(*) FROM dup_alumno_nombre
UNION ALL SELECT '06 alumnos: registros dentro de esos grupos', coalesce(sum(n), 0) FROM dup_alumno_nombre
UNION ALL SELECT '07 tutores totales', count(*) FROM g
UNION ALL SELECT '08 tutores con correo', count(*) FROM g WHERE email_n IS NOT NULL OR correo_n IS NOT NULL
UNION ALL SELECT '09 tutores: correo repetido (grupos)', count(*) FROM dup_correo
UNION ALL SELECT '10 tutores: registros dentro de esos grupos', coalesce(sum(n), 0) FROM dup_correo
UNION ALL SELECT '11 tutores: mismo nombre y celular (grupos)', count(*) FROM dup_nombre_cel
UNION ALL SELECT '12 tutores: sin correo ni celular y mismo nombre en el campus (grupos)', count(*) FROM dup_tutor_nombre
ORDER BY 1;

-- 2. DETALLE: un renglón por grupo repetido, con los ids para decidir cuál conservar. Sin datos personales.
WITH s AS (
  SELECT id, tenant_id, campus_id,
         NULLIF(upper(btrim(curp)), '') AS curp_n,
         lower(regexp_replace(translate(btrim(nombre_completo), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '\s+', ' ', 'g')) AS nombre_n
    FROM students
),
g AS (
  SELECT id, tenant_id, campus_id,
         NULLIF(lower(btrim(email)), '') AS email_n,
         NULLIF(lower(btrim(correo_institucional_familiar)), '') AS correo_n,
         NULLIF(regexp_replace(coalesce(celular, ''), '\D', '', 'g'), '') AS cel_n,
         lower(regexp_replace(translate(btrim(nombre_completo), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun'), '\s+', ' ', 'g')) AS nombre_n
    FROM guardians
),
g_email AS (
  SELECT g.tenant_id, g.id, v.e AS email_n
    FROM g CROSS JOIN LATERAL (VALUES (g.email_n), (g.correo_n)) AS v(e)
   WHERE v.e IS NOT NULL
)
SELECT 'alumno_curp' AS tipo, tenant_id, NULL::int AS campus_id, array_agg(id ORDER BY id) AS ids
  FROM s WHERE curp_n IS NOT NULL GROUP BY tenant_id, curp_n HAVING count(*) > 1
UNION ALL
SELECT 'alumno_nombre_campus', tenant_id, campus_id, array_agg(id ORDER BY id)
  FROM s WHERE nombre_n <> '' GROUP BY tenant_id, campus_id, nombre_n HAVING count(*) > 1
UNION ALL
SELECT 'tutor_correo', tenant_id, NULL, array_agg(DISTINCT id ORDER BY id)
  FROM g_email GROUP BY tenant_id, email_n HAVING count(DISTINCT id) > 1
UNION ALL
SELECT 'tutor_nombre_celular', tenant_id, NULL, array_agg(id ORDER BY id)
  FROM g WHERE cel_n IS NOT NULL AND nombre_n <> '' GROUP BY tenant_id, nombre_n, cel_n HAVING count(*) > 1
UNION ALL
SELECT 'tutor_nombre_campus', tenant_id, campus_id, array_agg(id ORDER BY id)
  FROM g WHERE email_n IS NULL AND correo_n IS NULL AND cel_n IS NULL AND nombre_n <> ''
 GROUP BY tenant_id, campus_id, nombre_n HAVING count(*) > 1
ORDER BY 1, 2, 3, 4;

-- 3. CORREOS COMPARTIDOS: ¿son el padre y la madre de un mismo alumno (legítimo) o un tutor registrado dos veces?
--    comparten_alumno = true cuando al menos dos de los tutores del grupo están vinculados al mismo alumno.
--    La clave es un hash del correo: no se muestra la dirección.
WITH g_email AS (
  SELECT g.tenant_id, g.id,
         v.e AS email_n
    FROM guardians g
    CROSS JOIN LATERAL (VALUES (NULLIF(lower(btrim(g.email)), ''), 1), (NULLIF(lower(btrim(g.correo_institucional_familiar)), ''), 2)) AS v(e, orden)
   WHERE v.e IS NOT NULL
),
grp AS (
  SELECT tenant_id, md5(email_n) AS clave, array_agg(DISTINCT id ORDER BY id) AS ids
    FROM g_email GROUP BY tenant_id, email_n HAVING count(DISTINCT id) > 1
)
SELECT tenant_id, clave, ids,
       EXISTS (
         SELECT 1
           FROM student_guardian a
           JOIN student_guardian b ON b.student_id = a.student_id AND b.guardian_id > a.guardian_id
          WHERE a.guardian_id = ANY (grp.ids) AND b.guardian_id = ANY (grp.ids)
       ) AS comparten_alumno
  FROM grp
 ORDER BY tenant_id, ids;

ROLLBACK;
