/**
 * Exploración de entradas hostiles (fase 2 de la ruta a producción). SOLO contra la base desechable.
 *
 * Para cada ruta que escribe (inventario generado a partir del código) envía cuerpos y parámetros inválidos y registra:
 *   - 5xx: una entrada mala no debe producir un error de servidor (defecto).
 *   - 2xx con un valor claramente inválido en un campo de dinero, fecha o correo (candidato a hueco; se confirma a mano).
 *
 * Uso (con el entorno de qa/levantar-entorno.sh corriendo):
 *   source qa/.env.qa.sh; unset CI
 *   npx tsx qa/fuzz-entradas.mts <inventario.json> <salida.json>
 *
 * No llama a servicios externos: las rutas marcadas `externa` en el inventario se omiten.
 * Usa usuarios ficticios creados aquí mismo (prefijo fz-) con tokens firmados con JWT_SECRET de la corrida.
 */
import fs from "node:fs";
import { createRequire } from "node:module";
import jwt from "../server/test-support/session-jwt";

const require = createRequire(new URL("../package.json", import.meta.url));
const pg = require("pg");

const url = process.env.DATABASE_URL;
if (!url || !/127\.0\.0\.1:54318\/edupay_ci/.test(url)) throw new Error("DATABASE_URL no apunta a la base desechable edupay_ci en 127.0.0.1:54318");
const db = new pg.Pool({ connectionString: url });
const marker = (await db.query("SELECT shobj_description(oid,'pg_database') AS c FROM pg_database WHERE datname = current_database()")).rows[0].c;
if (marker !== "edupay:test") throw new Error(`La base no está marcada edupay:test (${marker})`);
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) throw new Error("Falta JWT_SECRET (source qa/.env.qa.sh)");
const BASE = "http://127.0.0.1:5000";

const [invPath, outPath] = process.argv.slice(2);
const inventario: any[] = JSON.parse(fs.readFileSync(invPath, "utf8"));

// Rutas que no se prueban de forma dinámica: cambian la identidad de quien prueba o destruyen el entorno.
const OMITIR = [
  /^\/api\/auth\//, /^\/api\/bootstrap/, /^\/api\/sso\//, /^\/api\/profile($|\/photo)/, /^\/api\/guardian\/profile\/password/,
  /^\/api\/super-admin\/(update-user-status|reset-password|update-school-status|block-ip|security)/,
  /^\/api\/admin\/users\/:id\/2fa/, /^\/api\/demo\/seed/, /^\/api\/seed-/, /^\/api\/webhooks\//,
  /^\/api\/internal\//, /^\/api\/migration\/reset/,
];

// ---- usuarios ficticios y tokens ----
const ts = Date.now();
const tenant = 1;
const roles = [
  { key: "ac", role: "administrador_campus", campus: 1 },
  { key: "ag", role: "administrador_general", campus: 1 },
  { key: "sa", role: "super_admin", campus: 1 },
];
const tokens: Record<string, string[]> = { ac: [], ag: [], sa: [] };
for (const r of roles) {
  for (let i = 0; i < 40; i++) {
    const email = `fz-${r.key}-${i}-${ts}@qa.test`;
    const id = (await db.query(
      `INSERT INTO users (tenant_id, campus_id, name, email, password_hash, role)
       VALUES ($1,$2,$3,$4,'$2b$10$fakehashfortestonly000000000000000',$5) RETURNING id`,
      [tenant, r.campus, `FZ ${r.key} ${i}`, email, r.role])).rows[0].id;
    tokens[r.key].push(jwt.sign({ id, email, role: r.role, campus_id: r.campus, tenant_id: tenant }, JWT_SECRET, { expiresIn: "2h" }));
  }
}
let rr = 0;
const tok = (k: string) => tokens[k][rr++ % tokens[k].length];

// ---- ids reales del seed ----
const one = async (sql: string) => (await db.query(sql)).rows[0]?.id ?? 1;
const real: Record<string, any> = {
  student: await one("SELECT id FROM students WHERE campus_id=1 ORDER BY id LIMIT 1"),
  guardian: await one("SELECT id FROM guardians ORDER BY id LIMIT 1"),
  charge: await one("SELECT id FROM charges WHERE tenant_id=1 ORDER BY id LIMIT 1"),
  concept: await one("SELECT id FROM concepts WHERE campus_id=1 ORDER BY id LIMIT 1"),
  payment: await one("SELECT id FROM payments ORDER BY id LIMIT 1"),
  family: await one("SELECT id FROM families ORDER BY id LIMIT 1"),
};

