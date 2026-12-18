import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard, Boxes, ArrowLeftRight, Truck, CalendarClock, ClipboardCheck,
  Bell, BarChart3, Settings, LogOut, Plus, Menu, X,
} from "lucide-react";
import { LogoTogi } from "./LogoTogi";
import { useStore } from "../store/StoreContext";
import { ROLES } from "../data/catalog";
import { expiryState, sumStock } from "../lib/stock";
import { MovementForm } from "./MovementForm";

const QuickContext = createContext(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useQuick = () => useContext(QuickContext);

export const NAV = [
  { to: "/", label: "Tableau de bord", short: "Accueil", icon: LayoutDashboard, end: true },
  { to: "/stock", label: "Stock", short: "Stock", icon: Boxes },
  { to: "/mouvements", label: "Mouvements", short: "Mouvements", icon: ArrowLeftRight },
  { to: "/transferts", label: "Transferts", icon: Truck },
  { to: "/lots", label: "Lots & péremption", icon: CalendarClock },
  { to: "/inventaires", label: "Inventaires", icon: ClipboardCheck },
  { to: "/alertes", label: "Alertes", short: "Alertes", icon: Bell, badge: "alerts" },
  { to: "/rapports", label: "Rapports", icon: BarChart3 },
  { to: "/parametres", label: "Paramètres", icon: Settings },
];
const MOBILE_NAV = ["/", "/stock", "/mouvements", "/alertes"];

export function useAlertCount() {
  const { overview, stock, state } = useStore();
  return useMemo(() => {
    const st = overview.filter((o) => ["rupture", "critique", "bas"].includes(o.status)).length;
    const exp = state.lots.filter((l) => {
      const e = expiryState(l);
      return e.days != null && e.days <= 30 && sumStock(stock, { productId: l.productId, lotId: l.id }) > 0;
    }).length;
    const inc = new Set(state.movements.filter((m) => m.status !== "annule" && m.outcome === "constat").map((m) => m.docRef)).size;
    return st + exp + inc;
  }, [overview, stock, state]);
}

function initials(name = "") {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
}

export function AppShell() {
  const { user, logout, state, sync } = useStore();
  const [movement, setMovement] = useState(null); // { type?, productId? }
  const [drawer, setDrawer] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  useEffect(() => {
    let t;
    const on = (e) => {
      setToastMsg(e.detail);
      clearTimeout(t);
      t = setTimeout(() => setToastMsg(null), 3500);
    };
    window.addEventListener("togi:toast", on);
    return () => { window.removeEventListener("togi:toast", on); clearTimeout(t); };
  }, []);
  const alertCount = useAlertCount();
  const location = useLocation();

  const quick = useMemo(() => ({ openMovement: (preset = {}) => setMovement(preset) }), []);
  // Fermer le formulaire et le menu lors d'un changement de page.
  useEffect(() => {
    setMovement(null); // eslint-disable-line react-hooks/set-state-in-effect
    setDrawer(false);
  }, [location.pathname]);

  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)));

  const navItems = (onClick) =>
    NAV.map((n) => (
      <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `nav-item ${isActive ? "is-active" : ""}`} onClick={onClick}>
        <n.icon size={19} aria-hidden="true" />
        <span>{n.label}</span>
        {n.badge && alertCount > 0 && <span className="nav-badge">{alertCount}</span>}
      </NavLink>
    ));

  return (
    <QuickContext.Provider value={quick}>
      <div className="shell">
        <aside className="sidebar">
          <div className="sidebar-brand">
            <LogoTogi size={34} variant="light" />
          </div>
          <button type="button" className="btn btn-accent sidebar-cta" onClick={() => setMovement({})}>
            <Plus size={18} /> Nouveau mouvement
          </button>
          <nav className="sidebar-nav" aria-label="Navigation principale">{navItems()}</nav>
          <div className="sidebar-user">
            <span className="avatar">{initials(user.name)}</span>
            <div className="sidebar-user-text">
              <strong>{user.name}</strong>
              <span>{ROLES[user.role]}</span>
            </div>
            <button type="button" className="icon-btn icon-btn-light" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter">
              <LogOut size={18} />
            </button>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <button type="button" className="icon-btn topbar-menu" onClick={() => setDrawer(true)} aria-label="Menu">
              <Menu size={22} />
            </button>
            <div className="topbar-title">
              <span className="topbar-crumb">{state.settings.company}</span>
              <strong>{current?.label || ""}</strong>
            </div>
            <div className="topbar-right">
              {sync !== "local" && (
                <span className={`sync-pill sync-${sync}`} title={sync === "online" ? "Données partagées via le serveur PostgreSQL" : "Serveur injoignable : les saisies seront envoyées au retour de la connexion"}>
                  <i />{sync === "online" ? "Synchronisé" : sync === "connecting" ? "Connexion…" : "Hors ligne"}
                </span>
              )}
              <span className="topbar-date">{new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}</span>
              <button type="button" className="btn btn-primary topbar-cta" onClick={() => setMovement({})}>
                <Plus size={17} /> <span>Mouvement</span>
              </button>
            </div>
          </header>

          <main className="content">
            <Outlet />
          </main>
        </div>

        {/* Navigation mobile */}
        <nav className="bottom-nav" aria-label="Navigation mobile">
          {NAV.filter((n) => MOBILE_NAV.includes(n.to)).slice(0, 2).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `bn-item ${isActive ? "is-active" : ""}`}>
              <n.icon size={21} /><span>{n.short}</span>
            </NavLink>
          ))}
          <button type="button" className="bn-fab" onClick={() => setMovement({})} aria-label="Nouveau mouvement">
            <Plus size={26} />
          </button>
          {NAV.filter((n) => MOBILE_NAV.includes(n.to)).slice(2).map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => `bn-item ${isActive ? "is-active" : ""}`}>
              <span className="bn-icon"><n.icon size={21} />{n.badge && alertCount > 0 && <i className="bn-dot">{alertCount}</i>}</span>
              <span>{n.short}</span>
            </NavLink>
          ))}
        </nav>

        <AnimatePresence>
          {drawer && (
            <motion.div className="drawer-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)}>
              <motion.aside
                className="drawer"
                initial={{ x: "-100%" }}
                animate={{ x: 0, transition: { duration: 0.3, ease: [0.22, 1, 0.36, 1] } }}
                exit={{ x: "-100%", transition: { duration: 0.2 } }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="drawer-head">
                  <LogoTogi size={30} variant="light" />
                  <button type="button" className="icon-btn icon-btn-light" onClick={() => setDrawer(false)} aria-label="Fermer le menu"><X size={20} /></button>
                </div>
                <nav className="sidebar-nav">{navItems(() => setDrawer(false))}</nav>
                <div className="sidebar-user">
                  <span className="avatar">{initials(user.name)}</span>
                  <div className="sidebar-user-text"><strong>{user.name}</strong><span>{ROLES[user.role]}</span></div>
                  <button type="button" className="icon-btn icon-btn-light" onClick={logout} aria-label="Se déconnecter"><LogOut size={18} /></button>
                </div>
              </motion.aside>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {toastMsg && (
            <motion.div className={`toast toast-${toastMsg.tone}`} role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }}>
              {toastMsg.message}
            </motion.div>
          )}
        </AnimatePresence>

        <MovementForm open={!!movement} preset={movement || {}} onClose={() => setMovement(null)} />
      </div>
    </QuickContext.Provider>
  );
}
