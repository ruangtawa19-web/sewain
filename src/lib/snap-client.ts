"use client";
// Popup pembayaran Midtrans Snap: penyewa membayar tanpa meninggalkan SewaIn.
const CLIENT_KEY = process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY ?? "";
const SNAP_JS = CLIENT_KEY.startsWith("SB-")
  ? "https://app.sandbox.midtrans.com/snap/snap.js"
  : "https://app.midtrans.com/snap/snap.js";

type SnapCallbacks = { onSuccess?: () => void; onPending?: () => void; onError?: () => void; onClose?: () => void };
declare global {
  interface Window {
    snap?: { pay: (token: string, callbacks: SnapCallbacks) => void };
  }
}

let loading: Promise<void> | null = null;

function loadSnap() {
  if (typeof window === "undefined") return Promise.reject(new Error("no window"));
  if (window.snap) return Promise.resolve();
  if (!loading) {
    loading = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = SNAP_JS;
      s.setAttribute("data-client-key", CLIENT_KEY);
      s.async = true;
      s.onload = () => (window.snap ? resolve() : reject(new Error("snap missing")));
      s.onerror = () => {
        loading = null;
        reject(new Error("snap load failed"));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

/** Buka popup bayar. Kalau popup gagal dimuat, pindah ke halaman bayar Midtrans biasa. */
export async function openSnap(token: string, fallbackUrl: string, done: () => void) {
  try {
    await loadSnap();
    window.snap!.pay(token, { onSuccess: done, onPending: done, onError: done, onClose: done });
  } catch {
    window.location.href = fallbackUrl;
  }
}
