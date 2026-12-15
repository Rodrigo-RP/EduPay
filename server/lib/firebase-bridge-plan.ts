/**
 * Plan de sincronización Firebase → EduPay (puente `puenteEduPayLectura` del Dashboard).
 *
 * Lógica pura: recibe la proyección del puente y una foto del estado local, y devuelve qué crear, qué
 * actualizar y qué se omitió. No toca la base ni la red. Reglas (docs/SINCRONIZACION-DASHBOARD.md):
 *  - Clave de enlace: `uid` de Firebase, nunca correo ni CURP. Nada se vincula por correo.
 *  - Solo tutores con rol "Padre de familia" que declaran al alumno (lado del tutor); lo demás se omite.
 *  - Un alumno cuyo nivel no tiene campus en `firebase_campus_map` se omite, junto con sus vínculos.
 *  - Nunca borra nada ni toca dinero: bajas y vínculos que desaparecen solo se reportan.
 *  - No decide al responsable de pago: los vínculos nuevos nacen con el valor por defecto de la tabla y, si el
 *    alumno tiene varios tutores, se cuenta para que la escuela lo marque. Un vínculo existente no se modifica.
 *  - El saldo de Firebase no existe en la proyección y no se copia.
 */
import { PARENT_ROLE } from "./firebase-parent-match";
import { CURP_RE } from "./validators";
import { isValidEmail } from "./password-policy";
import { isStaffExcludedFromCandidates } from "./staff-exclusions";

export interface BridgeStudent {
  uid: string;
  estado: "activo" | "baja";
  idEscuela: string | null;
  nivel: string | null;
  grado: string | null;
  grupo: string | null;
  turno: string | null;
  nombre: string | null;
  primerApellido: string | null;
  segundoApellido: string | null;
  /** Datos personales opcionales: solo llenan campos vacíos de EduPay, nunca los pisan. */
  curp?: string | null;
  fechaNacimiento?: string | null;
  correoInstitucional?: string | null;
}

export interface BridgeTutor {
  uid: string;
  estado: "activo" | "baja";
  rol: string | null;
  idEscuela: string | null;
  nombre: string | null;
  primerApellido: string | null;
  segundoApellido: string | null;
  email: string | null;
  telefono: string | null;
  telefonoCasa: string | null;
  /** Opcionales: el Dashboard manda sobre estos datos del tutor (ver docs/PUENTE-DATOS-TUTOR.md). */
  curp?: string | null;
  /** padre, madre u otro (también se acepta tutor, que equivale a otro). */
  tipoTutor?: string | null;
}

/** Personal del Dashboard. Solo se propone como candidato; nunca recibe acceso ni rol desde aquí. */
export interface BridgeStaff {
  uid: string;
  estado: "activo" | "baja";
  /** Rol del Dashboard (Director, Coordinador, Administrativo…): solo referencia. */
  rol: string | null;
  /** Departamento ("Director General" es el departamento de un Director, no un rol). Opcional: solo referencia. */
  departamento?: string | null;
  idEscuela: string | null;
  nombre: string | null;
  primerApellido: string | null;
  segundoApellido: string | null;
  email: string | null;
  registroSep: Array<{ clave: string | null; nivel: string | null }> | null;
}

export interface BridgeLink {
  tutorUid: string;
  alumnoUid: string;
  declaradoPorTutor: boolean;
  declaradoPorAlumno: boolean;
}

export interface BridgePayload {
  generadoEn: string;
  escuelas: string[];
  alumnos: BridgeStudent[];
  tutores: BridgeTutor[];
  vinculos: BridgeLink[];
  /** Opcional: un Dashboard que aún no envía personal no rompe la sincronización. */
  personal?: BridgeStaff[];
}

export interface LocalStudent {
  studentId: number;
  campusId: number | null;
  nivel: string | null;
  grado: string | null;
  grupo: string | null;
  turno: string | null;
  status: string | null;
  familyId: number | null;
  curp?: string | null;
  /** AAAA-MM-DD */
  fechaNacimiento?: string | null;
  correoInstitucional?: string | null;
}

export interface LocalState {
  tenantId: number;
  /** `tenants.firebase_id_escuela`; sin él no se sincroniza nada. */
  firebaseIdEscuela: string | null;
  /** Nivel (minúsculas) → campus, de `firebase_campus_map`. */
  campusByNivel: ReadonlyMap<string, number>;
  /** uid → alumno ya enlazado (`firebase_students`). */
  studentByUid: ReadonlyMap<string, LocalStudent>;
  /** uid → tutor ya enlazado (`external_identities`, proveedor firebase). `current` trae sus datos actuales para comparar. */
  guardianByUid: ReadonlyMap<string, { guardianId: number; email: string | null; current?: LocalGuardianData }>;
  /** CURP (mayúsculas) → tutor que la tiene, para no duplicarla. Opcional. */
  guardianCurpOwners?: ReadonlyMap<string, number>;
  /** Correo (minúsculas) → tutor que lo tiene, para no duplicarlo. Opcional. */
  guardianEmailOwners?: ReadonlyMap<string, number>;
  /** Pares `studentId:guardianId` que ya existen en `student_guardian`. */
  existingLinks: ReadonlySet<string>;
  /** Alumnos locales sin enlace de Firebase, por nombre normalizado + campus (para no duplicar altas manuales). */
  unlinkedStudentKeys: ReadonlySet<string>;
  /** Correos (minúsculas) de tutores locales sin identidad de Firebase (para no duplicar altas manuales). */
  unlinkedGuardianEmails: ReadonlySet<string>;
  /** uid → candidato de personal ya guardado (`firebase_staff_candidates`). */
  staffByUid: ReadonlyMap<string, LocalStaffCandidate>;
  /**
   * uid → usuario de EduPay vinculado a esa persona (`external_identities.user_id`). Sirve para desactivar al usuario
   * cuando el Dashboard declara EXPLÍCITAMENTE la baja. Opcional: sin él, la sincronización no desactiva a nadie.
   */
  linkedStaffUsers?: ReadonlyMap<string, LocalLinkedUser>;
}

