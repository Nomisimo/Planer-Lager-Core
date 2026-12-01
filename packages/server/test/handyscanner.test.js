import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { starteTestServer } from "./helfer.js";

let s, admin, buero, lager, anzeige, kunde, kat, akku;
const q = (sql, w) => s.db.pool.query(sql, w);
before(async () => {
  s = await starteTestServer();
  admin = await s.als("admin-h", "Administrator");
  buero = await s.als("buero-h", "Büro / Disposition");
  lager = await s.als("lager-h", "Lager / Techniker");
  anzeige = await s.als("tv-h", "Anzeige (Bildschirm)");
  kunde = (await buero("POST", "/api/v1/kunden", { name: "Bea Kunde", firma: "Bühnenwerk" })).json.kunde;
  kat = (await admin("POST", "/api/v1/kategorien", { name: "Kabel", praefix: "KA" })).json;
  akku = (await admin("POST", "/api/v1/artikel", { kategorie_id: kat.id, anzahl: 4, kennzeichnung: "qr", name: "Schuko 10 m", preis_tag: 100 })).json.artikel;
  await q("UPDATE geraet SET letzte_pruefung = (now() AT TIME ZONE 'Europe/Berlin')::date");
  await q("UPDATE benutzer SET handy_scanner = true WHERE benutzername IN ('lager-h', 'buero-h', 'tv-h')");
});
after(async () => { await s.ende(); });
const codes = async () => (await q("SELECT code FROM geraet WHERE artikel_id = $1 ORDER BY code", [akku.id])).rows.map((r) => r.code);

test("HANDY-03 Projektliste am Handy: nur offene Projekte, Suche, Leserecht packen genügt", async () => {
  const offen = (await buero("POST", "/api/v1/projekte", { name: "Stadtfest", kunde_id: kunde.id, status: "laeuft" })).json.projekt;
  const zu = (await buero("POST", "/api/v1/projekte", { name: "Altes Fest", kunde_id: kunde.id, status: "abgeschlossen" })).json.projekt;
  const r = await lager("GET", "/api/v1/scanner/projekte");
  assert.equal(r.status, 200);
  const ids = r.json.zeilen.map((x) => x.id);
  assert.ok(ids.includes(offen.id));
  assert.ok(!ids.includes(zu.id), "abgeschlossene Projekte erscheinen nicht");
  assert.equal(r.json.zeilen.find((x) => x.id === offen.id).kunde, "Bühnenwerk");
  assert.deepEqual((await lager("GET", "/api/v1/scanner/projekte?q=stadt")).json.zeilen.map((x) => x.id), [offen.id]);
  assert.equal((await lager("GET", "/api/v1/scanner/projekte?q=bühnen")).json.zeilen.length, 1);
  assert.equal((await anzeige("GET", "/api/v1/scanner/projekte")).status, 403);
});

