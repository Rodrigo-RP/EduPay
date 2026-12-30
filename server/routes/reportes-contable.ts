import { schoolDateSQL } from "@shared/school-date";

import { Express } from "express";
import { pool }    from "../db";
import { authenticateToken, hasPermissionForUser } from "./shared";
import { MODULES, ACTIONS } from "../../shared/permissions";
import {
  exportReport,
  contentTypeFor,
  filenameFor,
} from "../lib/report-exporter";

// ── Tipos internos ─────────────────────────────────────────────────────────────

interface ContableFilters {
  ciclo?:   string;   // e.g. "2025-2026"
  periodo?: string;   // e.g. "2025-06" (YYYY-MM)
}

interface ContableRow {
  mes:              Date | string;
  total_pagos:      number;
  ingreso_centavos: number;
  total_cfdis:      number;
}

// ── Query compartida ───────────────────────────────────────────────────────────

export async function fetchContableData(
  campusId: number,
  tenantId: number,
  filters: ContableFilters,
): Promise<ContableRow[]> {
  // FIS-11: solo pagos exitosos y de la escuela de la sesión (antes sumaba pendientes, fallidos y reversados).
  const params: (string | number)[] = [campusId, tenantId];
  const where: string[] = [
    "s.campus_id=$1",
    "s.tenant_id=$2",
    "p.tenant_id=$2",
    "c.tenant_id=$2",
    "p.estado='exitoso'",
  ];

  // Filtro ciclo escolar (sobre charges)
  if (filters.ciclo) {
    params.push(filters.ciclo);
    where.push(`c.ciclo_escolar = $${params.length}`);
  }

  // Filtro periodo YYYY-MM (sobre payments.created_at)
  // Bug histórico: la versión R9 recibía este parámetro pero no lo usaba en SQL.
  let limitClause = "LIMIT 12"; // comportamiento por defecto sin filtro de periodo
  if (filters.periodo) {
    params.push(`${filters.periodo}-01`);
    where.push(
      `DATE_TRUNC('month', ${schoolDateSQL("p.created_at")}::timestamp) = DATE_TRUNC('month', $${params.length}::date::timestamp)`,
    );
    limitClause = ""; // con filtro de mes no se aplica el LIMIT
  }

  const whereClause = `WHERE ${where.join(" AND ")}`;

  const result = await pool.query(
    `SELECT DATE_TRUNC('month', ${schoolDateSQL("p.created_at")}::timestamp)  AS mes,
            COUNT(*)                            AS total_pagos,
            COALESCE(SUM(p.monto_centavos), 0) AS ingreso_centavos,
            COUNT(i.id)                         AS total_cfdis
     FROM   payments p
     JOIN   charges  c ON c.id  = p.charge_id
     JOIN   students s ON s.id  = c.student_id
     LEFT JOIN invoices i ON i.payment_id = p.id
     ${whereClause}
     GROUP BY DATE_TRUNC('month', ${schoolDateSQL("p.created_at")}::timestamp)
     ORDER BY mes DESC
     ${limitClause}`,
    params,
  );

  return result.rows.map((r: any) => ({
    mes:              r.mes,
    total_pagos:      Number(r.total_pagos),
    ingreso_centavos: Number(r.ingreso_centavos),
    total_cfdis:      Number(r.total_cfdis),
  }));
}

const PERIODO_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;
const CICLO_VALIDO = /^\d{4}-\d{4}$/;

/** Devuelve el mensaje de error si algún filtro no tiene el formato esperado. */
function filtrosInvalidos(ciclo: unknown, periodo: unknown): string | null {
  if (ciclo !== undefined && !(typeof ciclo === "string" && CICLO_VALIDO.test(ciclo))) {
    return "ciclo debe tener el formato AAAA-AAAA";
  }
  if (periodo !== undefined && !(typeof periodo === "string" && PERIODO_VALIDO.test(periodo))) {
    return "periodo debe tener el formato AAAA-MM";
  }
  return null;
}

// ── Registro de rutas ──────────────────────────────────────────────────────────

