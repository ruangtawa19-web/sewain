// Tampil langsung saat pindah halaman, sambil data dimuat (supaya tidak terasa macet).
export default function Loading() {
  return (
    <div className="container-x py-6 animate-pulse" aria-busy="true" aria-live="polite">
      <div className="h-7 w-48 rounded-lg bg-soft mb-5" />
      <div className="grid gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-line p-4">
            <div className="h-4 w-2/3 rounded bg-soft mb-2" />
            <div className="h-3 w-1/3 rounded bg-soft" />
          </div>
        ))}
      </div>
    </div>
  );
}