test("HANDY-04 Schnell-Ausgang: ein offenes Sammel-Projekt je Person, bleibt über Tage, neues nach Abschluss; Scan bucht als gepackt", async () => {
  const r1 = await lager("POST", "/api/v1/scanner/schnell-ausgang", { zweck: "Kabel Halle 2" });
  assert.equal(r1.status, 200);
  const p = r1.json.projekt;
  assert.match(p.name, /^Schnell-Ausgang lager-h ab \d{2}\.\d{2}\.\d{4}$/);
  assert.match(r1.json.text, /Angelegt/);
  const { rows: [zeile] } = await q("SELECT p.status, p.notizen, k.name, k.firma FROM projekt p JOIN kunde k ON k.id = p.kunde_id WHERE p.id = $1", [p.id]);
  assert.equal(zeile.status, "laeuft");
  assert.equal(zeile.notizen, "Kabel Halle 2");
  assert.equal(zeile.name, "Lager intern");
  // gleicher Tag und Folgetag (Startdatum im Namen veraltet) → dasselbe Projekt
  const r2 = await lager("POST", "/api/v1/scanner/schnell-ausgang", { zweck: "Verlängerung Bar" });
  assert.equal(r2.json.projekt.id, p.id);
  assert.match(r2.json.text, /Weiter in/);
  await q("UPDATE projekt SET name = 'Schnell-Ausgang lager-h ab 01.01.2020' WHERE id = $1", [p.id]);
  assert.equal((await lager("POST", "/api/v1/scanner/schnell-ausgang", {})).json.projekt.id, p.id, "läuft über mehrere Tage weiter");
  assert.equal((await q("SELECT notizen FROM projekt WHERE id = $1", [p.id])).rows[0].notizen, "Kabel Halle 2\nVerlängerung Bar");
  // andere Person → eigenes Projekt, derselbe interne Kunde
  const b = (await buero("POST", "/api/v1/scanner/schnell-ausgang", {})).json.projekt;
  assert.notEqual(b.id, p.id);
  assert.equal((await q("SELECT count(*)::int AS n FROM kunde WHERE name = 'Lager intern'")).rows[0].n, 1);
  // Scannen wie am Handy im Modus Schnell-Ausgang (packen)
  const [c1] = await codes();
  const sc = await lager("POST", "/api/v1/scan", { code: c1, modus: "packen", projekt: p.id });
  assert.equal(sc.json.level, "ok");
  assert.equal((await q("SELECT status, projekt_id FROM geraet WHERE code = $1", [c1])).rows[0].status, "gepackt");
  // Eingang (Rückgabe) holt es zurück
  assert.equal((await lager("POST", "/api/v1/scan", { code: c1, modus: "rueckgabe" })).json.level, "ok");
  assert.equal((await q("SELECT status FROM geraet WHERE code = $1", [c1])).rows[0].status, "lager");
  // abgeschlossen → nächster Schnell-Ausgang legt ein neues an
  await q("UPDATE projekt SET status = 'abgeschlossen' WHERE id = $1", [p.id]);
  const r3 = (await lager("POST", "/api/v1/scanner/schnell-ausgang", {})).json;
  assert.notEqual(r3.projekt.id, p.id);
  assert.match(r3.text, /Angelegt/);
  assert.equal((await anzeige("POST", "/api/v1/scanner/schnell-ausgang", {})).status, 403);
});

test("HANDY-04 Schnell-Ausgang parallel: zwei gleichzeitige Starts ergeben ein Projekt", async () => {
  const [a, b] = await Promise.all([admin("POST", "/api/v1/scanner/schnell-ausgang", {}), admin("POST", "/api/v1/scanner/schnell-ausgang", {})]);
  assert.equal(a.json.projekt.id, b.json.projekt.id);
});

test("HANDY-07 Handy-Scanner pro Benutzer: Admin schaltet frei, ohne Freischaltung 403, Admin immer; Link mit QR-Code im Profil", async () => {
  const neu = await s.als("neu-h", "Lager / Techniker");
  const ich = (await neu("GET", "/api/v1/ich")).json.nutzer;
  assert.equal(ich.handyScanner, false);
  const zu = await neu("GET", "/api/v1/scanner/projekte");
  assert.equal(zu.status, 403);
  assert.match(zu.json.text, /nicht freigeschaltet.*Verwaltung → Benutzer/);
  assert.equal((await neu("POST", "/api/v1/scanner/schnell-ausgang", {})).status, 403);
  assert.equal((await neu("GET", "/api/v1/scanner/link")).status, 403);
  // Admin schaltet frei (Verwaltung → Benutzer)
  const liste = (await admin("GET", "/api/v1/verwaltung/benutzer")).json;
  const b = liste.find((x) => x.benutzername === "neu-h");
  assert.equal(b.handy_scanner, false);
  assert.equal((await admin("PUT", `/api/v1/verwaltung/benutzer/${b.id}`, { handy_scanner: true })).status, 200);
  assert.equal((await neu("GET", "/api/v1/ich")).json.nutzer.handyScanner, true);
  assert.equal((await neu("GET", "/api/v1/scanner/projekte")).status, 200);
  const link = (await neu("GET", "/api/v1/scanner/link")).json;
  assert.match(link.url, /^http:\/\/127\.0\.0\.1:\d+\/scanner$/);
  assert.match(link.qr_svg, /^<svg/);
  // Anlegen mit Freischaltung
  const rolle = (await admin("GET", "/api/v1/verwaltung/rollen")).json.find((r) => r.name === "Lager / Techniker");
  assert.equal((await admin("POST", "/api/v1/verwaltung/benutzer", { benutzername: "neu-h2", passwort: "Sicheres-Testpasswort-9", rolle_id: rolle.id, handy_scanner: true })).status, 200);
  assert.equal((await q("SELECT handy_scanner FROM benutzer WHERE benutzername = 'neu-h2'")).rows[0].handy_scanner, true);
  // Admin ohne Häkchen darf trotzdem
  assert.equal((await admin("GET", "/api/v1/ich")).json.nutzer.handyScanner, true);
  assert.equal((await admin("GET", "/api/v1/scanner/projekte")).status, 200);
});
