// Handy-Scanner /scanner (HANDY-01–06): das Handy als Scanner mit der Kamera.
// Anmeldung mit dem normalen Konto (Cookie wie die Web-Apps). Vier Modi: Produktion, Ausgang, Eingang, Schnell-Ausgang.
// Gebucht wird über POST /api/v1/scan (Spec 5.5), also mit denselben Regeln und Meldungen wie am Arbeitsplatz.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { erstelleApi } from "@lager/client";
import { wendeDesignAn, leseDesign, TestBand } from "@lager/ui/huelle.jsx";
import { Meldung, Knopf, Feld, Eingabe, Icon, Leerzustand, useBestaetigung } from "@lager/ui/bausteine.jsx";
import { fehlerText } from "@lager/ui/texte.js";
import { darf } from "@lager/domain/rechte.js";
import { HANDY_MODI, handyRueckmeldung } from "@lager/domain/scannen.js";
import { datumAnzeige } from "@lager/domain/zeit.js";
import STIL from "@lager/ui/stil.css";
import { KameraBild, kameraMoeglich } from "./kamera.jsx";

const HANDY_STIL = `
body{overscroll-behavior:none}
.hs{max-width:560px;margin:0 auto;min-height:100vh;display:flex;flex-direction:column;padding:0 12px calc(16px + env(safe-area-inset-bottom))}
.hs-kopf{position:sticky;top:0;z-index:5;display:flex;align-items:center;gap:8px;background:var(--lp-dark);border-bottom:2px solid var(--lp-accent);margin:0 -12px 12px;padding:10px 12px;padding-top:calc(10px + env(safe-area-inset-top))}
.hs-kopf strong{font-size:17px;color:var(--lp-strong);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hs-modi{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.hs-modus{display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-height:128px;padding:16px;border-radius:12px;border:1px solid var(--lp-line);background:var(--lp-panel);color:var(--lp-text);font:inherit;text-align:left;cursor:pointer}
.hs-modus strong{font-size:18px;color:var(--lp-strong)}.hs-modus span{font-size:13px;color:var(--lp-sub)}
.hs-modus:active{border-color:var(--lp-accent);background:var(--lp-accent-soft)}
.hs-modus-schnell{grid-column:1/3;min-height:92px;border-color:var(--lp-accent)}
.hs-projekt{display:flex;flex-direction:column;gap:2px;width:100%;padding:12px;border-radius:10px;border:1px solid var(--lp-line);background:var(--lp-panel);color:var(--lp-text);font:inherit;text-align:left;cursor:pointer;margin-bottom:8px}
.hs-projekt strong{color:var(--lp-strong)}.hs-projekt span{font-size:13px;color:var(--lp-sub)}
.hs-ziel{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:10px;background:var(--lp-accent-soft);margin-bottom:10px}
.hs-ziel div{flex:1;min-width:0}.hs-ziel span{display:block;font-size:12px;color:var(--lp-sub)}
.hs-ergebnis{margin:10px 0;padding:14px;border-radius:10px;font-size:17px;font-weight:600;color:#fff;background:#1f6e32}
.hs-ergebnis[data-level="warn"]{background:#8a5a00}.hs-ergebnis[data-level="error"]{background:#a3271d}
.hs-ergebnis ul{margin:6px 0 0;padding-left:18px;font-size:14px;font-weight:400}
.hs-hand{display:flex;gap:8px;margin-top:10px}.hs-hand .lp-feld{flex:1}
.hs-liste{list-style:none;margin:12px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}
.hs-liste li{display:flex;gap:8px;align-items:flex-start;padding:8px 10px;border-radius:8px;background:var(--lp-panel);border-left:4px solid #1f6e32;font-size:14px}
.hs-liste li[data-level="warn"]{border-left-color:#c88a00}.hs-liste li[data-level="error"]{border-left-color:#d1453b}
.hs-liste time{color:var(--lp-sub);font-size:12px;white-space:nowrap}
.hs-fuss{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.hs-fuss .lp-btn{flex:1}
.hs .lp-btn{min-height:48px}
`;
const s = document.createElement("style"); s.textContent = STIL + HANDY_STIL; document.head.appendChild(s);
wendeDesignAn({ ...(leseDesign() || {}), dichte: "gross" });

