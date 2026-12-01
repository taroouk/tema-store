"use client";

import { Check, Copy, PackageSearch } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

/** The order number, easy to copy, with the way to track the order. */
export function OrderNumberCard({ number }: { number: number }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    if (state !== "copied") return;
    const timer = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(number));
      setState("copied");
    } catch {
      // Some in-app browsers block copying: the number itself can still be selected.
      setState("failed");
    }
  };

  return (
    <div className="mt-8 rounded-2xl border-2 border-dashed border-neutral-300 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-neutral-500">Your order number · <span dir="rtl" lang="ar">رقم طلبك</span></p>
          <p className="mt-1 select-all text-4xl font-semibold tabular-nums tracking-wider">{number}</p>
        </div>
        <button
          type="button"
          onClick={copy}
          className="flex h-12 items-center gap-2 rounded-full border border-neutral-300 px-6 text-sm font-semibold transition hover:border-foreground"
        >
          {state === "copied" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          {state === "copied" ? "Copied · اتنسخ" : "Copy · نسخ"}
        </button>
      </div>
      <p role="status" className="text-sm text-red-600">
        {state === "failed" && "Couldn't copy. Press and hold the number to copy it. اضغط مطولًا على الرقم علشان تنسخه."}
      </p>
      <p className="mt-4 text-sm leading-6 text-neutral-600">To track your order, enter this number and the phone number you used.</p>
      <p dir="rtl" lang="ar" className="text-right text-sm leading-6 text-neutral-600">علشان تتابع طلبك، اكتب الرقم ده ورقم الموبايل اللي طلبت بيه.</p>
      <Link href="/track" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold underline underline-offset-4">
        <PackageSearch size={16} aria-hidden />
        Track your order · تتبع طلبك
      </Link>
    </div>
  );
}