/** Datos del tutor en EduPay que el Dashboard maneja; se comparan con el puente para decidir si se actualizan. */
export interface LocalGuardianData {
  tipoGuardian: string | null;
  nombres: string | null;
  apellidoPaterno: string | null;
  apellidoMaterno: string | null;
  curp: string | null;
  celular: string | null;
  /** Celular distinto que trajo el Dashboard en una sincronización anterior y que la escuela aún no resuelve. */
  celularDashboard?: string | null;
  telefonoCasa: string | null;
}

export interface LocalLinkedUser {
  userId: number;
  role: string;
  isActive: boolean;
  isSuperAdmin: boolean;
}

/** Usuario de EduPay que se desactivará porque el Dashboard declaró la baja o la cuenta deshabilitada. */
export interface UserDeactivation {
  uid: string;
  userId: number;
  role: string;
  motivo: "baja_en_dashboard";
}

/**
 * Límites por corrida contra un Dashboard que devuelva datos anómalos. Si se superan, la corrida automática se aborta
 * y la aplica una persona (`--allow-mass-changes`). Más de `max(MIN, ratio × base)` cambios supera el límite.
 */
export const GUARD_MIN_STUDENTS_BAJA = 5;
export const GUARD_STUDENTS_BAJA_RATIO = 0.1;
export const GUARD_MIN_USERS_DEACTIVATED = 2;
export const GUARD_USERS_DEACTIVATED_RATIO = 0.2;

export interface SyncGuards {
  ok: boolean;
  violations: string[];
  studentsToBaja: number;
  studentsBajaLimit: number;
  usersToDeactivate: number;
  usersDeactivationLimit: number;
}

export function evaluateGuards(input: { studentsToBaja: number; activeStudents: number; usersToDeactivate: number; activeLinkedUsers: number }): SyncGuards {
  const studentsBajaLimit = Math.max(GUARD_MIN_STUDENTS_BAJA, Math.ceil(GUARD_STUDENTS_BAJA_RATIO * input.activeStudents));
  const usersDeactivationLimit = Math.max(GUARD_MIN_USERS_DEACTIVATED, Math.ceil(GUARD_USERS_DEACTIVATED_RATIO * input.activeLinkedUsers));
  const violations: string[] = [];
  if (input.studentsToBaja > studentsBajaLimit) {
    violations.push(`${input.studentsToBaja} alumnos pasarían a baja en una sola corrida (límite ${studentsBajaLimit}).`);
  }
  if (input.usersToDeactivate > usersDeactivationLimit) {
    violations.push(`${input.usersToDeactivate} usuarios se desactivarían en una sola corrida (límite ${usersDeactivationLimit}).`);
  }
  return {
    ok: violations.length === 0, violations,
    studentsToBaja: input.studentsToBaja, studentsBajaLimit,
    usersToDeactivate: input.usersToDeactivate, usersDeactivationLimit,
  };
}

export interface LocalStaffCandidate {
  nombreCompleto: string;
  email: string | null;
  rolDashboard: string | null;
  departamento: string | null;
  registroSep: Array<{ clave: string; nivel: string | null }>;
  estado: string;
}

export interface StaffCandidateUpsert {
  uid: string;
  nombre_completo: string;
  email: string | null;
  rol_dashboard: string | null;
  departamento: string | null;
  registro_sep: Array<{ clave: string; nivel: string | null }>;
  estado: "activo" | "baja";
  isNew: boolean;
}

export interface StudentCreate {
  uid: string;
  nombres: string;
  apellido_paterno: string | null;
  apellido_materno: string | null;
  nombre_completo: string;
  nivel_escolar: string;
  grado: string | null;
  grupo: string | null;
  turno: string | null;
  campus_id: number;
  status: "activo" | "baja";
  curp?: string | null;
  fecha_nacimiento?: string | null;
  correo_institucional?: string | null;
  /** Familia existente a la que se une, o clave de una familia nueva del mismo plan. */
  family: { existingId: number } | { newKey: string };
}

export interface StudentUpdate {
  studentId: number;
  uid: string;
  fields: Partial<{ nivel_escolar: string; grado: string | null; grupo: string | null; turno: string | null; campus_id: number; status: string;
    curp: string; fecha_nacimiento: string; correo_institucional: string }>;
}

export interface GuardianCreate {
  uid: string;
  nombres: string;
  apellido_paterno: string | null;
  apellido_materno: string | null;
  nombre_completo: string;
  email: string;
  celular: string | null;
  telefono_casa_oficina: string | null;
  campus_id: number;
  /** La identidad (firebase, uid) ya existe ligada a un usuario del sistema (personal que también es padre): se completa con este tutor en vez de crear otra. */
  existingUserIdentity?: boolean;
  /** Solo si el Dashboard la envía y es válida. */
  curp?: string;
  /** Solo si el Dashboard lo envía y es válido; sin él se crea como 'tutor'. */
  tipo_guardian?: string;
}

/** Cambios que el Dashboard impone a un tutor ya enlazado. Solo trae los campos cuyo valor del Dashboard es distinto y no está vacío. */
export interface GuardianUpdate {
  guardianId: number;
  uid: string;
  fields: Partial<{ nombres: string; apellido_paterno: string; apellido_materno: string; nombre_completo: string; curp: string;
    celular: string; celular_dashboard: string | null; telefono_casa_oficina: string; email: string; tipo_guardian: string }>;
}

export interface NewFamily {
  key: string;
  nombre: string;
  campus_id: number;
  /** uid del tutor principal (el primero por uid). */
  principalGuardianUid: string | null;
}

