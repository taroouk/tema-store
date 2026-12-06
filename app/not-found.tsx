import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/common/container";
import { PageHero } from "@/components/common/page-hero";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <Container>
      <section className="py-16">
        <PageHero
          eyebrow="404"
          title="Page Not Found"
          word="404"
          color="#6d1f33"
          aside={
            <Link
              href="/"
              className="inline-flex rounded-full bg-white px-8 py-4 text-xs font-semibold uppercase tracking-[0.18em] shadow-lg transition hover:bg-neutral-100"
              style={{ color: "#111" }}
            >
              Back To Home
            </Link>
          }
        >
          The page you are looking for doesn&apos;t exist or has been moved.
        </PageHero>
      </section>
    </Container>
  );
}
