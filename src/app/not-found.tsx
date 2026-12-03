import Link from "next/link";
import { getT } from "@/lib/lang";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <div className="container-x py-16 text-center">
      <p className="text-mute mb-4">{t.not_found}</p>
      <Link href="/cari" className="btn-orange">{t.nav_search}</Link>
    </div>
  );
}
