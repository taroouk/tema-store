import type { Metadata } from "next";
import { PageHero } from "@/components/common/page-hero";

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
        <PageHero
          eyebrow="Orders"
          title="Track your order"
          word="Track"
          color="#6d1f33"
          className="mb-12"
        >
          <p>
            Enter your order number and the phone number you used at checkout.
            The email works too, if you added one.
          </p>
          <p dir="rtl" lang="ar" className="mt-1 text-right sm:text-left">
            اكتب رقم الأوردر ورقم الموبايل اللي طلبت بيه، أو الإيميل لو كنت
            كتبته.
          </p>
        </PageHero>
        <TrackForm />
      </section>
    </Container>
  );
}