// ---- valores ----
const LARGO = "A".repeat(20000);
const HOSTILES: Array<[string, any]> = [
  ["null", null], ["vacío", ""], ["espacios", "   "], ["texto", "abc"], ["negativo", -1], ["cero", 0],
  ["3 decimales", 0.001], ["1e21", 1e21], ["fecha imposible", "2026-02-31"], ["20000 caracteres", LARGO],
  ["byte nulo", "a\u0000b"], ["arreglo", []], ["objeto", { $ne: 1 }], ["SQL", "' OR '1'='1"], ["booleano", true],
];
const re = {
  dinero: /monto|amount|centavos|importe|precio|total|saldo|porcentaje|cantidad|descuento|beca|recargo|cuota/i,
  fecha: /fecha|date|vencimiento|desde|hasta|periodo|inicio|fin\b/i,
  correo: /email|correo/i,
  id: /(^|_)id$|Id$/,
};
const base = (campo: string): any => {
  if (re.id.test(campo)) { const n = campo.toLowerCase(); return n.includes("student") || n.includes("alumno") ? real.student : n.includes("guardian") || n.includes("tutor") ? real.guardian : n.includes("charge") || n.includes("cargo") ? real.charge : n.includes("concept") ? real.concept : n.includes("payment") || n.includes("pago") ? real.payment : n.includes("famil") ? real.family : 1; }
  if (re.dinero.test(campo)) return 100;
  if (re.fecha.test(campo)) return "2026-12-01";
  if (re.correo.test(campo)) return "qa@example.test";
  if (/status|estado/i.test(campo)) return "activo";
  return "QA";
};
const GENERICOS = ["nombre", "nombres", "monto", "monto_centavos", "fecha", "email", "student_id", "concept_id", "motivo", "status", "porcentaje", "descripcion"];

const inRango = (campo: string, nombre: string) => {
  const d = re.dinero.test(campo), f = re.fecha.test(campo), c = re.correo.test(campo), i = re.id.test(campo);
  if (nombre === "negativo" || nombre === "1e21") return d || i;
  if (nombre === "3 decimales") return /centavos/i.test(campo);
  if (nombre === "texto" || nombre === "booleano" || nombre === "arreglo" || nombre === "objeto") return d || f || i;
  if (nombre === "fecha imposible") return f;
  if (nombre === "20000 caracteres" || nombre === "byte nulo") return c || !(d || f || i);
  if (nombre === "cero") return i && false;
  return false;
};

type Hallazgo = { tipo: "5xx" | "acepta" | "cuelga"; ruta: string; metodo: string; caso: string; estado: number; cuerpo?: string };
const hallazgos: Hallazgo[] = [];
let total = 0;
const estadosPorRuta: Record<string, Record<number, number>> = {};

async function enviar(metodo: string, ruta: string, token: string | null, data: any, raw?: string) {
  total++;
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const r = await fetch(BASE + ruta, { signal: AbortSignal.timeout(20000), method: metodo, headers, body: metodo === "DELETE" && data === undefined ? undefined : raw ?? JSON.stringify(data ?? {}) });
    const t = await r.text();
    return { status: r.status, text: t };
  } catch (e: any) { return { status: /timeout|abort/i.test(String(e?.name) + String(e?.message)) ? -1 : 0, text: String(e?.message ?? e) }; }
}

const rutas = inventario.filter((r) => !r.externa && !OMITIR.some((o) => o.test(r.route)) && !r.route.includes("${"));
rutas.sort((a, b) => (a.method === "DELETE" ? 1 : 0) - (b.method === "DELETE" ? 1 : 0));
const omitidas = inventario.filter((r) => !rutas.includes(r)).map((r) => `${r.method} ${r.route}`);

