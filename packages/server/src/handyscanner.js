// Handy-Scanner (HANDY-01–06): schlanke API für die Handy-Seite /scanner.
// Gebucht wird über das normale POST /api/v1/scan (Spec 5.5); hier nur Projektwahl und Schnell-Ausgang.
import QRCode from "qrcode";
import { transaktion } from "@lager/db";
import { PROJEKT_STATUS, SCHNELL_KUNDE, schnellAusgangName, schnellAusgangPraefix } from "@lager/domain";
import { datumAnzeige, heuteIso } from "@lager/domain/zeit.js";
import { legeProjektAn } from "./projekte.js";
import { fehler } from "./hilfen.js";

const P = { bereich: "packen" };

/** HANDY-03: offene Projekte/Jobs zum Wählen am Handy, laufende und nahe Termine zuerst. Braucht nur Leserecht „packen“. */
export async function offeneProjekte(pool, q = "") {
  const such = String(q || "").trim().slice(0, 60) || null;
  const { rows } = await pool.query(`SELECT p.id, p.nummer, p.name, p.art, p.status, p.beginn, p.ende, p.gepackt_am,
      coalesce(nullif(k.firma, ''), k.name, '') AS kunde
    FROM projekt p LEFT JOIN kunde k ON k.id = p.kunde_id
    WHERE p.status NOT IN ('abgeschlossen', 'storniert')
      AND ($1::text IS NULL OR p.name ILIKE '%' || $1 || '%' OR p.nummer ILIKE '%' || $1 || '%' OR k.name ILIKE '%' || $1 || '%' OR k.firma ILIKE '%' || $1 || '%')
    ORDER BY (p.status = 'laeuft') DESC, abs(coalesce(p.beginn, (now() AT TIME ZONE 'Europe/Berlin')::date) - (now() AT TIME ZONE 'Europe/Berlin')::date), p.nummer DESC
    LIMIT 40`, [such]);
  return rows.map((r) => ({ ...r, status_text: PROJEKT_STATUS[r.status] }));
}

/** HANDY-04: offenes Sammel-Projekt „Schnell-Ausgang <Person> ab <Datum>“ weiterführen oder neu anlegen (läuft, interner Kunde). */
export async function schnellAusgangProjekt(ctx, zweck = "") {
  const person = ctx.nutzer?.name || ctx.nutzer?.benutzername || "";
  const heute = heuteIso();
  const name = schnellAusgangName(person, datumAnzeige(heute));
  return transaktion(ctx.pool, async (c) => {
    const praefix = schnellAusgangPraefix(person);
    await c.query("SELECT pg_advisory_xact_lock(hashtext('schnell-ausgang-' || $1))", [praefix]);
    const { rows: [da] } = await c.query(`SELECT p.id, p.nummer, p.name, p.status FROM projekt p JOIN kunde k ON k.id = p.kunde_id
      WHERE left(p.name, length($1) + 4) = $1 || ' ab ' AND k.name = $2 AND k.firma = $3 AND p.status NOT IN ('abgeschlossen', 'storniert')
      ORDER BY p.id DESC LIMIT 1`, [praefix, SCHNELL_KUNDE.name, SCHNELL_KUNDE.firma]);
    const notiz = String(zweck || "").trim().slice(0, 200);
    if (da) {
      if (notiz) await c.query("UPDATE projekt SET notizen = CASE WHEN notizen = '' THEN $2 ELSE notizen || E'\\n' || $2 END WHERE id = $1", [da.id, notiz]);
      return { neu: false, projekt: da };
    }
    let { rows: [k] } = await c.query("SELECT id FROM kunde WHERE name = $1 AND firma = $2 ORDER BY id LIMIT 1", [SCHNELL_KUNDE.name, SCHNELL_KUNDE.firma]);
    if (!k) ({ rows: [k] } = await c.query("INSERT INTO kunde (name, firma, notizen) VALUES ($1, $2, $3) RETURNING id",
      [SCHNELL_KUNDE.name, SCHNELL_KUNDE.firma, "Automatisch angelegt für Schnell-Ausgänge vom Handy-Scanner."]));
    const p = await legeProjektAn(ctx, c, { name, kunde_id: k.id, status: "laeuft", beginn: heute, notizen: notiz });
    return { neu: true, projekt: { id: p.id, nummer: p.nummer, name: p.name, status: p.status } };
  });
}

export const NICHT_FREI = "Der Handy-Scanner ist für dich nicht freigeschaltet. Bitte einen Admin, ihn unter Verwaltung → Benutzer für dich freizuschalten.";
/** HANDY-07: nur freigeschaltete Benutzer (Admins immer). */
const frei = (ctx) => { if (!ctx.nutzer?.handyScanner) throw fehler(403, NICHT_FREI); };

/** HANDY-07: Adresse des Handy-Scanners: PUBLIC_URL, sonst die Adresse, unter der dieser Server gerade erreicht wird. */
export function scannerAdresse(ctx) {
  const basis = ctx.config?.publicUrl || `${String(ctx.req.headers["x-forwarded-proto"] || "http").split(",")[0].trim()}://${ctx.req.headers.host || "localhost"}`;
  return `${basis.replace(/\/+$/, "")}/scanner`;
}

export function handyScannerModul(router) {
  // HANDY-07: Link + QR-Code im eigenen Profil, zum Abfotografieren mit dem Handy
  router.get("/api/v1/scanner/link", { bereich: "start" }, async (ctx) => {
    frei(ctx);
    const url = scannerAdresse(ctx);
    return { url, qr_svg: await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 1, width: 220 }) };
  });
  router.get("/api/v1/scanner/projekte", { ...P, stufe: "r" }, async (ctx) => { frei(ctx); return { zeilen: await offeneProjekte(ctx.pool, ctx.query.q) }; });
  router.post("/api/v1/scanner/schnell-ausgang", P, async (ctx) => {
    frei(ctx);
    const r = await schnellAusgangProjekt(ctx, ctx.body?.zweck);
    if (r.neu) ctx.hub?.sende({ typ: "projekt.geaendert", id: r.projekt.id, bereich: "projekte" });
    return { ok: true, level: "success", text: `${r.neu ? "Angelegt" : "Weiter in"}: ${r.projekt.nummer} ${r.projekt.name}. Jetzt scannen.`, projekt: r.projekt };
  });
}
