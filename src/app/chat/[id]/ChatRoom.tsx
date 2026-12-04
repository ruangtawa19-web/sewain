"use client";
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { dict, type Lang } from "@/lib/dict";

export type Msg = { id: number; sender_id: string; body: string; created_at: string };

export function ChatRoom({ conversationId, userId, initial, lang }: { conversationId: string; userId: string; initial: Msg[]; lang: Lang }) {
  const t = dict[lang];
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const [supabase] = useState(createClient);
  const latest = useRef<Msg[]>(initial);
  useEffect(() => {
    latest.current = msgs;
  }, [msgs]);

  const add = (list: Msg[]) =>
    setMsgs((cur) => {
      const seen = new Set(cur.map((m) => m.id));
      const fresh = list.filter((m) => !seen.has(m.id));
      return fresh.length ? [...cur, ...fresh].sort((a, b) => a.id - b.id) : cur;
    });

  useEffect(() => {
    let alive = true;
    const lastId = () => {
      const cur = latest.current;
      return cur.length ? cur[cur.length - 1].id : 0;
    };
    // Ambil pesan baru (cadangan kalau Realtime terputus).
    const poll = async () => {
      const { data } = await supabase
        .from("messages")
        .select("id, sender_id, body, created_at")
        .eq("conversation_id", conversationId)
        .gt("id", lastId())
        .order("id");
      if (alive && data) add(data as Msg[]);
    };

    // Realtime: pesan baru langsung muncul tanpa refresh.
    const channel = supabase.channel(`conv-${conversationId}`);
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (data.session) supabase.realtime.setAuth(data.session.access_token);
      channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
          (payload) => add([payload.new as Msg])
        )
        .subscribe();
    })();
    const timer = setInterval(poll, 15000);
    const onFocus = () => poll();
    window.addEventListener("focus", onFocus);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      supabase.removeChannel(channel);
    };
  }, [conversationId, supabase]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [msgs.length]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    const { data, error } = await supabase
      .from("messages")
      .insert({ conversation_id: conversationId, sender_id: userId, body: body.slice(0, 2000) })
      .select("id, sender_id, body, created_at")
      .single();
    setSending(false);
    if (error || !data) return setError(t.err_generic);
    setText("");
    add([data as Msg]);
  };

  const time = (iso: string) =>
    new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <>
      <p className="text-xs text-mute bg-soft rounded-xl px-3 py-2 mb-3">🔒 {t.chat_privacy}</p>
      <div className="flex-1 grid content-start gap-2 pb-3">
        {msgs.length === 0 && <p className="text-center text-mute text-sm py-8">{t.chat_empty}</p>}
        {msgs.map((m) => {
          const mine = m.sender_id === userId;
          return (
            <div key={m.id} className={`msg-in max-w-[80%] ${mine ? "justify-self-end text-right" : "justify-self-start"}`}>
              <div className={`rounded-2xl px-3.5 py-2 text-[15px] whitespace-pre-wrap break-words text-left ${mine ? "bg-brand text-white rounded-br-md" : "bg-soft text-ink rounded-bl-md"}`}>
                {m.body}
              </div>
              <small className="text-[11px] text-mute">{time(m.created_at)}</small>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {error && <p className="text-sm text-red-700 mb-2">{error}</p>}
      <form onSubmit={send} className="sticky bottom-0 bg-white py-3 flex gap-2 border-t border-line">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t.chat_ph}
          maxLength={2000}
          className="input flex-1"
          aria-label={t.chat_ph}
        />
        <button disabled={sending || !text.trim()} className="btn-blue h-[46px]">{t.send}</button>
      </form>
    </>
  );
}
