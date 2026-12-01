import { test } from "node:test";
import assert from "node:assert/strict";
import { THEMEN, DICHTEN, themaVariablen, kontrastPaare, kontrast, badgeSchrift } from "../src/themen.js";
import { menueFuer, aktiverEintrag, MENUE, appFuerPfad, vereineSeiten, zielInAndererApp } from "../src/menue.js";
import { tourenFuer } from "../src/tour/touren.js";
import { RUECKMELDUNG, pruefeFehlertext, fehlerText } from "../src/texte.js";
import { einmalig, pruefePflicht, BRAUCHT_BESTAETIGUNG, fassungsUnterschiede, uebernimmFassung, berlinLokal } from "../src/formular.js";
import { EINGEBAUTE_ROLLEN, normalisiereRechte } from "@lager/domain";

const rechte = (n) => normalisiereRechte(EINGEBAUTE_ROLLEN.find((r) => r.name === n).rechte);

test("FA-52 UI-6 8 Farbthemen, 3 Dichten, Hell/Dunkel; groß hat Touch-Ziel ≥ 44 px", () => {
  assert.equal(Object.keys(THEMEN).length, 8);
  assert.deepEqual(Object.keys(DICHTEN), ["kompakt", "normal", "gross"]);
  assert.equal(themaVariablen({ dichte: "gross" }).css["--lp-ziel"], "44px");
  assert.notEqual(themaVariablen({ modus: "hell" }).farben.BG, themaVariablen({ modus: "dunkel" }).farben.BG);
});

test("UI-7 Kontrast ≥ 4,5:1 für alle Themen in Hell und Dunkel", () => {
  for (const thema of Object.keys(THEMEN)) for (const modus of ["hell", "dunkel"]) {
    const { farben } = themaVariablen({ thema, modus });
    for (const [vg, hg, was] of kontrastPaare(farben))
      assert.ok(kontrast(vg, hg) >= 4.5, `${thema}/${modus}: ${was} ${vg} auf ${hg} = ${kontrast(vg, hg).toFixed(2)}`);
  }
});

test("UI-1 Menü: nur erlaubte Einträge, nach Arbeitsablauf gruppiert, aktiver Eintrag nach längstem Präfix", () => {
  assert.deepEqual(MENUE.map((g) => g.gruppe), ["Start", "Aufträge", "Material & Lager", "Kalkulation", "System"]);
  const lager = menueFuer(rechte("Lager / Techniker"), "m");
  const titel = lager.flatMap((g) => g.eintraege.map((e) => e.titel));
  assert.ok(titel.includes("Code scannen"));
  assert.ok(!titel.includes("Kunden"));
  assert.ok(!titel.includes("Verwaltung"));
  assert.deepEqual(lager.find((g) => g.gruppe === "System").eintraege.map((e) => e.titel), ["Hilfe"], "System ohne Verwaltung, Hilfe für alle");
  assert.ok(!menueFuer({}, "m").some((g) => g.gruppe === "Aufträge"), "leere Gruppe entfällt");
  const admin = menueFuer(rechte("Administrator"), "m");
  assert.equal(admin.flatMap((g) => g.eintraege).find((e) => e.titel === "Kunden").fremd, true);
  assert.equal(admin.flatMap((g) => g.eintraege).find((e) => e.titel === "Material").fremd, false);
  const alle = [{ pfad: "/" }, { pfad: "/projekte" }, { pfad: "/projekte/aufgaben" }, { pfad: "/aufgaben" }];
  assert.equal(aktiverEintrag("/projekte/12", alle).pfad, "/projekte");
  assert.equal(aktiverEintrag("/projekte/aufgaben/3", alle).pfad, "/projekte/aufgaben");
  assert.equal(aktiverEintrag("/", alle).pfad, "/");
  assert.equal(aktiverEintrag("/projektexyz", alle), null);
});

test("UI-2 Rückmeldung: jede Stufe hat Farbe, Symbol und Text", () => {
  for (const s of ["success", "warning", "error"]) {
    assert.ok(RUECKMELDUNG[s].farbe && RUECKMELDUNG[s].symbol && RUECKMELDUNG[s].wort);
  }
  assert.notEqual(RUECKMELDUNG.success.symbol, RUECKMELDUNG.error.symbol);
});

