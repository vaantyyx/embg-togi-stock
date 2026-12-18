import { useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Eye,
  EyeOff,
  Mail,
  Lock,
  User,
  Phone,
  Building2,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
} from "lucide-react";
import { LogoTogi } from "./LogoTogi";
import { BrandPanel } from "./BrandPanel";
import { useStore } from "../store/StoreContext";
import { ServerConfig } from "./ServerConfig";
import { ROLES as ROLE_LABELS } from "../data/catalog";

const ROLES = Object.entries(ROLE_LABELS).map(([value, label]) => ({ value, label }));

const ease = [0.22, 1, 0.36, 1];

const panelVariants = {
  initial: (dir) => ({ opacity: 0, x: dir > 0 ? 32 : -32, filter: "blur(4px)" }),
  animate: { opacity: 1, x: 0, filter: "blur(0px)", transition: { duration: 0.55, ease } },
  exit: (dir) => ({ opacity: 0, x: dir > 0 ? -32 : 32, filter: "blur(4px)", transition: { duration: 0.35, ease } }),
};

function Field({ label, error, children, hint }) {
  return (
    <label className={`field ${error ? "field-error" : ""}`}>
      <span className="field-label">{label}</span>
      <div className="field-input-wrap">{children}</div>
      <div className="field-meta">
        {error ? <span className="field-error-msg">{error}</span> : hint ? <span className="field-hint">{hint}</span> : <span />}
      </div>
    </label>
  );
}

