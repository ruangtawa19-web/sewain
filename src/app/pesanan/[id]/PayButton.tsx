"use client";
import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { openSnap } from "@/lib/snap-client";
import { payBooking, type PayState } from "./actions";

export function PayButton({ id, label, busy }: { id: string; label: string; busy: string }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<PayState, FormData>(payBooking, {});
  useEffect(() => {
    if (state.pay) openSnap(state.pay.token, state.pay.url, state.pay.prod, () => router.refresh());
  }, [state, router]);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button disabled={pending} className="btn-orange w-full h-12 text-[15px]">{pending ? busy : label}</button>
    </form>
  );
}
