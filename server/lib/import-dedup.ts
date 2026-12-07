/**
 * Criterio único para decidir si una fila importada ya existe. Es conservador a propósito: ante la duda se omite
 * la fila y se informa, porque un duplicado en la base es mucho más difícil de limpiar que una fila omitida.
 * Funciones puras: las rutas cargan los registros existentes de la escuela y consultan estos índices.
 */

/** Nombre comparable: sin mayúsculas, acentos ni espacios repetidos (mismo criterio que el puente con el Dashboard). */
export const normName = (v: unknown): string =>
  (typeof v === "string" ? v : "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

const normCurp = (v: unknown): string => (typeof v === "string" ? v : "").trim().toUpperCase();
const normText = (v: unknown): string => (typeof v === "string" ? v : "").trim().toLowerCase();
const normPhone = (v: unknown): string => (typeof v === "string" ? v : "").replace(/\D/g, "");

export type DuplicateOrigin = "base" | "archivo";
export interface DuplicateMatch { id: number | null; razon: string; origen: DuplicateOrigin }

export interface StudentIdentity { campus_id: number | null; nombre_completo: string; curp?: string | null }
export interface ExistingStudent extends StudentIdentity { id: number }

/** Alumnos: misma CURP en cualquier campus de la escuela, o mismo nombre dentro del campus. */
export class StudentIdentityIndex {
  private byCurp = new Map<string, { id: number | null; origen: DuplicateOrigin }>();
  private byName = new Map<string, { id: number | null; origen: DuplicateOrigin }>();

  constructor(existing: ExistingStudent[]) {
    for (const s of existing) this.put(s, s.id, "base");
  }

  private put(s: StudentIdentity, id: number | null, origen: DuplicateOrigin) {
    const curp = normCurp(s.curp);
    if (curp && !this.byCurp.has(curp)) this.byCurp.set(curp, { id, origen });
    const name = normName(s.nombre_completo);
    const key = `${name}|${s.campus_id ?? ""}`;
    if (name && !this.byName.has(key)) this.byName.set(key, { id, origen });
  }

  find(s: StudentIdentity): DuplicateMatch | null {
    const curp = normCurp(s.curp);
    if (curp) {
      const hit = this.byCurp.get(curp);
      if (hit) return { ...hit, razon: "curp" };
    }
    const name = normName(s.nombre_completo);
    if (name) {
      const hit = this.byName.get(`${name}|${s.campus_id ?? ""}`);
      if (hit) return { ...hit, razon: "nombre" };
    }
    return null;
  }

  /** Registra una fila recién insertada para detectar repetidos dentro del mismo archivo. */
  add(s: StudentIdentity, id: number | null) { this.put(s, id, "archivo"); }
}

export interface GuardianIdentity {
  campus_id: number | null;
  nombre_completo: string;
  email?: string | null;
  correo_institucional_familiar?: string | null;
  celular?: string | null;
}
export interface ExistingGuardian extends GuardianIdentity { id: number }

/**
 * Tutores: mismo correo (en cualquiera de las dos columnas) en la escuela; mismo nombre y celular en la escuela;
 * y, si la fila no trae correo ni celular, mismo nombre dentro del campus.
 */
export class GuardianIdentityIndex {
  private byEmail = new Map<string, { id: number | null; origen: DuplicateOrigin }>();
  private byNamePhone = new Map<string, { id: number | null; origen: DuplicateOrigin }>();
  private byNameCampus = new Map<string, { id: number | null; origen: DuplicateOrigin }>();

  constructor(existing: ExistingGuardian[]) {
    for (const g of existing) this.put(g, g.id, "base");
  }

  private put(g: GuardianIdentity, id: number | null, origen: DuplicateOrigin) {
    const hit = { id, origen };
    for (const e of [normText(g.email), normText(g.correo_institucional_familiar)]) {
      if (e && !this.byEmail.has(e)) this.byEmail.set(e, hit);
    }
    const name = normName(g.nombre_completo);
    const phone = normPhone(g.celular);
    if (name && phone && !this.byNamePhone.has(`${name}|${phone}`)) this.byNamePhone.set(`${name}|${phone}`, hit);
    const key = `${name}|${g.campus_id ?? ""}`;
    if (name && !this.byNameCampus.has(key)) this.byNameCampus.set(key, hit);
  }

  find(g: GuardianIdentity): DuplicateMatch | null {
    const email = normText(g.email) || normText(g.correo_institucional_familiar);
    if (email) {
      const hit = this.byEmail.get(email);
      if (hit) return { ...hit, razon: "correo" };
    }
    const name = normName(g.nombre_completo);
    const phone = normPhone(g.celular);
    if (name && phone) {
      const hit = this.byNamePhone.get(`${name}|${phone}`);
      if (hit) return { ...hit, razon: "nombre y celular" };
    }
    if (name && !email && !phone) {
      const hit = this.byNameCampus.get(`${name}|${g.campus_id ?? ""}`);
      if (hit) return { ...hit, razon: "nombre en el campus" };
    }
    return null;
  }

  add(g: GuardianIdentity, id: number | null) { this.put(g, id, "archivo"); }
}

/** Texto para el reporte de filas omitidas. */
export function describeDuplicate(m: DuplicateMatch, tipo: "alumno" | "tutor"): string {
  if (m.origen === "archivo") return `repetido dentro del archivo (misma ${m.razon})`;
  const donde = m.razon === "curp" ? "la CURP ya pertenece a un alumno registrado"
    : m.razon === "correo" ? "el correo ya pertenece a un tutor registrado"
    : m.razon === "nombre y celular" ? "ya existe un tutor con el mismo nombre y celular"
    : tipo === "alumno" ? "ya existe un alumno con el mismo nombre en este campus"
    : "ya existe un tutor con el mismo nombre en este campus y la fila no trae correo ni celular";
  return `${donde}${m.id != null ? ` (id ${m.id})` : ""}`;
}
