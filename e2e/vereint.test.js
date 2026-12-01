// WEB-16: Materialplaner und Productionplaner optional als eine Browser-App (/planer/); getrennter Betrieb bleibt.
import { test } from "node:test";
import assert from "node:assert/strict";
import { starteServer, starteBrowser, screenshot, webAppsDir, sammleFehler } from "./helfer.js";

test("WEB-16 beide Apps in einem Fenster: ein Menü, Wechsel ohne Neuladen, jederzeit getrennt öffnen und zurück", async () => {
  const web = webAppsDir();
  const s = await starteServer({ config: { webAppsDir: web } });
  await s.benutzer("chef", "Administrator", "Clara Chef");
  await s.db.pool.query("INSERT INTO kunde (name) VALUES ('Anna Müller')");
  const b = await starteBrowser();
  try {
    const seite = b.seite;
    const fehler = sammleFehler(seite);
    // Portal bietet die vereinte App zusätzlich zu den beiden Einzel-Apps an
    await seite.goto(`${s.url}/`);
    await seite.getByTestId("kachel-planer").waitFor();
    await seite.getByTestId("kachel-materialplaner").waitFor();
    await seite.getByTestId("kachel-productionplaner").waitFor();
    await seite.goto(`${s.url}/planer/#/kunden`);
    await seite.getByLabel("Benutzername").fill("chef");
    await seite.getByLabel("Passwort").fill("Sicheres-Testpasswort-1");
    await seite.getByRole("button", { name: "Anmelden" }).click();
    await seite.getByTestId("benutzer").waitFor({ timeout: 10000 });
    await seite.getByText("Anna Müller").first().waitFor();
    // Kein App-Schalter, kein Menüeintrag mit „öffnet andere App“
    assert.equal(await seite.getByTestId("app-schalter").count(), 0);
    const menue = seite.getByRole("navigation", { name: "Hauptmenü" });
    assert.equal(await menue.locator(".lp-fremd").count(), 0);
    await screenshot(seite, "WEB-16-kunden");
    // Wechsel Productionplaner-Seite → Materialplaner-Seite im selben Fenster, ohne Neuladen
    await seite.evaluate(() => { window.__nichtNeuGeladen = true; });
    await menue.getByRole("button", { name: "Geräte" }).click();
    await seite.getByRole("heading", { name: "Geräte" }).first().waitFor();
    assert.match(seite.url(), /\/planer\/#\/geraete$/);
    await menue.getByRole("button", { name: "Ladezonen" }).click();
    await seite.waitForURL(/\/planer\/#\/zonen$/);
    await menue.getByRole("button", { name: "Angebote" }).click();
    await seite.waitForURL(/\/planer\/#\/angebote$/);
    await menue.getByRole("button", { name: "Übersicht" }).click();
    await seite.getByText("Aufträge, Material und Lager").waitFor();
    assert.equal(await seite.evaluate(() => window.__nichtNeuGeladen), true, "kein Seitenwechsel, nur Hash-Navigation");
    await screenshot(seite, "WEB-16-start");
    // Optional getrennt: an derselben Stelle in die zuständige Einzel-App, ohne neue Anmeldung …
    await menue.getByRole("button", { name: "Geräte" }).click();
    await seite.getByTestId("app-trennen").click();
    await seite.waitForURL(/\/materialplaner\/#\/geraete$/);
    await seite.getByTestId("benutzer").waitFor();
    assert.equal(await seite.getByLabel("Passwort").count(), 0);
    await seite.getByTestId("app-schalter").waitFor();
    // … und wieder zusammen
    await seite.getByTestId("app-vereinen").click();
    await seite.waitForURL(/\/planer\/#\/geraete$/);
    await seite.getByRole("heading", { name: "Geräte" }).first().waitFor();
    assert.deepEqual(fehler, [], "keine Konsolenfehler");
  } finally { await b.ende(); await s.ende(); }
});
