const B = "#1747d1", O = "#ff7a1a", N = "#0f1f5c";

function Mark({ bg, fg }: { bg: string; fg: string }) {
  return (
    <>
      <rect x="2" y="2" width="44" height="44" rx="13" fill={bg} />
      <path
        transform="translate(-2.5 0)"
        d="M31 15.5c-2-2-4.6-3-7.5-3-5 0-8.3 2.8-8.3 6.4 0 8 15.8 4.6 15.8 11.6 0 3.6-3.4 6.2-8.3 6.2-3.3 0-6.3-1.3-8.4-3.6"
        fill="none"
        stroke={fg}
        strokeWidth="4.4"
        strokeLinecap="round"
      />
      <circle cx="36" cy="35.2" r="6.6" fill={O} stroke={bg} strokeWidth="2" />
    </>
  );
}

export function Logo({ height = 30, dark = false }: { height?: number; dark?: boolean }) {
  return (
    <svg height={height} width={height * 4.1} viewBox="0 0 196 48" role="img" aria-label="SewaIn">
      {dark ? <Mark bg="#fff" fg={B} /> : <Mark bg={B} fg="#fff" />}
      <text x="56" y="34" fontFamily="var(--font-jakarta), system-ui, sans-serif" fontWeight="800" fontSize="28" letterSpacing="-.5">
        <tspan fill={dark ? "#fff" : N}>Sewa</tspan>
        <tspan fill={O}>In</tspan>
      </text>
    </svg>
  );
}