test("UI-5 Fehlertexte: Du-Form, kein Jargon, Ursache + nächster Schritt", () => {
  assert.deepEqual(pruefeFehlertext("Das Gerät LT-0004 ist schon in Projekt P-2026-012. Gib es dort zuerst zurück."), []);
  assert.ok(pruefeFehlertext("Bitte geben Sie ein Passwort ein").includes("Sie-Form statt Du-Form"));
  assert.ok(pruefeFehlertext("JSON parse error").includes("Fachjargon"));
  assert.ok(pruefeFehlertext("Fehlgeschlagen").includes("kein nächster Schritt"));
  assert.deepEqual(pruefeFehlertext(fehlerText(new TypeError("Failed to fetch"))), []);
  assert.deepEqual(pruefeFehlertext(fehlerText({})), []);
});

test("UI-4 Formular: Speichern nur einmal bis zur Antwort, Pflichtfelder, Sicherheitsabfrage bei Löschen/Verladen/Wiederherstellen", async () => {
  let n = 0;
  const speichern = einmalig(async () => { n++; await new Promise((r) => setTimeout(r, 20)); return n; });
  const [a, b] = await Promise.all([speichern(), speichern()]);
  assert.equal(n, 1);
  assert.equal(a, b);
  await speichern();
  assert.equal(n, 2);
  assert.deepEqual(Object.keys(pruefePflicht({ name: " " }, { name: { pflicht: true, titel: "Name" }, ort: {} })), ["name"]);
  for (const x of ["loeschen", "verladen", "wiederherstellen"]) assert.ok(BRAUCHT_BESTAETIGUNG.has(x));
});

import { passeMuster, zerlegeHash, deepLinkZuPfad } from "../src/router.js";
test("Deep-Links → App-Pfade (ARCHITEKTUR §4.2) und Hash-Router", () => {
  assert.equal(deepLinkZuPfad(["geraet", "LT-0001"]), "/geraete/code/LT-0001");
  assert.equal(deepLinkZuPfad(["projekt", "12", "packen"]), "/projekte/12/packen");
  assert.equal(deepLinkZuPfad(["projekt", "P-2026-001"]), "/projekte/nummer/P-2026-001");
  assert.equal(deepLinkZuPfad(["angebot", "5"]), "/angebote/5");
  assert.equal(deepLinkZuPfad(["material", "3"]), "/material/3");
  assert.equal(deepLinkZuPfad([]), "/");
  assert.deepEqual(passeMuster("/projekte/:id", "/projekte/12"), { id: "12" });
  assert.equal(passeMuster("/projekte/:id", "/projekte/12/x"), null);
  assert.deepEqual(zerlegeHash("#/projekte/1?tab=jobs"), { pfad: "/projekte/1", query: { tab: "jobs" } });
});

test("UI-4 einmalig ruft sofort auf: stopPropagation im Klick wirkt noch (Knopf in klickbarer Zeile)", () => {
  let gestoppt = false;
  const f = einmalig((e) => { e.stopPropagation(); });
  f({ stopPropagation: () => { gestoppt = true; } });
  assert.equal(gestoppt, true, "synchron, nicht erst im nächsten Mikrotask");
});

test("UI-7 Status-Badges: Schrift mit mindestens 4,5:1 Kontrast zur Badge-Farbe", () => {
  for (const farbe of ["#d8902a", "#e0a020", "#7f8790", "#2a9d3c", "#2563c9", "#c0392b", "#5b6470", "#ffffff", "#000000"]) {
    const t = badgeSchrift(farbe, "x");
    assert.ok(kontrast(farbe, t) >= 4.5 || kontrast(farbe, t) >= Math.max(kontrast(farbe, "#ffffff"), kontrast(farbe, "#1c2127")) - 0.01, `${farbe} → ${t} ${kontrast(farbe, t).toFixed(2)}`);
  }
  assert.equal(badgeSchrift("#d8902a", "#fff"), "#1c2127", "Orange bekommt dunkle Schrift");
  assert.equal(badgeSchrift("var(--lp-btn)", "var(--lp-text)"), "var(--lp-text)", "CSS-Variable bleibt");
});