const guardar = () => fs.writeFileSync(outPath, JSON.stringify({ parcial: true, total, hallazgos, estadosPorRuta }, null, 1));
let n = 0;
for (const r of rutas) {
  if (n % 10 === 0) guardar();
  const clave = `${r.method} ${r.route}`;
  console.log(`[${++n}/${rutas.length}] ${clave} (peticiones: ${total}, 5xx: ${hallazgos.filter((h) => h.tipo === "5xx").length})`);
  estadosPorRuta[clave] = {};
  const anota = (s: number) => { estadosPorRuta[clave][s] = (estadosPorRuta[clave][s] ?? 0) + 1; };
  const concreta = (vals?: Record<string, string>) => r.route.replace(/:(\w+)/g, (_: string, p: string) => vals?.[p] ?? String(/stud|alumn/i.test(p) ? real.student : /guard|tutor/i.test(p) ? real.guardian : /charge|cargo/i.test(p) ? real.charge : /famil/i.test(p) ? real.family : /pay|pago/i.test(p) ? real.payment : /concept/i.test(p) ? real.concept : 1));
  // elegir el rol con que la ruta responde distinto de 401/403
  let rol = "ac"; let ok = false;
  for (const k of ["ac", "ag", "sa"]) {
    const p = await enviar(r.method, concreta(), tok(k), {});
    anota(p.status);
    if (p.status !== 401 && p.status !== 403) { rol = k; ok = true; break; }
  }
  if (!ok) { estadosPorRuta[clave]["sin-acceso"] = 1; continue; }
  const campos: string[] = (r.campos.length ? r.campos : GENERICOS).slice(0, 10);
  const inspecciona = (caso: string, s: number, t: string) => { anota(s); if (s === -1) hallazgos.push({ tipo: "cuelga", ruta: r.route, metodo: r.method, caso, estado: s, cuerpo: "sin respuesta en 20 s" }); else if (s >= 500 || s === 0) hallazgos.push({ tipo: "5xx", ruta: r.route, metodo: r.method, caso, estado: s, cuerpo: t.slice(0, 200) }); };
  // 1) cuerpo roto y vacío
  { const p = await enviar(r.method, concreta(), tok(rol), undefined, "{bad json"); inspecciona("JSON roto", p.status, p.text); }
  // 2) todos los campos con el mismo valor hostil
  for (const [n, v] of HOSTILES) {
    const body = Object.fromEntries(campos.map((c) => [c, v]));
    const p = await enviar(r.method, concreta(), tok(rol), body);
    inspecciona(`todos los campos = ${n}`, p.status, p.text);
  }
  // 3) un campo hostil a la vez sobre un cuerpo plausible
  const plausible = Object.fromEntries(campos.map((c) => [c, base(c)]));
  for (const c of campos) {
    for (const [n, v] of HOSTILES) {
      const p = await enviar(r.method, concreta(), tok(rol), { ...plausible, [c]: v });
      inspecciona(`${c} = ${n}`, p.status, p.text);
      if (p.status >= 200 && p.status < 300 && inRango(c, n)) hallazgos.push({ tipo: "acepta", ruta: r.route, metodo: r.method, caso: `${c} = ${n}`, estado: p.status, cuerpo: p.text.slice(0, 160) });
    }
  }
  // 4) parámetros de ruta anómalos
  for (const prm of r.params as string[]) {
    for (const v of ["abc", "-1", "0", "99999999999999999999", "1.5", "%00", "1%20OR%201=1", "undefined", "A".repeat(3000), "null"]) {
      const p = await enviar(r.method, concreta({ [prm]: v }), tok(rol), plausible);
      inspecciona(`:${prm} = ${v.slice(0, 20)}`, p.status, p.text);
    }
  }
}

// cuerpo enorme
{ const p = await enviar("POST", "/api/admin/concepts", tok("ac"), { nombre: "A".repeat(3_000_000) }); estadosPorRuta["CUERPO 3MB POST /api/admin/concepts"] = { [p.status]: 1 }; }

fs.writeFileSync(outPath, JSON.stringify({ total, rutas: rutas.length, omitidas, hallazgos, estadosPorRuta, usuario: `fz-*-${ts}` }, null, 1));
console.log(`peticiones: ${total}, rutas probadas: ${rutas.length}, omitidas: ${omitidas.length}`);
console.log(`5xx: ${hallazgos.filter((h) => h.tipo === "5xx").length}, 2xx con valor inválido: ${hallazgos.filter((h) => h.tipo === "acepta").length}`);
await db.end();