/* ── Rückmeldung: Vibration + kurzer Ton (WebAudio, kein Download) ── */
let audio = null;
function rueckmelden(level) {
  const r = handyRueckmeldung(level);
  try { navigator.vibrate?.(r.vibration); } catch { /* kein Vibrieren */ }
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const toene = r.ton === "ok" ? [[880, 0.08]] : r.ton === "warnung" ? [[660, 0.08], [660, 0.08]] : [[220, 0.35]];
    let t = audio.currentTime;
    for (const [hz, dauer] of toene) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = hz; g.gain.value = 0.15; o.connect(g); g.connect(audio.destination);
      o.start(t); o.stop(t + dauer); t += dauer + 0.06;
    }
  } catch { /* kein Ton */ }
}

/* ── Anmeldung ── */
function Anmelden({ api, onFertig }) {
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [zwischen, setZwischen] = useState(null);
  const [code, setCode] = useState("");
  const [fehler, setFehler] = useState(null);
  const senden = async (e) => {
    e.preventDefault(); setFehler(null);
    try {
      const r = zwischen ? await api.post("/api/v1/anmelden/totp", { zwischenToken: zwischen, code, art: "web" })
        : await api.post("/api/v1/anmelden", { benutzername: name, passwort: pw, art: "web" });
      if (r.zweiterFaktor) { setZwischen(r.zwischenToken); return; }
      onFertig();
    } catch (x) { setFehler(fehlerText(x)); }
  };
  return (
    <div className="hs">
      <header className="hs-kopf"><Icon name="ScanLine" size={22} /><strong>Handy-Scanner</strong></header>
      <p style={{ marginTop: 0 }}>Melde dich mit deinem Konto an. Danach bleibt das Handy angemeldet.</p>
      {fehler && <Meldung level="error" text={fehler} />}
      <form onSubmit={senden}>
        {!zwischen ? <>
          <Feld label="Benutzername"><Eingabe value={name} autoComplete="username" autoCapitalize="none" onChange={(e) => setName(e.target.value)} /></Feld>
          <Feld label="Passwort"><Eingabe type="password" value={pw} autoComplete="current-password" onChange={(e) => setPw(e.target.value)} /></Feld>
        </> : <Feld label="Code aus der Authenticator-App"><Eingabe value={code} inputMode="numeric" autoComplete="one-time-code" autoFocus onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} /></Feld>}
        <div style={{ marginTop: 12 }}><Knopf art="primaer" type="submit" icon="LogIn" disabled={zwischen ? code.length < 6 : !name.trim() || !pw}>Anmelden</Knopf></div>
      </form>
    </div>
  );
}