export interface SyncReport {
  generadoEn: string;
  studentsToCreate: number;
  studentsToUpdate: number;
  studentsBaja: number;
  /** Alumnos existentes a los que se les llenarán CURP, fecha de nacimiento o correo institucional que hoy están vacíos en EduPay. */
  studentsPersonalDataToFill: number;
  guardiansToCreate: number;
  /** Tutores ya enlazados cuyos datos del Dashboard (nombre, CURP, correo, teléfonos, tipo) difieren de EduPay: el Dashboard manda. */
  guardiansToUpdate: number;
  linksToCreate: number;
  familiesToCreate: number;
  alumnosConVariosTutores: number;
  staffToCreate: number;
  staffToUpdate: number;
  /** Usuarios de EduPay que se desactivan por una baja o cuenta deshabilitada declarada por el Dashboard. */
  usersToDeactivate: number;
  /** Límites por corrida; si `guards.ok` es falso, una corrida automática se aborta. */
  guards: SyncGuards;
  skipped: Record<SkipReason, number>;
  /** Cosas que alguien debe revisar; nunca se corrigen solas. */
  warnings: Record<WarningKey, number>;
}

export type SkipReason =
  | "escuela_no_habilitada"
  | "alumno_sin_escuela"
  | "alumno_sin_nombre"
  | "nivel_sin_campus"
  | "alumno_posible_duplicado"
  | "tutor_rol_no_permitido"
  | "tutor_sin_correo"
  | "tutor_posible_duplicado"
  | "tutor_sin_alumnos_validos"
  | "vinculo_no_declarado_por_tutor"
  | "vinculo_sin_alumno_o_tutor"
  | "personal_sin_nombre"
  | "personal_es_tutor"
  | "personal_baja_sin_registro_local"
  | "personal_departamento_excluido";

export type WarningKey =
  | "personalLocalAusenteEnPuente"
  | "vinculosLocalesAusentesEnPuente"
  | "alumnosLocalesAusentesEnPuente"
  | "correoDeTutorCambio"
  | "alumnosNuevosEnBaja"
  | "telefonoOmitidoPorLargo"
  /** El Dashboard envía un dato personal del alumno con formato inválido: se ignora y se cuenta. */
  | "curpInvalidaEnPuente"
  | "fechaNacimientoInvalidaEnPuente"
  | "correoInstitucionalInvalidoEnPuente"
  /** El alumno ya tiene ese dato en EduPay y es distinto al del Dashboard: no se pisa; alguien decide. */
  | "datoPersonalDistinto"
  /** Persona del personal (usuario de EduPay) que el Dashboard también lista como padre: se le crea el tutor y se completa su identidad. Informativo. */
  | "tutorEsUsuarioDelSistema"
  /** El Dashboard trae un teléfono distinto al que EduPay ya tiene: se conserva el de EduPay y alguien decide cuál prefiere mantener. */
  | "telefonoTutorDistinto"
  /** CURP o tipo de tutor con formato inválido en el puente: se ignora y se cuenta. */
  | "curpTutorInvalidaEnPuente"
  | "tipoTutorInvalidoEnPuente"
  /** La CURP o el correo del Dashboard ya los tiene otro tutor de EduPay: no se aplica ese dato; alguien decide. */
  | "curpTutorEnUsoPorOtro"
  | "correoTutorEnUsoPorOtro"
  /** Un superadministrador de la plataforma figura de baja en el Dashboard: nunca se desactiva solo; lo decide una persona. */
  | "superadminEnBajaEnDashboard";

/** guardians.celular y guardians.telefono_casa_oficina son varchar(20). */
export const PHONE_MAX_LENGTH = 20;

/**
 * Uids de EduPay que el puente ya no trae. Solo se LISTAN para que alguien averigüe por qué faltan: nunca se borra ni se
 * desactiva nada por esta causa. Los conteos de `warnings` salen de estas mismas listas.
 */
export interface AbsentFromBridge {
  alumnos: string[];
  /** Pares alumno-tutor (uids) que EduPay tiene vinculados y que el puente ya no declara. */
  vinculos: Array<{ alumnoUid: string; tutorUid: string }>;
  personal: string[];
}

export interface SyncPlan {
  tenantId: number;
  studentCreates: StudentCreate[];
  studentUpdates: StudentUpdate[];
  guardianCreates: GuardianCreate[];
  guardianUpdates: GuardianUpdate[];
  families: NewFamily[];
  /** Alumno y tutor por uid; se resuelven a ids al aplicar. */
  links: Array<{ studentUid: string; guardianUid: string }>;
  /** Altas y cambios de candidatos de personal. Nunca crean usuarios ni vínculos. */
  staffUpserts: StaffCandidateUpsert[];
  /** Usuarios de EduPay a desactivar por baja explícita en el Dashboard (nunca superadmins, nunca por ausencia). */
  userDeactivations: UserDeactivation[];
  /** Lo que EduPay tiene y el puente ya no trae (solo informativo). */
  absent: AbsentFromBridge;
  report: SyncReport;
}

const clean = (v: string | null | undefined): string => (typeof v === "string" ? v.trim() : "");
const orNull = (v: string | null | undefined): string | null => clean(v) || null;
const norm = (v: string | null | undefined): string => clean(v).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

export const fullName = (n: { nombre?: string | null; primerApellido?: string | null; segundoApellido?: string | null }): string =>
  [n.nombre, n.primerApellido, n.segundoApellido].map(clean).filter(Boolean).join(" ");

/** Clave para detectar un alumno local equivalente: nombre completo normalizado + campus. */
export const studentKey = (nombreCompleto: string, campusId: number | null): string => `${norm(nombreCompleto)}|${campusId ?? ""}`;

const emptySkips = (): Record<SkipReason, number> => ({
  escuela_no_habilitada: 0, alumno_sin_escuela: 0, alumno_sin_nombre: 0, nivel_sin_campus: 0, alumno_posible_duplicado: 0,
  tutor_rol_no_permitido: 0, tutor_sin_correo: 0, tutor_posible_duplicado: 0, tutor_sin_alumnos_validos: 0,
  vinculo_no_declarado_por_tutor: 0, vinculo_sin_alumno_o_tutor: 0, personal_sin_nombre: 0, personal_es_tutor: 0, personal_baja_sin_registro_local: 0, personal_departamento_excluido: 0,
});

