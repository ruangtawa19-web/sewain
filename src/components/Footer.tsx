import type { Dict } from "@/lib/dict";

export function Footer({ t }: { t: Dict }) {
  return (
    <footer className="hidden md:block border-t border-line mt-auto">
      <div className="container-x py-5 text-[13px] text-mute flex flex-wrap gap-x-6 gap-y-2">
        <span>© 2026 SewaIn</span>
        <span>{t.f_about}</span>
        <span>{t.f_help}</span>
        <span>{t.f_terms}</span>
        <span>{t.f_priv}</span>
        <span>hello@sewain.id</span>
      </div>
    </footer>
  );
}
