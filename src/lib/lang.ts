import { cookies } from "next/headers";
import { dict, type Lang } from "./dict";

export async function getLang(): Promise<Lang> {
  const c = await cookies();
  return c.get("lang")?.value === "en" ? "en" : "id";
}

export async function getT() {
  const lang = await getLang();
  return { lang, t: dict[lang] };
}
