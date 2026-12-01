// HANDY-07: Eintrag „Handy-Scanner“ im eigenen Profil (Kopfleiste), nur wenn für diese Person freigeschaltet.
// Zeigt Link und QR-Code: mit dem Handy abfotografieren, dort einmal anmelden, fertig.
import React, { useState } from "react";
import { Icon, Knopf, Meldung, Modal, useDaten } from "./bausteine.jsx";
import { useLager } from "./kontext.js";

function HandyScannerDialog({ onSchliessen }) {
  const { api } = useLager();
  const d = useDaten(() => api.get("/api/v1/scanner/link"), []);
  return (
    <Modal titel="Handy-Scanner" breite={420} onSchliessen={onSchliessen} fuss={<Knopf art="primaer" onClick={onSchliessen}>Schließen</Knopf>}>
      {d.fehler && <Meldung level="error" text={d.fehler} />}
      <p style={{ marginTop: 0 }}>Fotografiere den Code mit der Handy-Kamera und öffne den Link. Dort meldest du dich einmal mit deinem Konto an. Tipp: „Zum Home-Bildschirm hinzufügen“, dann ist der Scanner wie eine App da.</p>
      {d.daten && <>
        <div data-testid="scanner-qr" role="img" aria-label="QR-Code zum Handy-Scanner" style={{ background: "#fff", padding: 12, borderRadius: 8, width: 244, margin: "0 auto" }}
          dangerouslySetInnerHTML={{ __html: d.daten.qr_svg }} />
        <p style={{ textAlign: "center", wordBreak: "break-all" }}><a href={d.daten.url} target="_blank" rel="noreferrer" data-testid="scanner-link">{d.daten.url}</a></p>
        <p className="lp-hinweis">Die Kamera geht am Handy nur über HTTPS. Modi: Produktion, Ausgang, Eingang, Schnell-Ausgang.</p>
      </>}
    </Modal>
  );
}

/** Knopf in der Kopfleiste; unsichtbar, solange der Handy-Scanner nicht freigeschaltet ist. */
export function HandyScannerKnopf() {
  const { nutzer } = useLager();
  const [offen, setOffen] = useState(false);
  if (!nutzer?.handyScanner) return null;
  return (
    <>
      <button className="lp-btn lp-btn-geist lp-btn-klein" data-testid="handy-scanner-knopf" title="Handy-Scanner: Handy als Scanner nutzen" aria-label="Handy-Scanner" onClick={() => setOffen(true)}><Icon name="ScanLine" size={14} /></button>
      {offen && <HandyScannerDialog onSchliessen={() => setOffen(false)} />}
    </>
  );
}
