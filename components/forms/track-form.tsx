"use client";

import { Loader2, PackageSearch } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";

import { TrackResult } from "@/components/forms/track-result";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trackOrder } from "@/lib/forms/actions";

export function TrackForm() {
  const [state, action, pending] = useActionState(trackOrder, null);
  const order = state?.order;
  const result = useRef<HTMLDivElement>(null);
  // React clears the form after each submit. Keep what was looked up, so "Refresh status" works.
  const number = order ? String(order.number) : state?.values?.number;
  const contact = order ? order.contact : state?.values?.contact;

  // On a phone the result is below the form: bring it into view.
  useEffect(() => {
    if (order && window.matchMedia?.("(max-width: 1023px)").matches) result.current?.scrollIntoView({ block: "start" });
  }, [order]);

  return (
    <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[380px_1fr] lg:gap-12">
      <form action={action} className="space-y-5 rounded-3xl border border-neutral-200 p-6 sm:p-8 lg:sticky lg:top-28">
        <Input label="Order number" name="number" required inputMode="numeric" placeholder="e.g. 1042" defaultValue={number} />
        <Input label="Phone number or email" name="contact" required autoComplete="tel" placeholder="01012345678" defaultValue={contact} />
        {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        <Button type="submit" size="lg" className="w-full" disabled={pending}>
          {pending && <Loader2 size={16} className="mr-2 animate-spin" />}
          {order ? "Refresh status" : "Track Order"}
        </Button>
      </form>

      <div ref={result} aria-live="polite" className="scroll-mt-24">
        {order ? (
          <TrackResult order={order} />
        ) : (
          <div className="flex flex-col items-center rounded-3xl border border-dashed border-neutral-300 px-6 py-14 text-center">
            <PackageSearch size={32} className="text-neutral-400" aria-hidden />
            <p className="mt-4 font-medium">Your order status will appear here</p>
            <p dir="rtl" lang="ar" className="mt-1 text-sm text-neutral-500">حالة طلبك هتظهر هنا</p>
          </div>
        )}
      </div>
    </div>
  );
}
