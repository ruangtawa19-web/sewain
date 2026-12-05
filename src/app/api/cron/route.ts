import { NextResponse } from "next/server";
import { runAutoComplete } from "@/lib/payments";

// Dipanggil Vercel Cron sekali sehari (lihat vercel.json): selesai otomatis, denda, email pengingat.
// Kalau CRON_SECRET diisi di Vercel, hanya Vercel Cron yang boleh memanggil.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  await runAutoComplete();
  return NextResponse.json({ ok: true });
}