test("BUG-1 App-Schalter: Seite, die es in der anderen App nicht gibt, führt dort zur Übersicht statt ins Leere", async () => {
  const { zielInAndererApp } = await import("../src/menue.js");
  assert.equal(zielInAndererApp("/angebote/7", "m"), "/");
  assert.equal(zielInAndererApp("/geraete/code/LI-0001", "p"), "/");
  assert.equal(zielInAndererApp("/projekte/3", "m"), "/");
  assert.equal(zielInAndererApp("/projekte/3/packen", "p"), "/projekte/3", "Packansicht → Projekt in P");
  assert.equal(zielInAndererApp("/suche?q=x", "p"), "/suche?q=x");
  assert.equal(zielInAndererApp("/verwaltung/benutzer", "m"), "/verwaltung/benutzer");
  assert.equal(zielInAndererApp("/kunden/4", "p"), "/kunden/4");
});

test("GLEICH-01 Vergleich „Deine Werte | Aktuelle Werte“ und „Neue Fassung laden“ behalten die Form der Formularfelder", () => {
  const werte = { name: "Stadtfest Nord", kunde_id: "3", beginn: "2027-05-03", abholung: "2027-05-03T08:00", menge: 4, aktiv: true, version: 2, liste: [1] };
  const aktuell = { name: "Stadtfest Süd", kunde_id: 3, beginn: "2027-05-03", abholung: "2027-05-03T06:00:00.000Z", menge: "4", aktiv: false, version: 3, geaendert_von: "Bea" };
  assert.deepEqual(fassungsUnterschiede(werte, aktuell).map((u) => u.feld), ["name", "aktiv"], "Zahl als Text, Zeitpunkt als ISO und gleiche Werte zählen nicht als Unterschied");
  assert.equal(berlinLokal("2027-05-03T06:00:00.000Z"), "2027-05-03T08:00");
  const neu = uebernimmFassung(werte, aktuell);
  assert.deepEqual(neu, { ...werte, name: "Stadtfest Süd", kunde_id: "3", abholung: "2027-05-03T08:00", menge: 4, aktiv: false, version: 3 });
  assert.equal("geaendert_von" in neu, false, "nur Felder des Formulars");
});

test("WEB-16 vereinte Browser-App: kein Menüeintrag fremd, Seiten beider Apps, zuständige App je Pfad", () => {
  const admin = menueFuer(rechte("Administrator"), "beide").flatMap((g) => g.eintraege);
  assert.ok(admin.some((e) => e.titel === "Kunden") && admin.some((e) => e.titel === "Material"));
  assert.ok(admin.every((e) => !e.fremd), "nichts öffnet eine andere App");
  assert.equal(menueFuer(rechte("Administrator"), "m").flatMap((g) => g.eintraege).find((e) => e.titel === "Kunden").fremd, true, "Einzel-App unverändert");
  const start = { muster: "/", Komponente: "vereint" };
  const s = vereineSeiten([start], [{ muster: "/", Komponente: "p" }, { muster: "/projekte/:id", Komponente: "p" }], [{ muster: "/", Komponente: "m" }, { muster: "/projekte/:id/packen", Komponente: "m" }, { muster: "/suche", Komponente: "m" }]);
  assert.deepEqual(s.map((x) => `${x.muster}=${x.Komponente}`), ["/=vereint", "/projekte/:id=p", "/projekte/:id/packen=m", "/suche=m"]);
  assert.equal(appFuerPfad("/geraete/5"), "m");
  assert.equal(appFuerPfad("/projekte/7/packen"), "m");
  assert.equal(appFuerPfad("/projekte/7?tab=jobs"), "p");
  assert.equal(appFuerPfad("/suche"), "p");
  assert.equal(appFuerPfad("/suche", "m"), "m");
  assert.equal(zielInAndererApp("/geraete/5", "p"), "/");
  const ids = tourenFuer("beide").map((t) => t.id);
  assert.ok(ids.includes("materialplaner") && ids.includes("productionplaner") && ids.includes("zusammenspiel"));
  assert.ok(!tourenFuer("beide").some((t) => t.app === "station"));
  assert.deepEqual(tourenFuer("m").map((t) => t.app).filter((a) => a !== "m" && a !== "beide"), [], "Einzel-App unverändert");
});