const emptyWarnings = (): Record<WarningKey, number> => ({
  vinculosLocalesAusentesEnPuente: 0, alumnosLocalesAusentesEnPuente: 0, correoDeTutorCambio: 0, alumnosNuevosEnBaja: 0,
  telefonoOmitidoPorLargo: 0, personalLocalAusenteEnPuente: 0, superadminEnBajaEnDashboard: 0,
  curpInvalidaEnPuente: 0, fechaNacimientoInvalidaEnPuente: 0, correoInstitucionalInvalidoEnPuente: 0, datoPersonalDistinto: 0, tutorEsUsuarioDelSistema: 0,
  telefonoTutorDistinto: 0, curpTutorInvalidaEnPuente: 0, tipoTutorInvalidoEnPuente: 0, curpTutorEnUsoPorOtro: 0, correoTutorEnUsoPorOtro: 0,
});

/** CURP con formato oficial, en mayúsculas; null si viene vacía o inválida (`invalid` distingue ambas). */
function readCurp(raw: string | null | undefined): { value: string | null; invalid: boolean } {
  const v = clean(raw).toUpperCase().replace(/\s+/g, "");
  if (!v) return { value: null, invalid: false };
  return CURP_RE.test(v) ? { value: v, invalid: false } : { value: null, invalid: true };
}

/** Fecha AAAA-MM-DD real (acepta una fecha con hora ISO y la recorta); null si viene vacía o inválida. */
function readBirthDate(raw: string | null | undefined): { value: string | null; invalid: boolean } {
  const v = clean(raw).slice(0, 10);
  if (!clean(raw)) return { value: null, invalid: false };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { value: null, invalid: true };
  const d = new Date(`${v}T00:00:00Z`);
  const ok = !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && d.getUTCFullYear() >= 1990 && d.getTime() <= Date.now();
  return ok ? { value: v, invalid: false } : { value: null, invalid: true };
}

/** Tipo de tutor del Dashboard → valor del formulario de EduPay (padre, madre u otro). 'tutor' equivale a otro. */
function readTipoTutor(raw: string | null | undefined): { value: "padre" | "madre" | "otro" | null; invalid: boolean } {
  const v = norm(raw);
  if (!v) return { value: null, invalid: false };
  if (v === "padre" || v === "madre") return { value: v, invalid: false };
  if (v === "otro" || v === "otra" || v === "tutor" || v === "tutora") return { value: "otro", invalid: false };
  return { value: null, invalid: true };
}

/** Últimos diez dígitos de un teléfono: sirve para no tratar +52 7757716625 y 7757716625 como valores distintos. */
const phoneDigits = (v: string | null | undefined): string => clean(v).replace(/\D/g, "").slice(-10);

function readEmail(raw: string | null | undefined): { value: string | null; invalid: boolean } {
  const v = clean(raw).toLowerCase();
  if (!v) return { value: null, invalid: false };
  return isValidEmail(v) ? { value: v, invalid: false } : { value: null, invalid: true };
}

/**
 * Clave de centro de trabajo (CCT) normalizada: sin prefijo "CCT", espacios ni signos, en mayúsculas y con la O
 * escrita como 0 donde el formato exige dígito (22PPR0186I = 2 dígitos, 3 letras, 4 dígitos, 1 letra).
 * Devuelve null si no tiene la forma de una clave.
 */
export function normalizeCct(raw: string | null | undefined): string | null {
  const s = clean(raw).toUpperCase().replace(/^CCT/, "").replace(/[^A-Z0-9]/g, "");
  if (s.length !== 10) return null;
  const digit = (c: string) => (c === "O" ? "0" : c);
  const out = digit(s[0]) + digit(s[1]) + s.slice(2, 5) + s.slice(5, 9).split("").map(digit).join("") + s[9];
  return /^\d{2}[A-Z]{3}\d{4}[A-Z]$/.test(out) ? out : null;
}

/** Datos personales del alumno que sí llegaron y pasan la validación; los inválidos se ignoran y se cuentan. */
function readPersonalData(s: BridgeStudent, warnings: Record<WarningKey, number>): { curp?: string; fecha_nacimiento?: string; correo_institucional?: string } {
  const out: { curp?: string; fecha_nacimiento?: string; correo_institucional?: string } = {};
  const curp = readCurp(s.curp); if (curp.invalid) warnings.curpInvalidaEnPuente++; else if (curp.value) out.curp = curp.value;
  const fecha = readBirthDate(s.fechaNacimiento); if (fecha.invalid) warnings.fechaNacimientoInvalidaEnPuente++; else if (fecha.value) out.fecha_nacimiento = fecha.value;
  const correo = readEmail(s.correoInstitucional); if (correo.invalid) warnings.correoInstitucionalInvalidoEnPuente++; else if (correo.value) out.correo_institucional = correo.value;
  return out;
}

const sameRegistro = (a: Array<{ clave: string; nivel: string | null }>, b: Array<{ clave: string; nivel: string | null }>) =>
  JSON.stringify(a) === JSON.stringify(b);

