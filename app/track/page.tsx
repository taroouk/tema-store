import type { Metadata } from "next";

import { Container } from "@/components/common/container";
import { TrackForm } from "@/components/forms/track-form";

export const metadata: Metadata = {
  title: "Track your order",
  description: "Check the status of your Tema Label order.",
  alternates: { canonical: "/track" },
  robots: { index: false, follow: true },
};

export default function TrackPage() {
  return (
    <Container>
      <section className="py-16">
        <div className="mb-12 max-w-2xl">
          <span className="mb-2 block text-xs font-semibold uppercase tracking-[0.3em] text-neutral-500">Orders</span>
          <h1 className="text-5xl" style={{ fontFamily: "var(--font-heading)" }}>Track your order</h1>
          <p className="mt-4 leading-8 text-neutral-600">
            Enter your order number and the phone number you used at checkout. The email works too, if you added one.
          </p>
          <p dir="rtl" lang="ar" className="mt-1 text-right leading-8 text-neutral-600 sm:text-left">
            اكتب رقم الأوردر ورقم الموبايل اللي طلبت بيه، أو الإيميل لو كنت كتبته.
          </p>
        </div>
        <TrackForm />
      </section>
    </Container>
  );
}