export function registerReportesContableRoutes(app: Express): void {

  // ── GET /api/reportes/contable ─────────────────────────────────────────────
  app.get("/api/reportes/contable", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      if (!hasPermissionForUser(user, MODULES.FISCAL, ACTIONS.READ)) {
        return res
          .status(403)
          .json({ message: "Sin permisos para acceder a información fiscal" });
      }

      const campusId = user.campus_id as number;
      const tenantId = user.tenant_id as number;
      if (!campusId || !tenantId) return res.status(403).json({ message: "Campus y tenant requeridos" });
      const { ciclo, periodo } = req.query as {
        ciclo?:   string;
        periodo?: string;
      };
      const invalido = filtrosInvalidos(ciclo, periodo);
      if (invalido) return res.status(400).json({ message: invalido });

      const reportes = await fetchContableData(campusId, tenantId, { ciclo, periodo });

      return res.json({
        reportes,
        filters: {
          ciclo:   ciclo   ?? null,
          periodo: periodo ?? null,
        },
      });
    } catch (err: any) {
      console.error("[RPT-06 GET /api/reportes/contable]", err.message);
      return res.status(500).json({ message: "Error interno del servidor" });
    }
  });

  // ── POST /api/reportes/contable/exportar ───────────────────────────────────
  app.post("/api/reportes/contable/exportar", authenticateToken, async (req, res) => {
    try {
      const user = (req as any).user;
      if (!hasPermissionForUser(user, MODULES.REPORTS, ACTIONS.EXPORT)) {
        return res
          .status(403)
          .json({ message: "Sin permisos para exportar reportes" });
      }
      // Q-58: exportar exige también el permiso de consulta de este reporte (antes exportaba lo que no podía ver).
      if (!hasPermissionForUser(user, MODULES.FISCAL, ACTIONS.READ)) {
        return res.status(403).json({ message: "Sin permisos para exportar el reporte contable" });
      }

      const campusId = user.campus_id as number;
      const tenantId = user.tenant_id as number;
      if (!campusId || !tenantId) return res.status(403).json({ message: "Campus y tenant requeridos" });
      const { formato = "excel", ciclo, periodo } = req.body as {
        formato?: "excel" | "pdf";
        ciclo?:   string;
        periodo?: string;
      };

      if (formato !== "excel" && formato !== "pdf") {
        return res
          .status(400)
          .json({ message: "Formato inválido. Use 'excel' o 'pdf'" });
      }

      const invalido = filtrosInvalidos(ciclo, periodo);
      if (invalido) return res.status(400).json({ message: invalido });

      const reportes = await fetchContableData(campusId, tenantId, { ciclo, periodo });

      const appliedFilters: Record<string, string> = {};
      if (ciclo)   appliedFilters["Ciclo"]   = ciclo;
      if (periodo) appliedFilters["Periodo"] = periodo;

      const subtitle =
        ciclo   ? `Ciclo ${ciclo}` :
        periodo ? `Periodo ${periodo}` :
                  "Últimos 12 meses";

      const buf = await exportReport({
        title:    "Reporte Contable / Fiscal",
        subtitle,
        columns: [
          { key: "mes",              header: "Mes",         format: "date",         width: 16 },
          { key: "total_pagos",      header: "Pagos",       format: "integer",      width: 12, align: "right" },
          { key: "ingreso_centavos", header: "Ingreso",     format: "currency_mxn", width: 18, align: "right" },
          { key: "total_cfdis",      header: "CFDIs",       format: "integer",      width: 12, align: "right" },
        ],
        rows:           reportes.map(row => ({ ...row })),
        appliedFilters,
        format:         formato,
        filename:       filenameFor("reporte-contable", formato),
        generatedBy:    user.email,
      });

      const fname = filenameFor("reporte-contable", formato);
      res.setHeader("Content-Type",        contentTypeFor(formato));
      res.setHeader("Content-Disposition", `attachment; filename="${fname}"`);
      return res.send(buf);
    } catch (err: any) {
      console.error("[RPT-06 POST /api/reportes/contable/exportar]", err.message);
      return res.status(500).json({ message: "Error interno del servidor" });
    }
  });
}
