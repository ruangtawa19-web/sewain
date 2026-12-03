export function CatIcon({ name, className }: { name: string; className?: string }) {
  return (
    <svg viewBox="0 0 100 80" className={className} aria-hidden="true">
      {name === "tent" ? (
        <g>
          <path d="M10 72 50 14 90 72Z" fill="#ff7a1a" />
          <path d="M50 14 90 72H66Z" fill="#d95d08" />
          <path d="M40 72 50 46 60 72Z" fill="#0f1f5c" />
          <rect x="4" y="71" width="92" height="4" rx="2" fill="#0f1f5c" />
        </g>
      ) : name === "pad" ? (
        <g>
          <path d="M22 28h56c10 0 16 10 16 24 0 12-6 18-12 18-7 0-10-8-16-8H34c-6 0-9 8-16 8-6 0-12-6-12-18 0-14 6-24 16-24Z" fill="#1d2747" />
          <rect x="22" y="40" width="5" height="15" rx="2" fill="#fff" />
          <rect x="17" y="45" width="15" height="5" rx="2" fill="#fff" />
          <circle cx="72" cy="42" r="4" fill="#ff7a1a" />
          <circle cx="80" cy="50" r="4" fill="#1747d1" />
          <circle cx="64" cy="50" r="4" fill="#9fb6ff" />
        </g>
      ) : name === "drone" ? (
        <g>
          <rect x="40" y="38" width="20" height="14" rx="5" fill="#1d2747" />
          <path d="M42 42 22 30M58 42l20-12M42 48 22 60M58 48l20 12" stroke="#1d2747" strokeWidth="4" strokeLinecap="round" />
          <g fill="#ff7a1a">
            <ellipse cx="20" cy="28" rx="14" ry="3" />
            <ellipse cx="80" cy="28" rx="14" ry="3" />
            <ellipse cx="20" cy="62" rx="14" ry="3" />
            <ellipse cx="80" cy="62" rx="14" ry="3" />
          </g>
          <circle cx="50" cy="55" r="4" fill="#1747d1" />
        </g>
      ) : (
        <g>
          <rect x="10" y="22" width="80" height="48" rx="8" fill="#1d2747" />
          <rect x="18" y="14" width="22" height="12" rx="3" fill="#1d2747" />
          <rect x="10" y="22" width="80" height="10" rx="4" fill="#2c3963" />
          <circle cx="54" cy="47" r="19" fill="#0e142b" />
          <circle cx="54" cy="47" r="13" fill="#1747d1" />
          <circle cx="54" cy="47" r="7" fill="#0e142b" />
          <circle cx="50" cy="43" r="3" fill="#9fb6ff" />
          <rect x="74" y="27" width="10" height="5" rx="2" fill="#ff7a1a" />
        </g>
      )}
    </svg>
  );
}

export const catBg: Record<string, string> = { cam: "#eaf0ff", tent: "#fff1e6", pad: "#eef0f5", drone: "#eaf0ff" };
