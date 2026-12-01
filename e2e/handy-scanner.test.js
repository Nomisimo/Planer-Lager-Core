// Handy-Scanner /scanner (HANDY-01–07) im Handy-Format: Anmeldung, Modi, echte Kamera-Dekodierung über eine simulierte Kamera.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import QRCode from "qrcode";
import { starteServer, starteBrowser, screenshot, PW } from "./helfer.js";

/** Y4M-Video (Graustufen) mit dem QR-Code von `text` – Chromium nutzt es als Kamera. */
function qrVideo(text, datei) {
  const W = 640, H = 480;
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  const skala = 10, rand = 4, groesse = (qr.size + 2 * rand) * skala;
  const y = Buffer.alloc(W * H, 255);
  const x0 = (W - groesse) / 2, y0 = (H - groesse) / 2;
  for (let r = 0; r < qr.size; r++) for (let c = 0; c < qr.size; c++) {
    if (!qr.get(r, c)) continue;
    for (let dy = 0; dy < skala; dy++) for (let dx = 0; dx < skala; dx++) y[(y0 + (r + rand) * skala + dy) * W + x0 + (c + rand) * skala + dx] = 0;
  }
  const uv = Buffer.alloc((W / 2) * (H / 2), 128);
  const frame = Buffer.concat([Buffer.from("FRAME\n"), y, uv, uv]);
  fs.writeFileSync(datei, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\n`), ...Array(10).fill(frame)]));
}

test("HANDY-06 Handy-Scanner am Handy: Anmeldung, Ausgang per Kamera, Eingang per Kamera, Schnell-Ausgang per Eingabe", async () => {
  const s = await starteServer();
  await s.benutzer("lea", "Lager / Techniker", "Lea Lager");
  await s.benutzer("ohne", "Lager / Techniker", "Olaf Ohne");
  const q = (sql, w) => s.db.pool.query(sql, w);
  await q("UPDATE benutzer SET handy_scanner = true WHERE benutzername = 'lea'");
  const { rows: [k] } = await q("INSERT INTO kunde (name, firma) VALUES ('Anna Müller', 'Stadtwerke') RETURNING id");
  const { rows: [kat] } = await q("INSERT INTO kategorie (name, praefix, letzte_nummer) VALUES ('Licht', 'LI', 9) RETURNING id");
  const { rows: [art] } = await q("INSERT INTO artikel (name, kategorie_id) VALUES ('Spot', $1) RETURNING id", [kat.id]);
  await q("INSERT INTO projekt (nummer, art, name, kunde_id, status, beginn) VALUES ('P-2027-001', 'projekt', 'Stadtfest', $1, 'bestaetigt', (now() AT TIME ZONE 'Europe/Berlin')::date)", [k.id]);
  for (const c of ["LI-0001", "LI-0002"]) await q("INSERT INTO geraet (code, artikel_id, status, letzte_pruefung) VALUES ($1, $2, 'lager', (now() AT TIME ZONE 'Europe/Berlin')::date)", [c, art.id]);
  const status = async (code) => (await q("SELECT g.status, p.name AS projekt FROM geraet g LEFT JOIN projekt p ON p.id = g.projekt_id WHERE g.code = $1", [code])).rows[0];
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), "handy-"));
  const video = path.join(ordner, "qr.y4m");
  qrVideo("LI-0001", video);
  const b = await starteBrowser({ viewport: { width: 390, height: 844 }, args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`], rechte: ["camera"] });
  try {
    const sp = b.seite;
    // Ohne Freischaltung: verständlicher Hinweis
    await sp.goto(`${s.url}/scanner`);
    await sp.getByLabel("Benutzername").fill("ohne");
    await sp.getByLabel("Passwort").fill(PW);
    await sp.getByRole("button", { name: "Anmelden" }).click();
    await sp.getByText("nicht freigeschaltet").waitFor();
    await sp.getByRole("button", { name: "Abmelden" }).waitFor({ state: "detached" }).catch(() => {});
    await sp.context().clearCookies();
    await sp.goto(`${s.url}/scanner`);
    await sp.getByLabel("Benutzername").fill("lea");
    await sp.getByLabel("Passwort").fill(PW);
    await sp.getByRole("button", { name: "Anmelden" }).click();
    await sp.getByTestId("modi").waitFor();
    await screenshot(sp, "HANDY-01-modi");
    const breite = await sp.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(breite <= 390, `kein seitliches Scrollen am Handy (${breite}px)`);
    // Ausgang: Projekt wählen, Kamera liest LI-0001 → gepackt
    await sp.getByTestId("modus-ausgang").click();
    await sp.getByTestId("projekt-liste").getByRole("button", { name: /P-2027-001 Stadtfest/ }).click();
    await sp.getByTestId("ziel-projekt").getByText("P-2027-001 Stadtfest").waitFor();
    await sp.getByTestId("ergebnis").getByText(/LI-0001 Spot – Gepackt/).waitFor({ timeout: 20000 });
    await screenshot(sp, "HANDY-06-ausgang");
    await sp.waitForTimeout(1500); // Kamera liest weiter – Wiederholsperre verhindert Doppelbuchung
    assert.deepEqual(await status("LI-0001"), { status: "gepackt", projekt: "Stadtfest" });
    assert.equal((await q("SELECT count(*)::int AS n FROM bewegung b JOIN geraet g ON g.id = b.geraet_id WHERE g.code = 'LI-0001' AND b.aktion LIKE 'Gepackt:%'")).rows[0].n, 1);
    // Eingang: Kamera liest LI-0001 → zurück im Lager
    await sp.getByRole("button", { name: "Anderer Modus" }).click();
    await sp.getByTestId("modus-eingang").click();
    await sp.getByTestId("ergebnis").getByText(/LI-0001 Spot – Zurück im Lager/).waitFor({ timeout: 20000 });
    assert.equal((await status("LI-0001")).status, "lager");
    // Schnell-Ausgang: Code eintippen
    await sp.getByRole("button", { name: "Anderer Modus" }).click();
    await sp.getByTestId("modus-schnell").click();
    await sp.getByLabel("Wofür? (optional)").fill("Spot für Probe");
    await sp.getByRole("button", { name: "Los, scannen" }).click();
    await sp.getByTestId("ziel-projekt").getByText(/Schnell-Ausgang Lea Lager ab/).waitFor();
    await sp.getByRole("button", { name: "Kamera aus" }).click();
    await sp.getByTestId("code-eingabe").fill("li2");
    await sp.getByRole("button", { name: "Buchen" }).click();
    await sp.getByTestId("ergebnis").getByText(/LI-0002 Spot – Gepackt/).waitFor();
    await screenshot(sp, "HANDY-04-schnell-ausgang");
    const st = await status("LI-0002");
    assert.equal(st.status, "gepackt");
    assert.match(st.projekt, /^Schnell-Ausgang Lea Lager ab /);
    assert.equal((await q("SELECT notizen FROM projekt WHERE name = $1", [st.projekt])).rows[0].notizen, "Spot für Probe");
  } finally { await b.ende(); await s.ende(); fs.rmSync(ordner, { recursive: true, force: true }); }
});
