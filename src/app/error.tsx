"use client";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const en = typeof document !== "undefined" && document.cookie.includes("lang=en");
  return (
    <div className="container-x py-16 text-center">
      <p className="text-mute mb-4">{en ? "Something went wrong. Please try again." : "Terjadi kesalahan. Silakan coba lagi."}</p>
      <button onClick={reset} className="btn-orange">{en ? "Try again" : "Coba lagi"}</button>
    </div>
  );
}
