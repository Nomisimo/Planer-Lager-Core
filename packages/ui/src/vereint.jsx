// WEB-16: Materialplaner und Productionplaner als eine Browser-App (/planer/). Optional – die Einzel-Apps bleiben.
// Seiten beider Apps in einer Hülle, ein Menü ohne „fremde“ Einträge, Codefeld und Sprünge bleiben im selben Fenster.
import React from "react";
import { AppHuelle } from "./huelle.jsx";
import { Startseite as Uebersicht } from "./uebersicht.jsx";
import { vereineSeiten } from "./menue.js";

/** Schnellzugriff der gemeinsamen Startseite: das Wichtigste aus beiden Apps. */
export const SCHNELL_VEREINT = [
  { titel: "Neues Projekt", icon: "Plus", pfad: "/projekte/neu" },
  { titel: "Projekte", icon: "FolderKanban", pfad: "/projekte" },
  { titel: "Angebote", icon: "FileText", pfad: "/angebote" },
  { titel: "Code scannen", icon: "ScanLine", pfad: "/scan" },
  { titel: "Geräte", icon: "Package", pfad: "/geraete" },
  { titel: "Material", icon: "Boxes", pfad: "/material" },
  { titel: "Kalender", icon: "CalendarDays", pfad: "/kalender" },
];

export function VereinteStartseite() {
  return <Uebersicht untertitel="Aufträge, Material und Lager" schnell={SCHNELL_VEREINT} />;
}

/**
 * @param {{seitenM: {muster: string, Komponente: any}[], seitenP: {muster: string, Komponente: any}[], beiCode: (code: string, ctx: any) => void}} props
 * beiCode: Codefeld des Productionplaners (Projekt → hier, Gerät → „andere App“ = hier, sonst Suche).
 */
export function VereinteApp({ seitenM, seitenP, beiCode }) {
  const seiten = vereineSeiten([{ muster: "/", Komponente: VereinteStartseite }], seitenP, seitenM);
  return <AppHuelle app="beide" seiten={seiten} onCode={beiCode} />;
}
