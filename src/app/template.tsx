// Dipasang ulang setiap pindah halaman: memberi animasi masuk yang halus.
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="page-in">{children}</div>;
}
