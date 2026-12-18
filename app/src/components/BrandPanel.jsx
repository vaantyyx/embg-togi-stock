export function BrandPanel() {
  return (
    <div className="brand-panel">
      <div className="brand-panel-bg" aria-hidden="true">
        <div className="bp-orb bp-orb-a" />
        <div className="bp-orb bp-orb-b" />
        <div className="bp-orb bp-orb-c" />
        <div className="bp-grid" />
        <svg className="bp-drop bp-drop-1" viewBox="0 0 64 64" fill="none">
          <path d="M32 4C32 4 12 26.5 12 39.5C12 50.8 20.95 58 32 58C43.05 58 52 50.8 52 39.5C52 26.5 32 4 32 4Z" fill="url(#bpD1)"/>
          <defs><linearGradient id="bpD1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#7FE6D8"/><stop offset="100%" stopColor="#1A7A7A"/></linearGradient></defs>
        </svg>
        <svg className="bp-drop bp-drop-2" viewBox="0 0 64 64" fill="none">
          <path d="M32 4C32 4 12 26.5 12 39.5C12 50.8 20.95 58 32 58C43.05 58 52 50.8 52 39.5C52 26.5 32 4 32 4Z" fill="url(#bpD2)"/>
          <defs><linearGradient id="bpD2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#A8F0E6"/><stop offset="100%" stopColor="#3AAFA3"/></linearGradient></defs>
        </svg>
        <svg className="bp-drop bp-drop-3" viewBox="0 0 64 64" fill="none">
          <path d="M32 4C32 4 12 26.5 12 39.5C12 50.8 20.95 58 32 58C43.05 58 52 50.8 52 39.5C52 26.5 32 4 32 4Z" fill="url(#bpD3)"/>
          <defs><linearGradient id="bpD3" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stopColor="#6DD6C8"/><stop offset="100%" stopColor="#1F8A84"/></linearGradient></defs>
        </svg>
        <div className="bp-ring bp-ring-1" />
        <div className="bp-ring bp-ring-2" />
        <div className="bp-line bp-line-1" />
        <div className="bp-line bp-line-2" />
      </div>

      <div className="brand-panel-content">
        <div className="bp-top">
          <div className="bp-kicker">
            <span className="bp-kicker-dot" />
            <span>EMBG TOGI &middot; Chorfa, Bouira</span>
          </div>
        </div>

        <div className="bp-hero">
          <p className="bp-eyebrow">Plateforme de gestion</p>
          <h2 className="bp-title">
            La maîtrise de
            <span className="bp-title-accent"> votre stock,</span>
            <br />en toute clarté.
          </h2>
          <p className="bp-lead">
            Suivez vos matières premières, votre production et vos livraisons
            depuis une interface unique, fiable et pensée pour l&apos;usine.
          </p>
        </div>

        <div className="bp-features">
          <div className="bp-feature">
            <div className="bp-feature-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M20 7l-8 8-4-4-5 5" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M16 7h4v4" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <div>
              <p className="bp-feature-title">Traçabilité en temps réel</p>
              <p className="bp-feature-text">Lots, mouvements et stocks synchronisés.</p>
            </div>
          </div>
          <div className="bp-feature">
            <div className="bp-feature-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M9 12l2 2 4-5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <div>
              <p className="bp-feature-title">Contrôle &amp; fiabilité</p>
              <p className="bp-feature-text">Validation, historique et droits par rôle.</p>
            </div>
          </div>
        </div>

        <div className="bp-bottom">
          <div className="bp-stats">
            <div className="bp-stat">
              <span className="bp-stat-value">3</span>
              <span className="bp-stat-label">Dépôts</span>
            </div>
            <div className="bp-stat-sep" />
            <div className="bp-stat">
              <span className="bp-stat-value">MP + PF</span>
              <span className="bp-stat-label">Flux maîtrisés</span>
            </div>
            <div className="bp-stat-sep" />
            <div className="bp-stat">
              <span className="bp-stat-value">24/7</span>
              <span className="bp-stat-label">Visibilité</span>
            </div>
          </div>
          <p className="bp-footnote">Eau minérale &amp; boissons gazeuses &bull; Algérie</p>
        </div>
      </div>
    </div>
  );
}
