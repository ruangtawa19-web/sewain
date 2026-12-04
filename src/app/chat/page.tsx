import Link from "next/link";
import { redirect } from "next/navigation";
import { getT } from "@/lib/lang";
import { isConfigured } from "@/lib/supabase/env";
import { getSession } from "@/lib/supabase/server";
import { SetupNotice } from "@/components/SetupNotice";
import { fmtDateTime } from "@/lib/booking";

type Conv = { id: string; item_title: string; owner_id: string; renter_id: string; last_message_at: string };

export default async function ChatListPage() {
  const { lang, t } = await getT();
  if (!isConfigured) return <SetupNotice t={t} />;
  const { supabase, user } = await getSession();
  if (!user) redirect("/masuk?next=/chat");

  const { data } = await supabase
    .from("conversations")
    .select("id, item_title, owner_id, renter_id, last_message_at")
    .or(`owner_id.eq.${user.id},renter_id.eq.${user.id}`)
    .order("last_message_at", { ascending: false })
    .limit(100);
  const convs = (data ?? []) as Conv[];
  const others = [...new Set(convs.map((c) => (c.owner_id === user.id ? c.renter_id : c.owner_id)))];
  const { data: people } = others.length
    ? await supabase.from("public_profiles").select("id, full_name").in("id", others)
    : { data: [] };
  const name = new Map((people ?? []).map((p) => [p.id, p.full_name as string]));

  return (
    <div className="container-x py-6 max-w-2xl">
      <h1 className="text-2xl font-extrabold tracking-tight mb-4">{t.chat_h}</h1>
      {convs.length === 0 && <p className="text-mute">{t.no_chats}</p>}
      <ul className="stagger grid gap-2">
        {convs.map((c) => {
          const other = c.owner_id === user.id ? c.renter_id : c.owner_id;
          const who = name.get(other) || t.owner_fallback;
          return (
            <li key={c.id}>
              <Link href={`/chat/${c.id}`} className="card p-4 flex items-center gap-3 hover:border-brand hover:shadow-md active:scale-[.99]">
                <span className="w-11 h-11 rounded-full bg-orange text-white font-extrabold grid place-items-center flex-none">
                  {who.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase()}
                </span>
                <div className="flex-1 min-w-0">
                  <b className="block truncate">{who}</b>
                  <span className="text-sm text-mute block truncate">
                    {c.owner_id === user.id ? t.renter_label : t.owner_label} · {c.item_title}
                  </span>
                </div>
                <small className="text-xs text-mute whitespace-nowrap">{fmtDateTime(c.last_message_at, lang)}</small>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
