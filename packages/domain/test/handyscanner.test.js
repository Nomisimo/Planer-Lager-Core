import { test } from "node:test";
import assert from "node:assert/strict";
import { HANDY_MODI, SCAN_MODI, schnellAusgangName, schnellAusgangPraefix, handyRueckmeldung } from "../src/index.js";

test("HANDY-01 vier Modi: Produktion → hinzufügen, Ausgang → packen, Eingang → Rückgabe, Schnell-Ausgang → packen ohne Projektwahl", () => {
  assert.deepEqual(Object.keys(HANDY_MODI), ["produktion", "ausgang", "eingang", "schnell"]);
  for (const m of Object.values(HANDY_MODI)) assert.ok(SCAN_MODI[m.scanModus], `${m.titel} nutzt einen bekannten Scan-Modus`);
  assert.equal(HANDY_MODI.produktion.scanModus, "hinzufuegen");
  assert.equal(HANDY_MODI.ausgang.scanModus, "packen");
  assert.equal(HANDY_MODI.eingang.scanModus, "rueckgabe");
  assert.equal(HANDY_MODI.eingang.projekt, "nein");
  assert.equal(HANDY_MODI.schnell.projekt, "schnell");
});

test("HANDY-02 Rückmeldung: ok kurz, Warnung doppelt, Fehler lang", () => {
  assert.deepEqual(handyRueckmeldung("ok").vibration, [60]);
  assert.equal(handyRueckmeldung("warn").ton, "warnung");
  assert.equal(handyRueckmeldung("warning").ton, "warnung");
  assert.equal(handyRueckmeldung("error").ton, "fehler");
  assert.ok(handyRueckmeldung("error").vibration[0] > handyRueckmeldung("ok").vibration[0]);
});

test("HANDY-04 Name des Schnell-Ausgang-Projekts: je Person, mit Starttag", () => {
  assert.equal(schnellAusgangName("Momo  Braun", "01.12.2026"), "Schnell-Ausgang Momo Braun ab 01.12.2026");
  assert.equal(schnellAusgangPraefix(""), "Schnell-Ausgang Unbekannt");
  assert.ok(schnellAusgangName("x".repeat(200), "01.12.2026").length < 100);
});
