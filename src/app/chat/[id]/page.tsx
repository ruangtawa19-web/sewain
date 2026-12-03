import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { ChatRoom, type Msg } from "./ChatRoom";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ChatPage({ params }: PageProps<"/chat/[id]">) {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { supabase, user } = await getSession();
  if (!user) redirect(`/masuk?next=/chat/${id}`);

  const { data: conv } = await supabase
    .from("conversations")
    .select("id, item_id, item_title, owner_id, renter_id")
    .eq("id", id)
    .maybeSingle();
  if (!conv) notFound();
  const otherId = conv.owner_id === user.id ? conv.renter_id : conv.owner_id;

  const [{ data: other }, { data: msgs }, { data: booking }] = await Promise.all([
    supabase.from("public_profiles").select("full_name").eq("id", otherId).maybeSingle(),
    supabase.from("messages").select("id, sender_id, body, created_at").eq("conversation_id", id).order("id", { ascending: false }).limit(200),
    supabase
      .from("bookings")
      .select("id")
      .eq("item_id", conv.item_id)
      .eq("renter_id", conv.renter_id)
      .in("status", ["pending_payment", "paid", "completed"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  return (
    <div className="container-x py-4 max-w-2xl flex flex-col" style={{ minHeight: "calc(100dvh - 140px)" }}>
      <div className="flex items-center gap-3 border-b border-line pb-3 mb-2">
        <Link href="/chat" className="text-mute text-xl" aria-label={t.chat_h}>←</Link>
        <div className="flex-1 min-w-0">
          <b className="block truncate">{other?.full_name || t.owner_fallback}</b>
          <Link href={`/barang/${conv.item_id}`} className="text-sm text-brand truncate block">{conv.item_title}</Link>
        </div>
        {booking && <Link href={`/pesanan/${booking.id}`} className="btn-ghost">{t.nav_bookings}</Link>}
      </div>
      <ChatRoom
        conversationId={id}
        userId={user.id}
        initial={((msgs ?? []) as Msg[]).reverse()}
        lang={lang}
      />
    </div>
  );
}
