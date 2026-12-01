// Einstieg der vereinten Browser-App (WEB-16). @materialplaner / @productionplaner zeigen beim Bauen
// (scripts/planer-build.cjs) auf src/renderer der beiden App-Repos.
import React from "react";
import { createRoot } from "react-dom/client";
import { VereinteApp } from "@lager/ui/vereint.jsx";
import { SEITEN as SEITEN_M } from "@materialplaner/seiten.jsx";
import { SEITEN as SEITEN_P, beiCode } from "@productionplaner/seiten.jsx";

createRoot(document.getElementById("root")).render(<VereinteApp seitenM={SEITEN_M} seitenP={SEITEN_P} beiCode={beiCode} />);