export function planFirebaseSync(payload: BridgePayload, local: LocalState): SyncPlan {
  const skipped = emptySkips();
  const warnings = emptyWarnings();
  const empty = (): SyncPlan => ({
    tenantId: local.tenantId, studentCreates: [], studentUpdates: [], guardianCreates: [], guardianUpdates: [], families: [], links: [], staffUpserts: [],
    userDeactivations: [], absent: { alumnos: [], vinculos: [], personal: [] },
    report: {
      generadoEn: payload.generadoEn, studentsToCreate: 0, studentsToUpdate: 0, studentsBaja: 0, studentsPersonalDataToFill: 0, guardiansToCreate: 0, guardiansToUpdate: 0,
      linksToCreate: 0, familiesToCreate: 0, alumnosConVariosTutores: 0, staffToCreate: 0, staffToUpdate: 0, usersToDeactivate: 0,
      guards: evaluateGuards({ studentsToBaja: 0, activeStudents: 0, usersToDeactivate: 0, activeLinkedUsers: 0 }),
      skipped, warnings,
    },
  });

  const staff = payload.personal ?? [];
  const school = clean(local.firebaseIdEscuela);
  if (!school || !payload.escuelas.includes(school)) {
    skipped.escuela_no_habilitada = payload.alumnos.length + payload.tutores.length + staff.length;
    return empty();
  }

  // 1. Alumnos aceptables: de esta escuela y con campus para su nivel.
  const acceptedStudents = new Map<string, { s: BridgeStudent; campusId: number }>();
  for (const s of payload.alumnos) {
    if (!clean(s.idEscuela)) { skipped.alumno_sin_escuela++; continue; }
    if (clean(s.idEscuela) !== school) { skipped.escuela_no_habilitada++; continue; }
    const campusId = local.campusByNivel.get(norm(s.nivel));
    if (campusId === undefined) { skipped.nivel_sin_campus++; continue; }
    acceptedStudents.set(s.uid, { s, campusId });
  }

  // 2. Tutores aceptables: rol permitido, de esta escuela y con correo (guardians.email es obligatorio).
  const acceptedTutors = new Map<string, BridgeTutor>();
  for (const t of payload.tutores) {
    if (clean(t.rol) !== PARENT_ROLE) { skipped.tutor_rol_no_permitido++; continue; }
    if (clean(t.idEscuela) !== school) { skipped.escuela_no_habilitada++; continue; }
    const linked = local.guardianByUid.get(t.uid);
    const email = clean(t.email).toLowerCase();
    if (linked && email && clean(linked.email).toLowerCase() !== email) warnings.correoDeTutorCambio++;
    if (!linked && !email) { skipped.tutor_sin_correo++; continue; }
    if (!linked && local.unlinkedGuardianEmails.has(email)) { skipped.tutor_posible_duplicado++; continue; }
    acceptedTutors.set(t.uid, t);
  }

  // 3. Vínculos aceptables: el tutor declara al alumno y ambos extremos pasaron los filtros.
  const links: Array<{ studentUid: string; guardianUid: string }> = [];
  for (const l of payload.vinculos) {
    if (!l.declaradoPorTutor) { skipped.vinculo_no_declarado_por_tutor++; continue; }
    if (!acceptedStudents.has(l.alumnoUid) || !acceptedTutors.has(l.tutorUid)) { skipped.vinculo_sin_alumno_o_tutor++; continue; }
    links.push({ studentUid: l.alumnoUid, guardianUid: l.tutorUid });
  }
  links.sort((a, b) => (a.studentUid + a.guardianUid).localeCompare(b.studentUid + b.guardianUid));

  // Un tutor sin ningún alumno válido no entra: no debe ver nada.
  const tutorsWithKids = new Set(links.map((l) => l.guardianUid));
  for (const uid of Array.from(acceptedTutors.keys())) {
    if (!tutorsWithKids.has(uid)) { acceptedTutors.delete(uid); skipped.tutor_sin_alumnos_validos++; }
  }

  // 4. Alumnos: altas y cambios. Se crean solo los que algún tutor elegible declara; el resto no tiene quién lo pague.
  const studentsWithTutor = new Set(links.map((l) => l.studentUid));
  const studentCreates: StudentCreate[] = [];
  const studentUpdates: StudentUpdate[] = [];
  const pendingCreates: Array<{ uid: string; create: Omit<StudentCreate, "family"> }> = [];
  for (const [uid, { s, campusId }] of Array.from(acceptedStudents).sort(([a], [b]) => a.localeCompare(b))) {
    const existing = local.studentByUid.get(uid);
    if (existing) {
      const fields: StudentUpdate["fields"] = {};
      const nivel = clean(s.nivel).toLowerCase();
      if (nivel && nivel !== clean(existing.nivel).toLowerCase()) fields.nivel_escolar = nivel;
      if (orNull(s.grado) !== orNull(existing.grado)) fields.grado = orNull(s.grado);
      if (orNull(s.grupo) !== orNull(existing.grupo)) fields.grupo = orNull(s.grupo);
      if (orNull(s.turno) !== orNull(existing.turno)) fields.turno = orNull(s.turno);
      if (existing.campusId !== campusId) fields.campus_id = campusId;
      // Solo cruza activo ↔ baja; un estado local manual (suspendido, egresado) no se pisa.
      if (s.estado === "baja" && existing.status === "activo") fields.status = "baja";
      if (s.estado === "activo" && existing.status === "baja") fields.status = "activo";
      // Datos personales: solo se llenan campos vacíos de EduPay. Si ya hay un valor distinto no se pisa; solo se cuenta.
      const personal = readPersonalData(s, warnings);
      const localData: Record<string, string | null | undefined> = {
        curp: existing.curp, fecha_nacimiento: existing.fechaNacimiento, correo_institucional: existing.correoInstitucional,
      };
      for (const key of ["curp", "fecha_nacimiento", "correo_institucional"] as const) {
        const incoming = personal[key];
        if (!incoming) continue;
        const current = clean(localData[key]);
        if (!current) fields[key] = incoming;
        else if (current.toLowerCase() !== incoming.toLowerCase()) warnings.datoPersonalDistinto++;
      }
      if (Object.keys(fields).length) studentUpdates.push({ studentId: existing.studentId, uid, fields });
      continue;
    }
    if (!studentsWithTutor.has(uid)) continue;
    const nombre = fullName(s);
    if (!clean(s.nombre) || !nombre) { skipped.alumno_sin_nombre++; continue; }
    if (local.unlinkedStudentKeys.has(studentKey(nombre, campusId))) { skipped.alumno_posible_duplicado++; continue; }
    if (s.estado === "baja") warnings.alumnosNuevosEnBaja++;
    pendingCreates.push({
      uid,
      create: {
        uid, nombres: clean(s.nombre), apellido_paterno: orNull(s.primerApellido), apellido_materno: orNull(s.segundoApellido),
        nombre_completo: nombre, nivel_escolar: clean(s.nivel).toLowerCase(), grado: orNull(s.grado), grupo: orNull(s.grupo),
        turno: orNull(s.turno), campus_id: campusId, status: s.estado,
        ...readPersonalData(s, warnings),
      },
    });
  }

  // Los vínculos hacia alumnos que no se pudieron crear (duplicado, sin nombre) no pasan.
  const creatable = new Set(pendingCreates.map((p) => p.uid));
  const effectiveLinks = links.filter((l) => local.studentByUid.has(l.studentUid) || creatable.has(l.studentUid));

  // 5. Familias: alumnos que comparten tutor van juntos (componentes conexos). Si alguno ya tiene familia, se unen a ella.
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while (parent.get(r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra < rb ? rb : ra, ra < rb ? ra : rb); };
  for (const l of effectiveLinks) { for (const n of [`s:${l.studentUid}`, `g:${l.guardianUid}`]) if (!parent.has(n)) parent.set(n, n); union(`s:${l.studentUid}`, `g:${l.guardianUid}`); }

  const componentFamily = new Map<string, number>(); // raíz → familia existente (la de menor id)
  for (const l of effectiveLinks) {
    const fam = local.studentByUid.get(l.studentUid)?.familyId;
    if (fam == null) continue;
    const root = find(`s:${l.studentUid}`);
    const cur = componentFamily.get(root);
    if (cur === undefined || fam < cur) componentFamily.set(root, fam);
  }

  const families: NewFamily[] = [];
  const newFamilyByRoot = new Map<string, string>();
  for (const p of pendingCreates) {
    const root = find(`s:${p.uid}`);
    const existingId = componentFamily.get(root);
    if (existingId !== undefined) { studentCreates.push({ ...p.create, family: { existingId } }); continue; }
    let key = newFamilyByRoot.get(root);
    if (!key) {
      key = `f${families.length + 1}`;
      newFamilyByRoot.set(root, key);
      const principal = effectiveLinks.filter((l) => find(`s:${l.studentUid}`) === root).map((l) => l.guardianUid).sort()[0] ?? null;
      const tutor = principal ? acceptedTutors.get(principal) : undefined;
      families.push({
        key, nombre: `Familia ${clean(tutor?.primerApellido) || clean(p.create.apellido_paterno) || p.create.nombres}`,
        campus_id: p.create.campus_id, principalGuardianUid: principal,
      });
    }
    studentCreates.push({ ...p.create, family: { newKey: key } });
  }

  // 6. Tutores: altas, y cambio de correo como aviso (el correo identifica notificaciones; no se pisa en silencio).
  const guardianCreates: GuardianCreate[] = [];
  for (const [uid, t] of Array.from(acceptedTutors).sort(([a], [b]) => a.localeCompare(b))) {
    if (local.guardianByUid.has(uid)) continue;
    const firstLink = effectiveLinks.find((l) => l.guardianUid === uid);
    const campusId = firstLink ? acceptedStudents.get(firstLink.studentUid)!.campusId : null;
    if (campusId === null) continue;
    const nombre = fullName(t);
    // Un teléfono que no cabe (p. ej. dos números en un solo campo) no debe tumbar toda la importación:
    // se omite ese dato, se cuenta en el reporte y el tutor se crea igual.
    const phone = (value: string | null | undefined): string | null => {
      const v = orNull(value);
      if (v !== null && v.length > PHONE_MAX_LENGTH) { warnings.telefonoOmitidoPorLargo++; return null; }
      return v;
    };
    const existingUserIdentity = local.linkedStaffUsers?.has(uid) === true;
    if (existingUserIdentity) warnings.tutorEsUsuarioDelSistema++;
    const curp = readCurp(t.curp);
    if (curp.invalid) warnings.curpTutorInvalidaEnPuente++;
    const curpOwner = curp.value ? local.guardianCurpOwners?.get(curp.value) : undefined;
    if (curpOwner !== undefined) warnings.curpTutorEnUsoPorOtro++;
    const tipo = readTipoTutor(t.tipoTutor);
    if (tipo.invalid) warnings.tipoTutorInvalidoEnPuente++;
    guardianCreates.push({
      uid, nombres: clean(t.nombre) || nombre, apellido_paterno: orNull(t.primerApellido), apellido_materno: orNull(t.segundoApellido),
      nombre_completo: nombre || clean(t.email), email: clean(t.email).toLowerCase(), celular: phone(t.telefono),
      telefono_casa_oficina: phone(t.telefonoCasa), campus_id: campusId,
      ...(existingUserIdentity ? { existingUserIdentity: true } : {}),
      ...(curp.value && curpOwner === undefined ? { curp: curp.value } : {}),
      ...(tipo.value ? { tipo_guardian: tipo.value } : {}),
    });
  }

  // 6b. Tutores ya enlazados: el Dashboard MANDA sobre nombre, CURP, correo y tipo (los teléfonos solo se llenan si están vacíos). Solo se aplica un valor del
  //     Dashboard que no esté vacío y sea distinto (un dato ausente en el Dashboard no borra el de EduPay). Si la CURP o el
  //     correo ya los tiene otro tutor de EduPay, ese dato no se aplica y se cuenta. Los datos que el Dashboard no tiene
  //     (RFC, domicilio, contacto de emergencia) nunca se tocan.
  const guardianUpdates: GuardianUpdate[] = [];
  for (const [uid, t] of Array.from(acceptedTutors).sort(([a], [b]) => a.localeCompare(b))) {
    const linked = local.guardianByUid.get(uid);
    const cur = linked?.current;
    if (!linked || !cur) continue;
    const fields: GuardianUpdate["fields"] = {};
    const nombres = clean(t.nombre);
    const paterno = clean(t.primerApellido);
    const materno = clean(t.segundoApellido);
    if (nombres && nombres !== clean(cur.nombres)) fields.nombres = nombres;
    if (paterno && paterno !== clean(cur.apellidoPaterno)) fields.apellido_paterno = paterno;
    if (materno && materno !== clean(cur.apellidoMaterno)) fields.apellido_materno = materno;
    if (fields.nombres || fields.apellido_paterno || fields.apellido_materno) {
      fields.nombre_completo = [fields.nombres ?? clean(cur.nombres), fields.apellido_paterno ?? clean(cur.apellidoPaterno), fields.apellido_materno ?? clean(cur.apellidoMaterno)]
        .filter(Boolean).join(" ");
    }
    const curp = readCurp(t.curp);
    if (curp.invalid) warnings.curpTutorInvalidaEnPuente++;
    if (curp.value && curp.value !== clean(cur.curp).toUpperCase()) {
      const owner = local.guardianCurpOwners?.get(curp.value);
      if (owner !== undefined && owner !== linked.guardianId) warnings.curpTutorEnUsoPorOtro++;
      else fields.curp = curp.value;
    }
    const email = readEmail(t.email);
    if (email.value && email.value !== clean(linked.email).toLowerCase()) {
      const owner = local.guardianEmailOwners?.get(email.value);
      if (owner !== undefined && owner !== linked.guardianId) warnings.correoTutorEnUsoPorOtro++;
      else fields.email = email.value;
    }
    // Teléfonos: el Dashboard solo llena uno vacío de EduPay. Si EduPay ya tiene otro número, se conserva y se cuenta,
    // para que la escuela decida cuál prefiere mantener (decisión de Karla, 9-dic-2026).
    const phoneRule = (incoming: string | null | undefined, currentValue: string | null, key: "celular" | "telefono_casa_oficina") => {
      const v = orNull(incoming);
      if (!v) return;
      if (v.length > PHONE_MAX_LENGTH) { warnings.telefonoOmitidoPorLargo++; return; }
      // Un valor sin dígitos ("N/A", "NO TIENE") no es un teléfono: ni llena ni cuenta como conflicto. Sin esta guarda, un
      // "N/A" ya guardado se reescribía en cada corrida porque phoneDigits("N/A") es vacío (visto el 15-dic-2026: 39 tutores).
      if (!phoneDigits(v)) return;
      if (!phoneDigits(currentValue)) fields[key] = v;
      else if (phoneDigits(v) !== phoneDigits(currentValue)) warnings.telefonoTutorDistinto++;
    };
    phoneRule(t.telefono, cur.celular, "celular");
    // Si el celular del Dashboard difiere del de EduPay se guarda aparte para que la escuela elija; si ya coincide, se limpia.
    const celDash = orNull(t.telefono);
    if (celDash && celDash.length <= PHONE_MAX_LENGTH && phoneDigits(celDash) && phoneDigits(cur.celular)) {
      if (phoneDigits(celDash) !== phoneDigits(cur.celular)) {
        if (phoneDigits(cur.celularDashboard) !== phoneDigits(celDash)) fields.celular_dashboard = celDash;
      } else if (cur.celularDashboard) fields.celular_dashboard = null;
    }
    phoneRule(t.telefonoCasa, cur.telefonoCasa, "telefono_casa_oficina");
    const tipo = readTipoTutor(t.tipoTutor);
    if (tipo.invalid) warnings.tipoTutorInvalidoEnPuente++;
    if (tipo.value && tipo.value !== cur.tipoGuardian) fields.tipo_guardian = tipo.value;
    if (Object.keys(fields).length) guardianUpdates.push({ guardianId: linked.guardianId, uid, fields });
  }

  // 7. Vínculos nuevos y avisos de lo que desapareció del puente (no se borra).
  const newLinks = effectiveLinks.filter((l) => {
    const st = local.studentByUid.get(l.studentUid);
    const g = local.guardianByUid.get(l.guardianUid);
    return !(st && g && local.existingLinks.has(`${st.studentId}:${g.guardianId}`));
  });
  const tutorsPerStudent = new Map<string, number>();
  for (const l of effectiveLinks) tutorsPerStudent.set(l.studentUid, (tutorsPerStudent.get(l.studentUid) ?? 0) + 1);

  const absent: AbsentFromBridge = { alumnos: [], vinculos: [], personal: [] };
  const payloadStudentUids = new Set(payload.alumnos.map((a) => a.uid));
  for (const uid of Array.from(local.studentByUid.keys()).sort()) if (!payloadStudentUids.has(uid)) absent.alumnos.push(uid);
  warnings.alumnosLocalesAusentesEnPuente = absent.alumnos.length;
  const wanted = new Set(effectiveLinks.flatMap((l) => {
    const st = local.studentByUid.get(l.studentUid); const g = local.guardianByUid.get(l.guardianUid);
    return st && g ? [`${st.studentId}:${g.guardianId}`] : [];
  }));
  const linkedStudentIds = new Set(Array.from(local.studentByUid.values()).map((s) => s.studentId));
  const linkedGuardianIds = new Set(Array.from(local.guardianByUid.values()).map((g) => g.guardianId));
  // Id local → uid, para listar los vínculos ausentes (si un alumno o tutor tuviera dos uids, se usa el primero en orden).
  const studentUidById = new Map<number, string>();
  for (const uid of Array.from(local.studentByUid.keys()).sort()) {
    const id = local.studentByUid.get(uid)!.studentId;
    if (!studentUidById.has(id)) studentUidById.set(id, uid);
  }
  const guardianUidById = new Map<number, string>();
  for (const uid of Array.from(local.guardianByUid.keys()).sort()) {
    const id = local.guardianByUid.get(uid)!.guardianId;
    if (!guardianUidById.has(id)) guardianUidById.set(id, uid);
  }
  for (const key of Array.from(local.existingLinks)) {
    const [sid, gid] = key.split(":").map(Number);
    if (linkedStudentIds.has(sid) && linkedGuardianIds.has(gid) && !wanted.has(key)) {
      absent.vinculos.push({ alumnoUid: studentUidById.get(sid)!, tutorUid: guardianUidById.get(gid)! });
    }
  }
  absent.vinculos.sort((a, b) => (a.alumnoUid + "|" + a.tutorUid).localeCompare(b.alumnoUid + "|" + b.tutorUid));
  warnings.vinculosLocalesAusentesEnPuente = absent.vinculos.length;

  // 8. Personal: candidatos para que un superadministrador les asigne rol. No crea usuarios ni vínculos y no usa
  //    el rol del Dashboard para decidir nada. Un uid que ya es tutor no puede ser también personal (un uid = una persona).
  const staffUpserts: StaffCandidateUpsert[] = [];
  const userDeactivations: UserDeactivation[] = [];
  const staffSeen = new Set<string>();
  for (const p of [...staff].sort((a, b) => a.uid.localeCompare(b.uid))) {
    if (staffSeen.has(p.uid)) continue;
    staffSeen.add(p.uid);
    if (clean(p.idEscuela) !== school) { skipped.escuela_no_habilitada++; continue; }
    // Baja o cuenta deshabilitada DECLARADA por el Dashboard (`estado: "baja"`): se desactiva al usuario de EduPay vinculado.
    // Solo ante esa señal explícita: que una persona falte en la lista no desactiva a nadie (el Dashboard omite personal
    // activo con datos incompletos). Un superadministrador de la plataforma nunca se desactiva solo.
    if (p.estado === "baja") {
      const linked = local.linkedStaffUsers?.get(p.uid);
      if (linked?.isActive) {
        if (linked.isSuperAdmin || linked.role === "super_admin") warnings.superadminEnBajaEnDashboard++;
        else userDeactivations.push({ uid: p.uid, userId: linked.userId, role: linked.role, motivo: "baja_en_dashboard" });
      }
    }
    if (local.guardianByUid.has(p.uid) || acceptedTutors.has(p.uid)) { skipped.personal_es_tutor++; continue; }
    // Administrativo de apoyo u operación (Recepción, Limpieza, etc.): no se propone como candidato. La baja ya se evaluó arriba.
    if (isStaffExcludedFromCandidates(p.rol, p.departamento)) { skipped.personal_departamento_excluido++; continue; }
    const nombre = fullName(p) || clean(p.email);
    if (!nombre) { skipped.personal_sin_nombre++; continue; }
    const registro = (p.registroSep ?? []).flatMap((r) => {
      const clave = normalizeCct(r.clave);
      return clave ? [{ clave, nivel: orNull(r.nivel)?.toLowerCase() ?? null }] : [];
    });
    const next = {
      uid: p.uid, nombre_completo: nombre, email: orNull(p.email)?.toLowerCase() ?? null, rol_dashboard: orNull(p.rol),
      departamento: orNull(p.departamento),
      registro_sep: registro, estado: p.estado,
    };
    const cur = local.staffByUid.get(p.uid);
    if (!cur) {
      // `bajas` del Dashboard guarda el histórico completo: una baja sin registro local no crea candidato nuevo.
      if (p.estado === "baja") { skipped.personal_baja_sin_registro_local++; continue; }
      staffUpserts.push({ ...next, isNew: true });
      continue;
    }
    const changed = cur.nombreCompleto !== next.nombre_completo || cur.email !== next.email || cur.rolDashboard !== next.rol_dashboard
      || cur.departamento !== next.departamento || cur.estado !== next.estado || !sameRegistro(cur.registroSep, next.registro_sep);
    if (changed) staffUpserts.push({ ...next, isNew: false });
  }
  for (const uid of Array.from(local.staffByUid.keys()).sort()) if (!staffSeen.has(uid)) absent.personal.push(uid);
  warnings.personalLocalAusenteEnPuente = absent.personal.length;

  // 9. Límites por corrida: solo cuentan las TRANSICIONES activo → baja de alumnos existentes (no las altas) y las desactivaciones.
  const studentsToBaja = studentUpdates.filter((u) => u.fields.status === "baja").length;
  const activeStudents = Array.from(local.studentByUid.values()).filter((s) => s.status === "activo").length;
  const activeLinkedUsers = Array.from(local.linkedStaffUsers?.values() ?? []).filter((u) => u.isActive).length;
  const guards = evaluateGuards({ studentsToBaja, activeStudents, usersToDeactivate: userDeactivations.length, activeLinkedUsers });

  return {
    tenantId: local.tenantId, studentCreates, studentUpdates, guardianCreates, guardianUpdates, families, links: newLinks, staffUpserts, userDeactivations, absent,
    report: {
      generadoEn: payload.generadoEn,
      studentsToCreate: studentCreates.length,
      studentsToUpdate: studentUpdates.length,
      studentsBaja: studentUpdates.filter((u) => u.fields.status === "baja").length + studentCreates.filter((c) => c.status === "baja").length,
      studentsPersonalDataToFill: studentUpdates.filter((u) => u.fields.curp || u.fields.fecha_nacimiento || u.fields.correo_institucional).length,
      guardiansToCreate: guardianCreates.length,
      guardiansToUpdate: guardianUpdates.length,
      linksToCreate: newLinks.length,
      familiesToCreate: families.length,
      alumnosConVariosTutores: Array.from(tutorsPerStudent.values()).filter((n) => n > 1).length,
      staffToCreate: staffUpserts.filter((s) => s.isNew).length,
      staffToUpdate: staffUpserts.filter((s) => !s.isNew).length,
      usersToDeactivate: userDeactivations.length,
      guards,
      skipped, warnings,
    },
  };
}