export function AuthPage() {
  const store = useStore();
  const [formError, setFormError] = useState("");
  const [info, setInfo] = useState("");
  const [mode, setMode] = useState("login"); // 'login' | 'register'
  const [dir, setDir] = useState(1);
  const [showPw, setShowPw] = useState(false);
  const [showPw2, setShowPw2] = useState(false);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(null);

  const [login, setLogin] = useState({ email: "", password: "", remember: true });
  const [reg, setReg] = useState({
    fullName: "",
    company: "EMBG TOGI",
    role: "appro",
    email: "",
    phone: "",
    password: "",
    confirm: "",
    accept: false,
  });
  const [touched, setTouched] = useState({});

  const switchMode = (next) => {
    if (next === mode) return;
    setDir(next === "register" ? 1 : -1);
    setSuccess(null);
    setTouched({});
    setFormError("");
    setInfo("");
    setMode(next);
  };

  const loginErrors = useMemo(() => {
    const e = {};
    if (!login.email.trim()) e.email = "L'adresse e-mail est requise.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login.email)) e.email = "Format d'e-mail invalide.";
    if (!login.password) e.password = "Le mot de passe est requis.";
    else if (login.password.length < 6) e.password = "6 caractères minimum.";
    return e;
  }, [login]);

  const regErrors = useMemo(() => {
    const e = {};
    if (!reg.fullName.trim()) e.fullName = "Le nom complet est requis.";
    else if (reg.fullName.trim().length < 3) e.fullName = "Nom trop court.";
    if (!reg.company.trim()) e.company = "Le nom de l'entreprise est requis.";
    if (!reg.email.trim()) e.email = "L'adresse e-mail est requise.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reg.email)) e.email = "Format d'e-mail invalide.";
    if (!reg.phone.trim()) e.phone = "Le numéro de téléphone est requis.";
    else if (reg.phone.replace(/\s/g, "").length < 9) e.phone = "Numéro invalide.";
    if (!reg.password) e.password = "Le mot de passe est requis.";
    else if (reg.password.length < 8) e.password = "8 caractères minimum.";
    if (!reg.confirm) e.confirm = "Veuillez confirmer le mot de passe.";
    else if (reg.confirm !== reg.password) e.confirm = "Les mots de passe ne correspondent pas.";
    if (!reg.accept) e.accept = "Vous devez accepter les conditions.";
    return e;
  }, [reg]);

  const showErr = (key) => touched[key];
  const touch = (key) => setTouched((t) => ({ ...t, [key]: true }));
  const touchAll = (keys) => setTouched((t) => ({ ...t, ...Object.fromEntries(keys.map((k) => [k, true])) }));

  const handleLogin = async (e) => {
    e.preventDefault();
    touchAll(["email", "password"]);
    if (Object.keys(loginErrors).length > 0) return;
    setLoading(true);
    setFormError("");
    try {
      await store.login(login.email, login.password, login.remember);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    touchAll(["fullName", "company", "role", "email", "phone", "password", "confirm", "accept"]);
    if (Object.keys(regErrors).length > 0) return;
    setLoading(true);
    setFormError("");
    try {
      await store.register(reg);
      setSuccess({ type: "register", name: reg.fullName.split(" ")[0] });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-frame">
        <BrandPanel />

        <div className="auth-main">
          <div className="auth-main-inner">
            <motion.div
              className="auth-topbar"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease }}
            >
              <div className="auth-brand-mobile">
                <LogoTogi size={34} variant="dark" />
              </div>
              <div className="auth-topbar-right">
                <span className="auth-topbar-note">
                  {mode === "login" ? "Nouveau sur la plateforme ?" : "Déjà inscrit ?"}
                </span>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => switchMode(mode === "login" ? "register" : "login")}
                >
                  {mode === "login" ? "Créer un compte" : "Se connecter"}
                </button>
              </div>
            </motion.div>

            <div className="auth-content">
              <AnimatePresence mode="wait" custom={dir}>
                {success ? (
                  <motion.div
                    key="success"
                    className="success-panel"
                    initial={{ opacity: 0, y: 20, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.5, ease }}
                  >
                    <div className="success-icon-wrap">
                      <div className="success-icon-ring" />
                      <CheckCircle2 size={34} className="success-icon" />
                    </div>
                    <p className="success-eyebrow">
                      {success.type === "login" ? "Connexion réussie" : "Compte créé"}
                    </p>
                    <h1 className="success-title">
                      {success.type === "login" ? `Bienvenue, ${success.name}.` : `Bienvenue chez TOGI, ${success.name}.`}
                    </h1>
                    <p className="success-text">
                      {success.type === "login"
                        ? "Votre espace de gestion de stock est prêt. L'interface principale sera disponible dans la prochaine étape."
                        : "Votre compte a été créé avec succès. Vous pourrez vous connecter dès que le responsable administration aura validé votre accès."}
                    </p>
                    <div className="success-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          setSuccess(null);
                          if (success.type === "register") switchMode("login");
                        }}
                      >
                        <span>{success.type === "register" ? "Aller à la connexion" : "Continuer"}</span>
                        <ArrowRight size={18} />
                      </button>
                      <button type="button" className="btn-link" onClick={() => { setSuccess(null); setLogin({email:"",password:"",remember:true}); setReg({fullName:"",company:"EMBG TOGI",role:"appro",email:"",phone:"",password:"",confirm:"",accept:false}); }}>
                        Revenir à l'accueil
                      </button>
                    </div>
                    <div className="success-note">
                      <ShieldCheck size={16} />
                      <span>Session sécurisée &bull; EMBG TOGI</span>
                    </div>
                  </motion.div>
                ) : mode === "login" ? (
                  <motion.div
                    key="login"
                    custom={dir}
                    variants={panelVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                  >
                    <div className="auth-heading">
                      <p className="auth-eyebrow">Espace sécurisé</p>
                      <h1 className="auth-title">Connexion</h1>
                      <p className="auth-subtitle">
                        Accédez à votre tableau de bord de gestion de stock.
                      </p>
                    </div>

                    <form className="auth-form" onSubmit={handleLogin} noValidate>
                      <Field label="Adresse e-mail" error={showErr("email") && loginErrors.email}>
                        <span className="field-icon"><Mail size={18} /></span>
                        <input
                          type="email"
                          className="field-input"
                          placeholder="nom@togi.dz"
                          value={login.email}
                          onChange={(e) => setLogin({ ...login, email: e.target.value })}
                          onBlur={() => touch("email")}
                          autoComplete="email"
                          spellCheck={false}
                        />
                      </Field>

                      <Field label="Mot de passe" error={showErr("password") && loginErrors.password}>
                        <span className="field-icon"><Lock size={18} /></span>
                        <input
                          type={showPw ? "text" : "password"}
                          className="field-input"
                          placeholder="Votre mot de passe"
                          value={login.password}
                          onChange={(e) => setLogin({ ...login, password: e.target.value })}
                          onBlur={() => touch("password")}
                          autoComplete="current-password"
                        />
                        <button
                          type="button"
                          className="field-toggle"
                          onClick={() => setShowPw((v) => !v)}
                          aria-label={showPw ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                          tabIndex={-1}
                        >
                          {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </Field>

                      <div className="form-row form-row-between">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={login.remember}
                            onChange={(e) => setLogin({ ...login, remember: e.target.checked })}
                          />
                          <span className="check-box" aria-hidden="true">
                            <svg viewBox="0 0 12 10" width="12" height="10"><path d="M1 5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          </span>
                          <span className="check-label">Se souvenir de moi</span>
                        </label>
                        <button type="button" className="btn-link btn-link-muted" onClick={() => setInfo("Demandez au responsable administration de réinitialiser votre mot de passe (Paramètres → Utilisateurs).")}>
                          Mot de passe oublié ?
                        </button>
                      </div>

                      {(formError || info) && <p className={`auth-msg ${formError ? "auth-msg-error" : ""}`} role="alert">{formError || info}</p>}
                      <button type="submit" className={`btn-primary btn-full ${loading ? "is-loading" : ""}`} disabled={loading}>
                        <span>{loading ? "Connexion en cours..." : "Se connecter"}</span>
                        {!loading && <ArrowRight size={18} />}
                        {loading && <span className="btn-spinner" aria-hidden="true" />}
                      </button>
                    </form>

                    <div className="auth-divider">
                      <span />
                      <p>Accès réservé au personnel autorisé</p>
                      <span />
                    </div>

                    <p className="auth-footnote">
                      En vous connectant, vous accédez au système d&apos;information de
                      <strong> EMBG TOGI</strong>. Toute activité est susceptible d&apos;être journalisée.
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="register"
                    custom={dir}
                    variants={panelVariants}
                    initial="initial"
                    animate="animate"
                    exit="exit"
                  >
                    <div className="auth-heading">
                      <p className="auth-eyebrow">Nouveau compte</p>
                      <h1 className="auth-title">Créer un compte</h1>
                      <p className="auth-subtitle">
                        Rejoignez la plateforme TOGI Stock pour gérer vos opérations.
                      </p>
                    </div>

                    <form className="auth-form" onSubmit={handleRegister} noValidate>
                      <div className="form-grid">
                        <Field label="Nom complet" error={showErr("fullName") && regErrors.fullName}>
                          <span className="field-icon"><User size={18} /></span>
                          <input
                            type="text"
                            className="field-input"
                            placeholder="Prénom et nom"
                            value={reg.fullName}
                            onChange={(e) => setReg({ ...reg, fullName: e.target.value })}
                            onBlur={() => touch("fullName")}
                            autoComplete="name"
                          />
                        </Field>

                        <Field label="Entreprise" error={showErr("company") && regErrors.company}>
                          <span className="field-icon"><Building2 size={18} /></span>
                          <input
                            type="text"
                            className="field-input"
                            placeholder="Nom de l'entreprise"
                            value={reg.company}
                            onChange={(e) => setReg({ ...reg, company: e.target.value })}
                            onBlur={() => touch("company")}
                            autoComplete="organization"
                          />
                        </Field>
                      </div>

                      <div className="form-grid">
                        <Field label="Adresse e-mail" error={showErr("email") && regErrors.email}>
                          <span className="field-icon"><Mail size={18} /></span>
                          <input
                            type="email"
                            className="field-input"
                            placeholder="nom@togi.dz"
                            value={reg.email}
                            onChange={(e) => setReg({ ...reg, email: e.target.value })}
                            onBlur={() => touch("email")}
                            autoComplete="email"
                            spellCheck={false}
                          />
                        </Field>

                        <Field label="Téléphone" error={showErr("phone") && regErrors.phone}>
                          <span className="field-icon"><Phone size={18} /></span>
                          <input
                            type="tel"
                            className="field-input"
                            placeholder="0X XX XX XX XX"
                            value={reg.phone}
                            onChange={(e) => setReg({ ...reg, phone: e.target.value })}
                            onBlur={() => touch("phone")}
                            autoComplete="tel"
                          />
                        </Field>
                      </div>

                      <Field label="Rôle / fonction" hint="Définit les droits d'accès (validés par l'administrateur).">
                        <span className="field-icon">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" strokeLinecap="round"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" strokeLinecap="round"/></svg>
                        </span>
                        <select
                          className="field-input field-select"
                          value={reg.role}
                          onChange={(e) => setReg({ ...reg, role: e.target.value })}
                        >
                          {ROLES.map((r) => (
                            <option key={r.value} value={r.value}>{r.label}</option>
                          ))}
                        </select>
                        <span className="field-caret" aria-hidden="true">
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                        </span>
                      </Field>

                      <div className="form-grid">
                        <Field label="Mot de passe" error={showErr("password") && regErrors.password} hint={!showErr("password") || !regErrors.password ? "8 caractères minimum." : undefined}>
                          <span className="field-icon"><Lock size={18} /></span>
                          <input
                            type={showPw ? "text" : "password"}
                            className="field-input"
                            placeholder="Créer un mot de passe"
                            value={reg.password}
                            onChange={(e) => setReg({ ...reg, password: e.target.value })}
                            onBlur={() => touch("password")}
                            autoComplete="new-password"
                          />
                          <button type="button" className="field-toggle" onClick={() => setShowPw((v) => !v)} aria-label={showPw ? "Masquer" : "Afficher"} tabIndex={-1}>
                            {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </Field>

                        <Field label="Confirmer le mot de passe" error={showErr("confirm") && regErrors.confirm}>
                          <span className="field-icon"><Lock size={18} /></span>
                          <input
                            type={showPw2 ? "text" : "password"}
                            className="field-input"
                            placeholder="Répéter le mot de passe"
                            value={reg.confirm}
                            onChange={(e) => setReg({ ...reg, confirm: e.target.value })}
                            onBlur={() => touch("confirm")}
                            autoComplete="new-password"
                          />
                          <button type="button" className="field-toggle" onClick={() => setShowPw2((v) => !v)} aria-label={showPw2 ? "Masquer" : "Afficher"} tabIndex={-1}>
                            {showPw2 ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </Field>
                      </div>

                      <div className="field-accept">
                        <label className="check">
                          <input
                            type="checkbox"
                            checked={reg.accept}
                            onChange={(e) => { setReg({ ...reg, accept: e.target.checked }); touch("accept"); }}
                          />
                          <span className="check-box" aria-hidden="true">
                            <svg viewBox="0 0 12 10" width="12" height="10"><path d="M1 5l3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          </span>
                          <span className="check-label">
                            J&apos;accepte les <button type="button" className="btn-link-inline" onClick={() => setInfo("Les conditions d'utilisation seront définies avec l'administration.")}>conditions d&apos;utilisation</button> et la politique de confidentialité.
                          </span>
                        </label>
                        {showErr("accept") && regErrors.accept && <span className="field-error-msg" style={{marginTop:6, display:'block'}}>{regErrors.accept}</span>}
                      </div>

                      {(formError || info) && <p className={`auth-msg ${formError ? "auth-msg-error" : ""}`} role="alert">{formError || info}</p>}
                      <button type="submit" className={`btn-primary btn-full ${loading ? "is-loading" : ""}`} disabled={loading}>
                        <span>{loading ? "Création du compte..." : "Créer mon compte"}</span>
                        {!loading && <ArrowRight size={18} />}
                        {loading && <span className="btn-spinner" aria-hidden="true" />}
                      </button>
                    </form>

                    <p className="auth-footnote" style={{marginTop: 18}}>
                      Votre compte sera soumis à validation avant l&apos;activation des droits d&apos;accès.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            <ServerConfig compact />
            <footer className="auth-footer">
              <span>&copy; 2026 EMBG TOGI</span>
              <span className="auth-footer-sep" />
              <span>Usine de Chorfa, Bouira</span>
              <span className="auth-footer-sep" />
              <span>v0.1</span>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}

