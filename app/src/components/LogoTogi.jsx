export function LogoTogi({ size = 44, variant = "dark", showWordmark = true }) {
  const isLight = variant === "light";
  const main = isLight ? "#F3FAF9" : "#123C40";
  const sub = isLight ? "rgba(243,250,249,0.72)" : "#6A8486";
  const drop1 = isLight ? "#7FE6D8" : "#2F9E95";
  const drop2 = isLight ? "#3DC9B8" : "#1A6F72";
  const iconSize = size;
  const textSize = Math.round(size * 0.95);
  const subSize = Math.max(9, Math.round(size * 0.24));

  return (
    <div
      className="logo-togi"
      style={{ display: "inline-flex", alignItems: "center", gap: size * 0.28 }}
      aria-label="TOGI"
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, filter: isLight ? "drop-shadow(0 6px 18px rgba(0,0,0,0.18))" : "none" }}
      >
        <defs>
          <linearGradient id={`dropG1-${variant}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={drop1} />
            <stop offset="100%" stopColor={drop2} />
          </linearGradient>
          <linearGradient id={`dropG2-${variant}`} x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor={isLight ? "#B6F2EA" : "#6FDCD0"} stopOpacity="0.9" />
            <stop offset="100%" stopColor={drop2} stopOpacity="0.95" />
          </linearGradient>
        </defs>
        <path
          d="M32 4C32 4 12 26.5 12 39.5C12 50.8 20.95 58 32 58C43.05 58 52 50.8 52 39.5C52 26.5 32 4 32 4Z"
          fill={`url(#dropG1-${variant})`}
        />
        <path
          d="M32 11.5C32 11.5 17.5 29.5 17.5 39.8C17.5 47.9 24 53 32 53C40 53 46.5 47.9 46.5 39.8C46.5 29.5 32 11.5 32 11.5Z"
          fill={`url(#dropG2-${variant})`}
        />
        <path
          d="M24 41C25 45.2 28.2 48 32.5 48.8"
          stroke="rgba(255,255,255,0.8)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M25.8 25.5C27.8 22 30.2 18.5 32 16"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="39.5" cy="23" r="2.3" fill="rgba(255,255,255,0.38)" />
      </svg>
      {showWordmark && (
        <div style={{ display: "flex", flexDirection: "column", lineHeight: 1 }}>
          <span
            style={{
              fontFamily: "'Playfair Display', Georgia, serif",
              fontWeight: 700,
              fontSize: textSize,
              letterSpacing: "0.14em",
              color: main,
              lineHeight: 0.95,
              marginTop: size * 0.06,
            }}
          >
            TOGI
          </span>
          <span
            style={{
              fontFamily: "'DM Sans', sans-serif",
              fontSize: subSize,
              fontWeight: 500,
              letterSpacing: "0.28em",
              color: sub,
              marginTop: size * 0.18,
              textTransform: "uppercase",
            }}
          >
            Gestion de stock
          </span>
        </div>
      )}
    </div>
  );
}

export function LogoTogiMark({ size = 40, variant = "dark" }) {
  return <LogoTogi size={size} variant={variant} showWordmark={false} />;
}
