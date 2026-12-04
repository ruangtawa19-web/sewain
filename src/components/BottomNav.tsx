"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Labels = { home: string; search: string; bookings: string; chat: string; me: string };

const ICONS: Record<string, React.ReactNode> = {
  home: <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4.5 4.5" />
    </>
  ),
  bookings: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="2.5" />
      <path d="M8 3v4M16 3v4M4 10h16" />
    </>
  ),
  chat: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v10a1.5 1.5 0 0 1-1.5 1.5H9l-5 4z" />,
  me: (
    <>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5" />
    </>
  ),
};

// Menu bawah ala aplikasi, hanya di HP (layar kecil).
export function BottomNav({ loggedIn, labels }: { loggedIn: boolean; labels: Labels }) {
  const path = usePathname();
  // Di ruang chat & halaman login, menu bawah disembunyikan supaya tidak menutupi kolom ketik.
  if (/^\/chat\/[^/]+/.test(path) || path.startsWith("/masuk") || path.startsWith("/reset-password")) return null;

  const tabs = [
    { key: "home", href: "/", label: labels.home, active: path === "/" },
    { key: "search", href: "/cari", label: labels.search, active: path.startsWith("/cari") || path.startsWith("/barang/") },
    { key: "bookings", href: loggedIn ? "/pesanan" : "/masuk?next=/pesanan", label: labels.bookings, active: path.startsWith("/pesanan") },
    { key: "chat", href: loggedIn ? "/chat" : "/masuk?next=/chat", label: labels.chat, active: path.startsWith("/chat") },
    {
      key: "me",
      href: loggedIn ? "/akun" : "/masuk",
      label: labels.me,
      active: path.startsWith("/akun") || path.startsWith("/barang-saya") || path.startsWith("/admin"),
    },
  ];

  return (
    <nav
      className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-line bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]"
      aria-label="Menu"
    >
      <ul className="grid grid-cols-5">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={tab.active ? "page" : undefined}
              className={`relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-bold transition-colors active:scale-95 ${
                tab.active ? "text-brand" : "text-mute"
              }`}
            >
              <span
                className={`absolute top-0 h-[3px] rounded-b-full bg-brand transition-all duration-300 ${tab.active ? "w-8 opacity-100" : "w-0 opacity-0"}`}
              />
              <svg
                viewBox="0 0 24 24"
                className={`w-6 h-6 transition-transform duration-300 ${tab.active ? "scale-110" : ""}`}
                fill={tab.active ? "currentColor" : "none"}
                fillOpacity={tab.active ? 0.15 : 0}
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {ICONS[tab.key]}
              </svg>
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
