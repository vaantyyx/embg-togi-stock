import { useState } from "react";
import { Server, HardDrive, CheckCircle2, AlertOctagon } from "lucide-react";
import { getServerUrl, setServerUrl, setToken, suggestedServerUrl, testServer } from "../store/remote";

/** Choix du mode de données : local (cet appareil) ou serveur PostgreSQL partagé. */
export function ServerConfig({ compact }) {
  const current = getServerUrl();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState(current || suggestedServerUrl());
  const [test, setTest] = useState(null); // null | "pending" | true | false

  const apply = (value) => {
    setServerUrl(value);
    setToken("");
    window.location.reload();
  };
  const runTest = async () => {
    setTest("pending");
    setTest(await testServer(url));
  };

  return (
    <div className={`server-config ${compact ? "is-compact" : ""}`}>
      <div className="server-line">
        {current ? <Server size={16} /> : <HardDrive size={16} />}
        <span>{current ? <>Serveur partagé : <strong>{current}</strong></> : <>Mode local : données sur cet appareil</>}</span>
        <button type="button" className="btn-text" onClick={() => setOpen((o) => !o)}>{open ? "Fermer" : "Configurer"}</button>
      </div>
      {open && (
        <div className="server-form">
          <label className="ff">
            <span className="ff-label">Adresse du serveur</span>
            <input className="input" value={url} onChange={(e) => { setUrl(e.target.value); setTest(null); }} placeholder="https://togi-stock-api.onrender.com" spellCheck={false} />
            <span className="ff-msg">En ligne : https://togi-stock-api.onrender.com · local : http://localhost:3001 (PC), http://10.0.2.2:3001 (émulateur)</span>
          </label>
          {test === true && <p className="server-ok"><CheckCircle2 size={15} /> Serveur et base PostgreSQL joignables.</p>}
          {test === false && <p className="server-ko"><AlertOctagon size={15} /> Serveur injoignable.</p>}
          <div className="server-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={runTest} disabled={test === "pending"}>Tester</button>
            <button type="button" className="btn btn-primary btn-sm" disabled={test !== true} onClick={() => apply(url)}>Utiliser ce serveur</button>
            {current && <button type="button" className="btn btn-ghost btn-sm" onClick={() => apply("")}>Revenir au mode local</button>}
          </div>
        </div>
      )}
    </div>
  );
}