/* ── Projekt wählen (Produktion, Ausgang) ── */
function ProjektWahl({ api, onWahl }) {
  const [q, setQ] = useState("");
  const [zeilen, setZeilen] = useState(null);
  const [fehler, setFehler] = useState(null);
  useEffect(() => {
    const t = setTimeout(() => api.get(`/api/v1/scanner/projekte${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`)
      .then((r) => { setZeilen(r.zeilen); setFehler(null); }, (e) => setFehler(fehlerText(e))), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [api, q]);
  return (
    <>
      <p style={{ marginTop: 0 }}>Wähle das Projekt oder scanne seinen Projektcode.</p>
      <Feld label="Suchen"><Eingabe type="search" value={q} placeholder="Nummer, Name oder Kunde" onChange={(e) => setQ(e.target.value)} data-testid="projekt-suche" /></Feld>
      {fehler && <Meldung level="error" text={fehler} />}
      <div style={{ marginTop: 10 }} data-testid="projekt-liste">
        {zeilen && !zeilen.length && <Leerzustand icon="FolderKanban" text="Kein offenes Projekt gefunden. Prüfe die Suche oder nimm den Schnell-Ausgang." />}
        {(zeilen || []).map((p) => (
          <button key={p.id} type="button" className="hs-projekt" onClick={() => onWahl(p)}>
            <strong>{p.nummer} {p.name}</strong>
            <span>{[p.kunde, p.beginn ? datumAnzeige(p.beginn) : "", p.status_text].filter(Boolean).join(" · ")}</span>
          </button>))}
      </div>
    </>
  );
}

/* ── Schnell-Ausgang starten ── */
function SchnellStart({ api, onProjekt }) {
  const [zweck, setZweck] = useState("");
  const [fehler, setFehler] = useState(null);
  return (
    <>
      <p style={{ marginTop: 0 }}>Material ohne Planung rausgeben. Alles landet in deinem offenen Projekt „Schnell-Ausgang“ (bleibt offen, bis es jemand abschließt), damit sichtbar bleibt, was draußen ist.</p>
      {fehler && <Meldung level="error" text={fehler} />}
      <Feld label="Wofür? (optional)"><Eingabe value={zweck} placeholder="z. B. Kabel für Halle 2" onChange={(e) => setZweck(e.target.value)} /></Feld>
      <div style={{ marginTop: 12 }}><Knopf art="primaer" icon="Send" onClick={async () => {
        setFehler(null);
        try { onProjekt((await api.post("/api/v1/scanner/schnell-ausgang", { zweck })).projekt); } catch (e) { setFehler(fehlerText(e)); }
      }}>Los, scannen</Knopf></div>
    </>
  );
}

/* ── Scannen in einem Modus ── */
function Scannen({ api, modusId, projekt, onProjekt, onZurueck }) {
  const m = HANDY_MODI[modusId];
  const [ergebnis, setErgebnis] = useState(null);
  const [liste, setListe] = useState([]);
  const [tasche, setTasche] = useState(null);
  const [kamera, setKamera] = useState(kameraMoeglich());
  const [hand, setHand] = useState("");
  const [fertig, setFertig] = useState(null);
  const [fragen, dialog] = useBestaetigung();
  const lauf = useRef(Promise.resolve());
  const zustand = useRef({ projekt, tasche });
  zustand.current = { projekt, tasche };
  const buche = useCallback((code) => {
    // Nacheinander buchen: die Kamera liefert schneller, als der Server antwortet.
    lauf.current = lauf.current.then(async () => {
      const { projekt: p, tasche: t } = zustand.current;
      let r;
      try {
        r = await api.post("/api/v1/scan", { code, modus: m.scanModus, projekt: p?.id || null, tasche: m.scanModus === "rueckgabe" ? t?.code || null : null });
      } catch (e) { r = { level: "error", text: fehlerText(e), code }; }
      // Projektcode gescannt: in Produktion/Ausgang wird das Projekt gewählt
      if (r.projekt && r.weiter) {
        if (m.projekt === "waehlen") { onProjekt(r.projekt); r = { ...r, level: "ok", text: `Projekt ${r.projekt.nummer} ${r.projekt.name} gewählt. Jetzt Material scannen.` }; }
        else r = { ...r, level: "warn", text: `Das ist der Projektcode ${r.projekt.nummer}. Im Modus ${m.titel} scannst du nur Material.` };
      }
      if (m.scanModus === "rueckgabe" && r.tasche) setTasche(r.tasche);
      const level = r.level === "warning" ? "warn" : r.level || "ok";
      rueckmelden(level);
      setErgebnis({ ...r, level });
      setListe((l) => [{ id: `${Date.now()}-${Math.random()}`, code: r.code || code, text: r.text, level, zeit: new Date() }, ...l].slice(0, 50));
    });
    return lauf.current;
  }, [api, m, onProjekt]);
  const ok = liste.filter((x) => x.level !== "error").length;
  const brauchtProjekt = m.projekt !== "nein" && !projekt;
  return (
    <>
      {dialog}
      {projekt && <div className="hs-ziel" data-testid="ziel-projekt"><Icon name="FolderKanban" size={20} />
        <div><strong>{projekt.nummer} {projekt.name}</strong><span>{m.titel}</span></div>
        {m.projekt === "waehlen" && <Knopf klein onClick={() => onProjekt(null)}>Wechseln</Knopf>}
      </div>}
      {tasche && <div className="hs-ziel" data-testid="tasche"><Icon name="Package" size={20} />
        <div><strong>Tasche {tasche.code}</strong><span>{tasche.offen?.length ? `Noch ${tasche.offen.length} Teil(e) offen` : "Vollständig zurück"}</span></div>
        <Knopf klein onClick={() => setTasche(null)}>Fertig</Knopf>
      </div>}
      {kamera ? <KameraBild elementId="hs-kamera" hoehe={260} onCode={buche} onStatus={(st) => st === "fehler" && setKamera(false)} />
        : <Meldung level="info" text={kameraMoeglich() ? "Kamera aus. Tippe den Code unten ein oder schalte die Kamera an."
          : "Die Kamera geht nur über HTTPS. Öffne den Scanner über die https-Adresse des Servers. Bis dahin: Code unten eintippen."} />}
      {ergebnis && <div className="hs-ergebnis" data-level={ergebnis.level} role={ergebnis.level === "error" ? "alert" : "status"} aria-live="polite" data-testid="ergebnis">
        {ergebnis.text}
        {ergebnis.meldungen?.length > 0 && <ul>{ergebnis.meldungen.map((x, i) => <li key={i}>{x.text}</li>)}</ul>}
      </div>}
      {brauchtProjekt && !ergebnis && <Meldung level="info" text="Scanne zuerst den Projektcode oder wähle das Projekt." />}
      <form className="hs-hand" onSubmit={(e) => { e.preventDefault(); const c = hand.trim(); if (c) { buche(c); setHand(""); } }}>
        <Feld label="Code eintippen"><Eingabe value={hand} autoCapitalize="characters" autoComplete="off" placeholder="z. B. LI-0042" onChange={(e) => setHand(e.target.value)} data-testid="code-eingabe" /></Feld>
        <div style={{ alignSelf: "flex-end" }}><Knopf art="primaer" type="submit" icon="Check" disabled={!hand.trim()}>Buchen</Knopf></div>
      </form>
      {fertig && <Meldung {...fertig} onSchliessen={() => setFertig(null)} />}
      <div className="hs-fuss">
        {kameraMoeglich() && <Knopf icon="Camera" onClick={() => setKamera((k) => !k)}>{kamera ? "Kamera aus" : "Kamera an"}</Knopf>}
        {m.scanModus === "packen" && projekt && <Knopf art="primaer" icon="Truck" disabled={!ok} onClick={async () => {
          if (!(await fragen({ titel: "Ausgang abschließen und verladen?", knopf: "Verladen", text: `${projekt.nummer} ${projekt.name} gilt dann als verladen.` }))) return;
          try { const r = await api.post(`/api/v1/projekte/${projekt.id}/verladen`, {}); setFertig({ level: "success", text: r.text }); }
          catch (e) { setFertig({ level: "error", text: fehlerText(e) }); }
        }}>Fertig & verladen</Knopf>}
        <Knopf icon="ArrowLeft" onClick={onZurueck}>Anderer Modus</Knopf>
      </div>
      <p className="lp-meta" style={{ display: "block", marginTop: 12 }} data-testid="zaehler">{ok} gebucht{liste.length - ok ? `, ${liste.length - ok} Fehler` : ""}</p>
      <ul className="hs-liste" aria-label="Letzte Scans">
        {liste.map((x) => <li key={x.id} data-level={x.level}><div style={{ flex: 1 }}>{x.text}</div>
          <time>{x.zeit.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time></li>)}
      </ul>
    </>
  );
}

/* ── Hülle ── */
function App() {
  const csrf = useRef(null);
  const api = useMemo(() => erstelleApi({ basis: window.location.origin, csrf: () => csrf.current }), []);
  const [nutzer, setNutzer] = useState(undefined); // undefined = lädt, null = abgemeldet
  const [hinweis, setHinweis] = useState(null);
  const [testsystem, setTestsystem] = useState(false);
  const [modus, setModus] = useState(null);
  const [projekt, setProjekt] = useState(null);
  const ladeIch = useCallback(async () => {
    try {
      const r = await api.get("/api/v1/ich");
      csrf.current = r.csrf || null; setTestsystem(!!r.testsystem);
      setHinweis(r.passwortWechseln || r.zweiFaktorEinrichten ? "Dein Konto braucht zuerst ein neues Passwort oder die Zwei-Faktor-Anmeldung. Öffne dafür einmal den Materialplaner im Browser, danach geht der Scanner." : null);
      setNutzer(r.nutzer);
    } catch { setNutzer(null); }
  }, [api]);
  useEffect(() => { ladeIch(); }, [ladeIch]);
  if (nutzer === undefined) return null;
  if (!nutzer) return <><TestBand an={testsystem} /><Anmelden api={api} onFertig={ladeIch} /></>;
  const darfScannen = nutzer.admin || darf(nutzer.rechte, "packen", "w");
  const m = modus && HANDY_MODI[modus];
  const waehleModus = (id) => { setProjekt(null); setModus(id); };
  return (
    <>
      <TestBand an={testsystem} />
      <div className="hs" data-testid="handy-scanner">
        <header className="hs-kopf">
          {m ? <Knopf art="geist" icon="ArrowLeft" aria-label="Zurück zur Modus-Wahl" onClick={() => setModus(null)} /> : <Icon name="ScanLine" size={22} />}
          <strong>{m ? m.titel : "Handy-Scanner"}</strong>
          <span className="lp-meta" style={{ display: "inline" }}>{nutzer.name || nutzer.benutzername}</span>
          {!m && <Knopf art="geist" icon="LogOut" aria-label="Abmelden" onClick={async () => { await api.post("/api/v1/abmelden", {}).catch(() => {}); csrf.current = null; setNutzer(null); }} />}
        </header>
        {hinweis && <Meldung level="warning" text={hinweis} />}
        {!nutzer.handyScanner ? <Meldung level="error" text="Der Handy-Scanner ist für dich nicht freigeschaltet. Bitte einen Admin, ihn unter Verwaltung → Benutzer für dich freizuschalten." /> :
          !darfScannen ? <Meldung level="error" text="Deine Rolle darf nicht scannen und buchen. Bitte die Lagerleitung oder einen Admin, dir das Recht „Packen“ zu geben." /> :
          !m ? <div className="hs-modi" data-testid="modi">
            {Object.entries(HANDY_MODI).map(([id, x]) => (
              <button key={id} type="button" className={`hs-modus${id === "schnell" ? " hs-modus-schnell" : ""}`} data-testid={`modus-${id}`} onClick={() => waehleModus(id)}>
                <Icon name={x.icon} size={26} /><strong>{x.titel}</strong><span>{x.text}</span>
              </button>))}
          </div> :
            m.projekt === "waehlen" && !projekt ? <><ProjektWahl api={api} onWahl={setProjekt} /><h2 className="lp-h2" style={{ marginTop: 16 }}>Oder Projektcode scannen</h2><Scannen key={`${modus}-ohne`} api={api} modusId={modus} projekt={null} onProjekt={setProjekt} onZurueck={() => setModus(null)} /></> :
              m.projekt === "schnell" && !projekt ? <SchnellStart api={api} onProjekt={setProjekt} /> :
                <Scannen key={`${modus}-${projekt?.id || 0}`} api={api} modusId={modus} projekt={projekt} onProjekt={setProjekt} onZurueck={() => setModus(null)} />}
      </div>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
