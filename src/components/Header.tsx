import Link from "next/link";
import { Logo } from "./Logo";
import { LangToggle } from "./LangToggle";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { signOut } from "@/app/actions";

export async function Header() {
  const { lang, t } = await getT();
  const session = isConfigured ? await getSession() : null;
  const user = session?.user;
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/90 backdrop-blur">
      <nav className="container-x flex items-center gap-3 py-2.5 md:py-3">
        <Link href="/" aria-label="SewaIn">
          <Logo height={30} />
        </Link>
        <span className="flex-1" />
        <Link href="/cari" className="hidden md:inline text-sm font-semibold rounded-lg px-2 py-1.5 transition-colors hover:bg-soft hover:text-brand">
          {t.nav_search}
        </Link>
        {user ? (
          <>
            <Link href="/pesanan" className="hidden md:inline text-sm font-semibold rounded-lg px-2 py-1.5 transition-colors hover:bg-soft hover:text-brand">
              {t.nav_bookings}
            </Link>
            <Link href="/chat" className="hidden md:inline text-sm font-semibold rounded-lg px-2 py-1.5 transition-colors hover:bg-soft hover:text-brand">
              {t.nav_chat}
            </Link>
            <Link href="/barang-saya" className="hidden md:inline text-sm font-semibold rounded-lg px-2 py-1.5 transition-colors hover:bg-soft hover:text-brand">
              {t.nav_myitems}
            </Link>
            {session?.isAdmin && (
              <Link href="/admin" className="hidden md:inline text-sm font-semibold text-orange-dark rounded-lg px-2 py-1.5 transition-colors hover:bg-peach">
                {t.nav_admin}
              </Link>
            )}
          </>
        ) : (
          <Link href="/masuk" className="text-sm font-semibold">
            {t.nav_login}
          </Link>
        )}
        <LangToggle lang={lang} />
        {user ? (
          <details className="relative hidden md:block">
            <summary
              className="list-none w-10 h-10 rounded-full bg-orange text-white font-extrabold grid place-items-center cursor-pointer"
              aria-label={t.nav_account}
            >
              {(session?.profile?.full_name || user.email || "?").slice(0, 2).toUpperCase()}
            </summary>
            <div className="absolute right-0 mt-2 w-52 rounded-xl border border-line bg-white shadow-lg p-2 z-20 text-sm font-semibold">
              <Link href="/akun" className="block rounded-lg px-3 py-2 hover:bg-soft">{t.nav_account}</Link>
              <Link href="/pesanan" className="block rounded-lg px-3 py-2 hover:bg-soft">{t.nav_bookings}</Link>
              <Link href="/chat" className="block rounded-lg px-3 py-2 hover:bg-soft">{t.nav_chat}</Link>
              <Link href="/barang-saya" className="block rounded-lg px-3 py-2 hover:bg-soft">{t.nav_myitems}</Link>
              <Link href="/cari" className="block rounded-lg px-3 py-2 hover:bg-soft">{t.nav_search}</Link>
              {session?.isAdmin && (
                <Link href="/admin" className="block rounded-lg px-3 py-2 hover:bg-soft text-orange-dark">{t.nav_admin}</Link>
              )}
              <form action={signOut}>
                <button className="w-full text-left rounded-lg px-3 py-2 hover:bg-soft text-mute cursor-pointer">{t.nav_logout}</button>
              </form>
            </div>
          </details>
        ) : (
          <Link href="/barang-saya/baru" className="btn-orange hidden sm:inline-flex">
            {t.nav_list}
          </Link>
        )}
      </nav>
    </header>
  );
}
