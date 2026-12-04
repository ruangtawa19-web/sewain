import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { KtpBanner } from "@/components/KtpBanner";
import { getT } from "@/lib/lang";
import { BottomNav } from "@/components/BottomNav";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["400", "500", "600", "700", "800"] });

export const metadata: Metadata = {
  title: "SewaIn — Sewa barang dari orang di sekitarmu",
  description: "Sewa kamera, alat camping, konsol game, dan drone dari pemilik terverifikasi di Jakarta, Bandung, dan Surabaya.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { lang, t } = await getT();
  const loggedIn = isConfigured ? Boolean((await getSession()).user) : false;
  return (
    <html lang={lang} className={`${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <Header />
        <KtpBanner />
        <main className="flex-1 pb-[calc(68px+env(safe-area-inset-bottom))] md:pb-0">{children}</main>
        <Footer t={t} />
        <BottomNav
          loggedIn={loggedIn}
          labels={{ home: t.nav_home, search: t.nav_search_short, bookings: t.nav_bookings, chat: t.nav_chat, me: t.nav_me }}
        />
      </body>
    </html>
  );
}
